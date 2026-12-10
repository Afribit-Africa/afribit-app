/** Shared shapes for the ramp service. Amounts are whole Kenyan shillings unless named otherwise. */

export class RampError extends Error {
  readonly status: number;
  readonly code: string;
  /** True when another provider may be tried, because no money can have moved. */
  readonly retryable: boolean;
  /** The provider's own reason (e.g. `liquidity_closed`, `AMOUNT_BELOW_MINIMUM`, `http_401`), for operator logs only. */
  readonly detail: string | null;
  constructor(status: number, code: string, retryable = false, detail: string | null = null) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.detail = detail !== null && /^[A-Za-z0-9_.-]{1,60}$/.test(detail) ? detail : null;
  }
}

/**
 * One state machine for every provider, worded for the Wallet's waiting screens.
 * - awaiting_payment: the M-Pesa prompt was sent to the person's phone.
 * - sending: M-Pesa was paid and the provider is sending the sats.
 * - completed: the sats reached the wallet.
 * - failed: M-Pesa was not paid, so no money was taken.
 * - review: M-Pesa was paid but delivery did not finish. The provider resends or refunds.
 */
export type OrderStatus = 'awaiting_payment' | 'sending' | 'completed' | 'failed' | 'review';
export const TERMINAL: ReadonlySet<OrderStatus> = new Set(['completed', 'failed']);
/**
 * Errors after which the provider may or may not have sent the prompt. The order stays with that provider
 * and is retried with the same idempotency key; it is never handed to another provider.
 */
export const UNCERTAIN: ReadonlySet<string> = new Set(['provider_unreachable', 'provider_uncertain', 'order_in_progress']);
const RANK: Record<OrderStatus, number> = { awaiting_payment: 0, sending: 1, review: 2, completed: 3, failed: 3 };
/** Webhooks arrive out of order and twice; never move an order backwards or out of a final state. */
export function advances(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to || TERMINAL.has(from)) return false;
  return RANK[to] >= RANK[from];
}

export interface Quote {
  provider: string;
  amountKes: number;
  feeKes: number;
  sats: number;
  kesPerBtc: number;
  expiresAt: string | null;
}

export interface StartRequest {
  amountKes: number;
  /** 2547XXXXXXXX or 2541XXXXXXXX. */
  phone: string;
  lightningAddress: string;
  /** Stable per order, so a retried start never charges twice. Always `afribit-<order uuid>`. */
  idempotencyKey: string;
  /** Opaque and stable per person, for the provider's per-person limits. Never the phone or the Nostr key. */
  customer: string;
}

export interface ProviderOrder {
  ref: string;
  status: OrderStatus;
  sats: number | null;
  feeKes: number | null;
  /** Short, plain reason code for the Wallet, never raw provider text. */
  reason: string | null;
  mpesaReceipt: string | null;
  paymentExpiresAt: string | null;
  /** What the provider says the order is for, when it says. The ramp checks it against the stored order. */
  amountKes?: number | null;
  lightningAddress?: string | null;
}

/**
 * A verified webhook only says which order changed. The ramp then asks the provider for the order,
 * so a signed body alone can never complete an order. `ref` is null for test pings.
 */
export interface WebhookEvent {
  ref: string | null;
  eventId: string;
}

export interface Limits { minKes: number; maxKes: number }

export interface BuyProvider {
  readonly id: string;
  readonly limits: Limits;
  quote(amountKes: number): Promise<Quote>;
  start(request: StartRequest): Promise<ProviderOrder>;
  fetch(ref: string): Promise<ProviderOrder>;
  /** Returns null when the signature, timestamp or body is not valid. */
  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer, nowSeconds: number): WebhookEvent | null;
}

export type Fetch = typeof fetch;

/** Kenyan mobile numbers in the one form both providers accept. */
export function normalizePhone(input: string): string {
  const digits = input.replace(/[\s-]/g, '');
  const match = /^(?:\+?254|0)?([17]\d{8})$/.exec(digits);
  if (!match) throw new RampError(400, 'invalid_phone');
  return '254' + match[1];
}

const LN_ADDRESS = /^[a-z0-9._+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
export function checkLightningAddress(value: string): string {
  if (value.length > 120 || !LN_ADDRESS.test(value)) throw new RampError(400, 'invalid_lightning_address');
  return value.toLowerCase();
}

export function header(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/** Parses `t=<seconds>,v1=<hex>`, the shape Vukia and Bitika both use. */
export function parseTimestampedSignature(value: string | undefined): { t: number; v1: string } | null {
  if (!value || value.length > 512) return null;
  const parts = Object.fromEntries(value.split(',').map((p) => p.trim().split('=', 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isSafeInteger(t) || typeof parts.v1 !== 'string' || !/^[a-f0-9]{64}$/.test(parts.v1)) return null;
  return { t, v1: parts.v1 };
}
