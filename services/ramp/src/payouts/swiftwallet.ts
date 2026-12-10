import { equalHex, hmacHex } from '../hmac.ts';
import { RampError, header, type Fetch } from '../types.ts';
import { checkPayout, type PayoutEvent, type PayoutProvider, type PayoutRequest, type PayoutResult, type PayoutStatus } from './types.ts';

/**
 * SwiftWallet public API v3 (swiftwallet.co.ke/public/v3). A payout is accepted as INITIATED and its
 * result arrives only by callback, so there is no status lookup. Tills settle at once; paybills the
 * same or next business day, as with any M-Pesa B2B payment.
 */
export interface SwiftWalletConfig { baseUrl?: string; apiKey: string; webhookSecret: string; callbackUrl: string; fetch?: Fetch; timeoutMs?: number }

const EVENT: Record<string, PayoutStatus> = {
  'transaction.completed': 'completed',
  'transaction.failed': 'failed',
  'transaction.cancelled': 'failed',
  'transaction.reversed': 'failed',
};

export class SwiftWalletPayouts implements PayoutProvider {
  readonly id = 'swiftwallet';
  readonly supports = {
    phone: { minKes: 10, maxKes: 70_000 },
    pochi: { minKes: 10, maxKes: 70_000 },
    till: { minKes: 10, maxKes: 150_000 },
    paybill: { minKes: 10, maxKes: 150_000 },
  } as const;
  readonly fetch = null;
  private readonly config: SwiftWalletConfig;
  private readonly baseUrl: string;
  private readonly http: Fetch;

  constructor(config: SwiftWalletConfig) {
    this.baseUrl = config.baseUrl ?? 'https://swiftwallet.co.ke/public/v3';
    if (!/^https:\/\/[a-z0-9.-]+(\/[a-z0-9/]+)?$/.test(this.baseUrl)) throw new Error('SwiftWallet base URL must be https');
    if (new URL(config.callbackUrl).protocol !== 'https:') throw new Error('SwiftWallet callback URL must be https');
    this.config = config;
    this.http = config.fetch ?? fetch;
  }

  async send(input: PayoutRequest): Promise<PayoutResult> {
    const request = checkPayout(this, input);
    const d = request.destination;
    const common = { amount: request.amountKes, external_reference: request.reference, remarks: request.description, callback_url: this.config.callbackUrl };
    const [path, body] =
      d.kind === 'phone' ? ['/pay-request', { ...common, phone_number: d.phone, command_id: 'BusinessPayment' }]
      : d.kind === 'pochi' ? ['/pochi', { ...common, phone_number: d.phone, command_id: 'BusinessPayToPochi' }]
      : d.kind === 'till' ? ['/b2b-request-new', { ...common, party_b: d.till, transaction_type: 'buygoods' }]
      : ['/b2b-request-new', { ...common, party_b: d.paybill, transaction_type: 'paybill', account_reference: d.account }];
    const json = await this.call(path, body);
    const ref = json.transaction_id ?? (json.data as Record<string, unknown> | undefined)?.transaction_id;
    if ((typeof ref !== 'string' && typeof ref !== 'number') || String(json.status ?? 'INITIATED').toUpperCase() === 'FAILED') throw new RampError(502, 'provider_bad_response');
    return { ref: String(ref), status: 'pending', receipt: null, reason: null };
  }

  /** `X-SwiftWallet-Signature`: hex HMAC-SHA256 of the raw body. `X-SwiftWallet-Delivery` identifies the delivery. */
  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer): PayoutEvent | null {
    const signature = header(headers, 'x-swiftwallet-signature')?.replace(/^sha256=/, '');
    if (!signature || !equalHex(hmacHex('sha256', this.config.webhookSecret, rawBody), signature)) return null;
    let event: Record<string, unknown>;
    try { event = JSON.parse(rawBody.toString('utf8')); } catch { return null; }
    const type = header(headers, 'x-swiftwallet-event') ?? String(event.event ?? '');
    const status = EVENT[type];
    const o = (event.data && typeof event.data === 'object' ? event.data : event) as Record<string, unknown>;
    const result = (o.result && typeof o.result === 'object' ? o.result : {}) as Record<string, unknown>;
    const ref = o.transaction_id ?? event.transaction_id;
    if (!status || (typeof ref !== 'string' && typeof ref !== 'number')) return null;
    // A completed event must also carry a zero M-Pesa result code; anything else is treated as failed.
    const resultCode = result.ResultCode ?? o.ResultCode;
    const final: PayoutStatus = status === 'completed' && resultCode !== undefined && String(resultCode) !== '0' ? 'failed' : status;
    const receipt = result.TransactionReceipt ?? o.TransactionReceipt ?? o.mpesa_receipt;
    return {
      ref: String(ref),
      reference: typeof (o.external_reference ?? event.external_reference) === 'string' ? String(o.external_reference ?? event.external_reference) : null,
      status: final,
      receipt: typeof receipt === 'string' ? receipt : null,
      eventId: header(headers, 'x-swiftwallet-delivery') ?? [type, String(ref)].join(':'),
    };
  }

  private async call(path: string, body: unknown): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await this.http(this.baseUrl + path, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + this.config.apiKey, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 30_000),
      });
    } catch { throw new RampError(504, 'provider_unreachable'); }
    const json = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) throw new RampError(response.status >= 500 ? 502 : 400, 'provider_error');
    return json;
  }
}
