import { verifyTimestamped } from '../hmac.ts';
import {
  RampError, header, type BuyProvider, type Fetch, type Limits, type OrderStatus, type ProviderOrder, type Quote, type StartRequest, type WebhookEvent,
} from '../types.ts';

/**
 * Bitika (bitika.xyz/developers/docs): M-Pesa STK in, sats out over Lightning. Amounts are whole shillings sent as strings.
 *
 * Learned from the Mesh portal's live commissioning (October 2026):
 * - A live collect answers 201 with `status: "PENDING"`; lookups use `processing`.
 * - Live transaction codes are `qadi_<hex>`; sandbox codes start `SBX-`. A code from the other environment is refused.
 * - A generic HTTP 400 (`{"code":400,"message":"An unexpected error occurred…"}`) is not proof that no prompt was
 *   sent, so it is uncertain. A 400 with a named code (`AMOUNT_BELOW_MINIMUM`) is a refusal before any prompt.
 * - The minimum changes with the rate (KES 155 in the December 2026 sandbox); a refusal carries `minKes`.
 * - `Idempotency-Key` must be a UUID.
 * - `fulfilled` counts only with positive sats and a payment hash, for the stored amount and Lightning address.
 * - Webhooks are registered from a developer dashboard session, not with the API key. Without a webhook secret
 *   the ramp follows Bitika orders by polling.
 */
export interface BitikaConfig { baseUrl: string; apiKey: string; webhookSecret: string; limits?: Limits; fetch?: Fetch; timeoutMs?: number }

const STATUS: Record<string, OrderStatus> = {
  PENDING: 'awaiting_payment',
  processing: 'awaiting_payment',
  processing_payment: 'sending',
  fulfilled: 'completed',
  failed: 'failed',
  // M-Pesa was taken but the Lightning payment failed; Bitika resolves it (resend or refund).
  payment_failed: 'review',
};
const CODE = /^[A-Za-z0-9_-]{3,100}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function unwrap(json: Record<string, unknown>): Record<string, unknown> {
  const inner = json.data;
  return inner && typeof inner === 'object' && !Array.isArray(inner) ? inner as Record<string, unknown> : json;
}
const positive = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
};

export class BitikaProvider implements BuyProvider {
  readonly id = 'bitika';
  /** Raised at run time when Bitika says its minimum is higher. */
  readonly limits: { minKes: number; maxKes: number };
  readonly mode: 'live' | 'test';
  private readonly config: BitikaConfig;
  private readonly http: Fetch;

  constructor(config: BitikaConfig) {
    if (!/^https:\/\/[a-z0-9.-]+$/.test(config.baseUrl)) throw new Error('Bitika base URL must be an https origin');
    const mode = /^bk_(live|test)_/.exec(config.apiKey)?.[1];
    if (mode !== 'live' && mode !== 'test') throw new Error('Bitika API key must start with bk_live_ or bk_test_');
    this.mode = mode;
    this.config = config;
    this.limits = { ...(config.limits ?? { minKes: 10, maxKes: 10_000 }) };
    this.http = config.fetch ?? fetch;
  }

  async quote(amountKes: number): Promise<Quote> {
    const json = await this.call('GET', '/api/v1/exchange/rate?amount=' + amountKes);
    const data = json.success === true ? unwrap(json) : {};
    const sats = positive(data.satsAmount);
    const fee = typeof data.feePercentage === 'number' && data.feePercentage >= 0 && data.feePercentage < 1 ? data.feePercentage : null;
    if (Number(data.kesAmount) !== amountKes || sats === null || !Number.isSafeInteger(sats) || fee === null) throw new RampError(502, 'provider_bad_response', true);
    return { provider: this.id, amountKes, feeKes: Math.ceil(amountKes * fee), sats, kesPerBtc: Math.round(amountKes * 1e8 / sats), expiresAt: null };
  }

  async start(request: StartRequest): Promise<ProviderOrder> {
    const key = /^afribit-(.+)$/.exec(request.idempotencyKey)?.[1];
    if (!key || !UUID.test(key)) throw new RampError(500, 'invalid_idempotency_key');
    const json = await this.call('POST', '/api/v1/xwift/collect', {
      amount: String(request.amountKes),
      phone: request.phone,
      lightningAddress: request.lightningAddress,
    }, key);
    try {
      const order = this.toOrder(unwrap(json));
      if (order.status !== 'awaiting_payment' && order.status !== 'sending') throw new Error('unexpected');
      return order;
    } catch {
      // Bitika answered 2xx, so a prompt may be on its way. Resume with the same key; never hand to another provider.
      throw new RampError(502, 'provider_uncertain');
    }
  }

  async fetch(ref: string): Promise<ProviderOrder> {
    if (!CODE.test(ref) || ref.startsWith('SBX-') !== (this.mode === 'test')) throw new RampError(400, 'invalid_reference');
    const json = await this.call('GET', '/api/v1/transactions/code/' + encodeURIComponent(ref));
    if (json.success !== true) throw new RampError(502, 'provider_bad_response');
    const order = this.toOrder(unwrap(json));
    if (order.ref !== ref) throw new RampError(502, 'provider_bad_response');
    return order;
  }

  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer, nowSeconds: number): WebhookEvent | null {
    if (!this.config.webhookSecret) return null;
    const signature = header(headers, 'x-bitika-signature');
    if (!verifyTimestamped(signature, this.config.webhookSecret, rawBody, nowSeconds)) return null;
    let event: Record<string, unknown>;
    try { event = JSON.parse(rawBody.toString('utf8')); } catch { return null; }
    const code = (event.data as { transaction_code?: unknown } | undefined)?.transaction_code;
    if (typeof code !== 'string' || !CODE.test(code)) return null;
    const eventId = typeof event.id === 'string' && event.id.length <= 200 ? event.id : String(event.event ?? 'event') + ':' + code + ':' + signature!.split(',')[0];
    return { ref: code, eventId };
  }

  private toOrder(o: Record<string, unknown>): ProviderOrder {
    const ref = typeof o.transaction_code === 'string' ? o.transaction_code : null;
    let status = STATUS[String(o.status)];
    if (!ref || !CODE.test(ref) || !status) throw new RampError(502, 'provider_bad_response');
    if (ref.startsWith('SBX-') !== (this.mode === 'test')) throw new RampError(502, 'provider_bad_response');
    const sats = positive(o.sats);
    // Without delivered sats and a payment hash, "fulfilled" is not yet proof the sats arrived; keep waiting.
    if (status === 'completed' && (sats === null || !Number.isSafeInteger(sats) || typeof o.paymentHash !== 'string' || !/^[a-f0-9]{64}$/i.test(o.paymentHash))) status = 'sending';
    const amount = positive(o.amount);
    return {
      ref,
      status,
      sats: sats === null ? null : Math.floor(sats),
      feeKes: null,
      reason: status === 'review' ? 'delivery_failed' : null,
      mpesaReceipt: null,
      paymentExpiresAt: null,
      amountKes: amount,
      lightningAddress: typeof o.lightningAddress === 'string' ? o.lightningAddress.trim().toLowerCase() : null,
    };
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown, idempotencyKey?: string): Promise<Record<string, unknown>> {
    const creates = method === 'POST';
    let response: Response;
    try {
      response = await this.http(this.config.baseUrl + path, {
        method,
        headers: {
          Authorization: 'Bearer ' + this.config.apiKey,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 40_000),
      });
    } catch {
      throw new RampError(504, 'provider_unreachable', !creates);
    }
    const json = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (response.ok) return json;
    if (!creates) throw new RampError(response.status >= 500 ? 502 : response.status === 429 ? 429 : 400, 'provider_error', response.status >= 500 || response.status === 429);
    // A rejected key or a rate limit is refused before any prompt, so another provider may be tried.
    if (response.status === 401 || response.status === 403 || response.status === 429) throw new RampError(response.status === 429 ? 429 : 502, 'provider_error', true, 'http_' + response.status);
    if (response.status === 409) throw new RampError(409, 'order_in_progress');
    // A named validation code means Bitika refused the request itself, so no prompt was sent.
    const code = typeof json.code === 'string' && /^[A-Z][A-Z0-9_]{2,60}$/.test(json.code) ? json.code : null;
    if (response.status === 400 && code) {
      if (code === 'AMOUNT_BELOW_MINIMUM') {
        const min = Number(json.minKes);
        if (Number.isSafeInteger(min) && min > this.limits.minKes && min <= this.limits.maxKes) this.limits.minKes = min;
      }
      throw new RampError(400, 'provider_error', true, code);
    }
    // Bitika's live API uses a bare 400 for internal failures too, so neither 400 nor 5xx proves nothing was sent.
    throw new RampError(502, 'provider_uncertain');
  }
}
