import { equalHex, hmacHex } from '../hmac.ts';
import { RampError, header, type Fetch } from '../types.ts';
import { checkPayout, type PayoutEvent, type PayoutProvider, type PayoutRequest, type PayoutResult, type PayoutStatus } from './types.ts';

/**
 * TaifaPay merchant API (merchants.taifapay.africa). Payouts leave the merchant float immediately;
 * the float reserves amount plus the M-Pesa tariff fee. Sandbox: https://sandbox.merchants.taifapay.africa
 */
export interface TaifaPayConfig {
  baseUrl: string; accessToken: string; webhookSecret: string;
  /** Afribit's operations number, sent where TaifaPay asks who initiated a till or paybill payment. */
  contactPhone?: string;
  fetch?: Fetch; timeoutMs?: number;
}

const STATUS: Record<string, PayoutStatus> = { pending: 'pending', processing: 'pending', complete: 'completed', completed: 'completed', success: 'completed', failed: 'failed', cancelled: 'failed', reversed: 'failed' };

function unwrap(json: Record<string, unknown>): Record<string, unknown> {
  const inner = json.data ?? json.transaction;
  return inner && typeof inner === 'object' && !Array.isArray(inner) ? inner as Record<string, unknown> : json;
}
function str(o: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = o[key];
    if ((typeof value === 'string' && value) || typeof value === 'number') return String(value);
  }
  return null;
}

export class TaifaPayPayouts implements PayoutProvider {
  readonly id = 'taifapay';
  readonly supports = {
    phone: { minKes: 10, maxKes: 150_000 },
    till: { minKes: 1, maxKes: 250_000 },
    paybill: { minKes: 1, maxKes: 250_000 },
    pochi: { minKes: 10, maxKes: 150_000 },
  } as const;
  readonly fetch: (ref: string) => Promise<PayoutResult>;
  private readonly config: TaifaPayConfig;
  private readonly http: Fetch;

  constructor(config: TaifaPayConfig) {
    if (!/^https:\/\/[a-z0-9.-]+$/.test(config.baseUrl)) throw new Error('TaifaPay base URL must be an https origin');
    this.config = config;
    this.http = config.fetch ?? fetch;
    this.fetch = async (ref: string) => {
      if (!/^[A-Za-z0-9_-]{4,80}$/.test(ref)) throw new RampError(400, 'invalid_reference');
      return this.toResult(unwrap(await this.call('GET', '/v1/transactions/' + encodeURIComponent(ref))));
    };
  }

  async send(input: PayoutRequest): Promise<PayoutResult> {
    const request = checkPayout(this, input);
    const d = request.destination;
    const common = { amount: request.amountKes, accountReference: request.reference.slice(0, 12), transactionDesc: request.description };
    const [path, body] =
      d.kind === 'phone' ? ['/v1/transactions/m-pesa/b2c/initiate', { ...common, phoneNumber: d.phone, externalId: request.reference }]
      : d.kind === 'pochi' ? ['/v1/transactions/m-pesa/pochi/initiate', { ...common, pochiNumber: d.phone, externalId: request.reference }]
      : d.kind === 'till' ? ['/v1/transactions/m-pesa/till/initiate', { ...common, tillNumber: d.till, externalId: request.reference, ...(this.config.contactPhone ? { initiatorPhoneNumber: this.config.contactPhone } : {}) }]
      : ['/v1/transactions/m-pesa/paybill/initiate', { ...common, paybillNumber: d.paybill, accountNumber: d.account, externalId: request.reference, ...(this.config.contactPhone ? { customerNumber: this.config.contactPhone } : {}) }];
    return this.toResult(unwrap(await this.call('POST', path, body)));
  }

  /** `X-Webhook-Signature: sha512=<hex HMAC-SHA512 of the raw body>`. */
  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer): PayoutEvent | null {
    const signature = header(headers, 'x-webhook-signature');
    if (!signature?.startsWith('sha512=')) return null;
    if (!equalHex(hmacHex('sha512', this.config.webhookSecret, rawBody), signature.slice(7))) return null;
    let event: Record<string, unknown>;
    try { event = JSON.parse(rawBody.toString('utf8')); } catch { return null; }
    const o = unwrap(event);
    let result: PayoutResult;
    try { result = this.toResult(o); } catch { return null; }
    const type = header(headers, 'x-webhook-event') ?? 'transaction';
    return { ref: result.ref, reference: str(o, ['externalId', 'external_id']), status: result.status, receipt: result.receipt, eventId: str(event, ['id', 'eventId']) ?? [type, result.ref, result.status].join(':') };
  }

  private toResult(o: Record<string, unknown>): PayoutResult {
    const ref = str(o, ['id', 'transactionId', 'transaction_id']);
    const status = STATUS[String(o.status ?? '').toLowerCase()];
    if (!ref || !status) throw new RampError(502, 'provider_bad_response');
    return { ref, status, receipt: str(o, ['mpesaReceipt', 'receipt', 'mpesaReceiptNumber', 'transactionReceipt']), reason: status === 'failed' ? str(o, ['resultDesc', 'reason', 'message']) : null };
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await this.http(this.config.baseUrl + path, {
        method,
        headers: { Authorization: 'Bearer ' + this.config.accessToken, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 30_000),
      });
    } catch { throw new RampError(504, 'provider_unreachable'); }
    const json = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) throw new RampError(response.status >= 500 ? 502 : 400, response.status === 402 ? 'float_insufficient' : 'provider_error');
    return json;
  }
}
