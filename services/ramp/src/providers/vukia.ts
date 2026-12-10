import { verifyTimestamped } from '../hmac.ts';
import {
  RampError, header, type BuyProvider, type Fetch, type Limits, type OrderStatus, type ProviderOrder, type Quote, type StartRequest, type WebhookEvent,
} from '../types.ts';

/**
 * Vukia (docs.vukia.app, API version 2026-11-19): M-Pesa in, sats to a Lightning address.
 * Quote and order amounts and fees are integer cents (a multiple of 100); kes_per_btc is whole shillings.
 * Afribit OS is a `general` partner, so every order carries a per-person `customer_device`.
 */
export interface VukiaConfig { baseUrl: string; apiKey: string; webhookSecret: string; limits?: Limits; fetch?: Fetch; timeoutMs?: number }

const STATUS: Record<string, OrderStatus> = {
  awaiting_payment: 'awaiting_payment',
  processing: 'sending',
  completed: 'completed',
  payment_failed: 'failed',
  needs_review: 'review',
};

/**
 * Refusals Vukia makes before it creates an order, so no prompt can have been sent and another provider may be tried.
 * `upstream_unavailable` and `service_unavailable` are not here: Vukia may already have asked M-Pesa.
 */
const REFUSED_BEFORE_PROMPT = new Set([
  'liquidity_unavailable', 'liquidity_paused', 'rate_unavailable', 'service_paused', 'daily_limit_reached', 'customer_daily_limit',
  'rate_limited', 'amount_too_large', 'destination_unsupported',
]);
/** Codes the person can act on; anything else reaches the Wallet as "provider_error". */
const PASS_THROUGH = new Set(['invalid_phone', 'phone_rate_limited', 'invalid_lightning_address', 'destination_unreachable', 'destination_rejected_amount', 'amount_too_small']);
const ORDER_ID = /^(live|test)_[a-f0-9]{32}$/;

export class VukiaProvider implements BuyProvider {
  readonly id = 'vukia';
  readonly limits: Limits;
  private readonly config: VukiaConfig;
  private readonly http: Fetch;

  constructor(config: VukiaConfig) {
    if (!/^https:\/\/[a-z0-9.-]+\/v1$/.test(config.baseUrl)) throw new Error('Vukia base URL must be https://…/v1');
    if (!/^vk_(live|test)_/.test(config.apiKey)) throw new Error('Vukia API key must start with vk_live_ or vk_test_');
    this.config = config;
    this.limits = config.limits ?? { minKes: 10, maxKes: 5000 };
    this.http = config.fetch ?? fetch;
  }

  async quote(amountKes: number): Promise<Quote> {
    // Quotes, like orders, take and return amounts in cents; kes_per_btc is whole shillings.
    const q = await this.call('POST', '/quotes', { amount: amountKes * 100 });
    if (typeof q.sats !== 'number' || typeof q.fee !== 'number' || typeof q.kes_per_btc !== 'number' || q.amount !== amountKes * 100) throw new RampError(502, 'provider_bad_response', true);
    return { provider: this.id, amountKes, feeKes: q.fee / 100, sats: q.sats, kesPerBtc: q.kes_per_btc, expiresAt: typeof q.expires_at === 'string' ? q.expires_at : null };
  }

  async start(request: StartRequest): Promise<ProviderOrder> {
    const order = await this.call('POST', '/orders', {
      amount: request.amountKes * 100,
      phone: request.phone,
      lightning_address: request.lightningAddress,
      payment_method: 'mpesa_prompt',
      currency: 'KES',
      reference: request.idempotencyKey,
      customer_device: request.customer,
    }, request.idempotencyKey);
    try {
      return this.toOrder(order);
    } catch {
      // Vukia accepted the request but the answer is unreadable: the prompt may be on its way.
      throw new RampError(502, 'provider_uncertain');
    }
  }

  async fetch(ref: string): Promise<ProviderOrder> {
    if (!ORDER_ID.test(ref)) throw new RampError(400, 'invalid_reference');
    const order = this.toOrder(await this.call('GET', '/orders/' + ref));
    if (order.ref !== ref) throw new RampError(502, 'provider_bad_response');
    return order;
  }

  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer, nowSeconds: number): WebhookEvent | null {
    if (!this.config.webhookSecret) return null;
    if (!verifyTimestamped(header(headers, 'vukia-signature'), this.config.webhookSecret, rawBody, nowSeconds)) return null;
    let event: Record<string, unknown>;
    try { event = JSON.parse(rawBody.toString('utf8')); } catch { return null; }
    if (typeof event.id !== 'string' || typeof event.type !== 'string') return null;
    if (event.type === 'ping') return { ref: null, eventId: event.id };
    const id = (event.data as { object?: { id?: unknown } } | undefined)?.object?.id;
    if (typeof id !== 'string' || !ORDER_ID.test(id)) return null;
    return { ref: id, eventId: event.id };
  }

  private toOrder(o: Record<string, unknown>): ProviderOrder {
    const status = STATUS[String(o.status)];
    if (typeof o.id !== 'string' || !ORDER_ID.test(o.id) || !status) throw new RampError(502, 'provider_bad_response');
    const failure = o.failure as { code?: string; reason?: string } | null | undefined;
    const payment = o.payment as { expires_at?: string } | undefined;
    return {
      ref: o.id,
      status,
      sats: typeof o.sats === 'number' ? o.sats : null,
      // Order `amount` and `fee` are in cents.
      feeKes: typeof o.fee === 'number' ? o.fee / 100 : null,
      reason: failure?.reason ?? failure?.code ?? null,
      mpesaReceipt: null,
      paymentExpiresAt: payment?.expires_at ?? null,
      amountKes: typeof o.amount === 'number' ? o.amount / 100 : null,
      // Vukia masks the address in responses, so it cannot be compared.
      lightningAddress: null,
    };
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown, idempotencyKey?: string): Promise<Record<string, unknown>> {
    const creates = method === 'POST' && path === '/orders';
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
      // A timed-out create may have reached Vukia; the caller retries with the same key, never a new provider.
      throw new RampError(504, 'provider_unreachable', !creates);
    }
    const json = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (response.ok) return json;
    const code = String((json.error as { code?: string } | undefined)?.code ?? 'http_' + response.status);
    const status = response.status >= 500 ? 502 : response.status === 429 ? 429 : 400;
    if (!creates) throw new RampError(status, PASS_THROUGH.has(code) ? code : 'provider_error', response.status >= 500 || response.status === 429);
    if (response.status === 409 && code === 'request_in_progress') throw new RampError(409, 'order_in_progress');
    if (REFUSED_BEFORE_PROMPT.has(code) || response.status === 401 || response.status === 403) throw new RampError(status, 'provider_error', true, code);
    if (PASS_THROUGH.has(code)) throw new RampError(400, code);
    // Any other server error on create may have come after Vukia asked M-Pesa.
    if (response.status >= 500) throw new RampError(502, 'provider_uncertain');
    throw new RampError(status, 'provider_error');
  }
}
