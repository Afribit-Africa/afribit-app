import type { BuyLimits, BuyOrder, BuyQuote, RampClient, RampErrorCode, RampResult } from '@afribit/wallet-app';

export interface RampClientDeps {
  /** Exact HTTPS origin of the ramp service. */
  readonly origin: string;
  /** Returns the `Authorization` header for one request, or throws when the identity cannot sign. */
  readonly authorize: (url: string, body: string) => Promise<string>;
  readonly fetch: typeof fetch;
  readonly timeoutMs?: number;
}

const STATUSES = new Set(['awaiting_payment', 'sending', 'completed', 'failed', 'review']);
/** Server codes the Wallet can act on; anything else becomes `unknown`. */
const PASS_THROUGH: Readonly<Record<string, RampErrorCode>> = {
  amount_out_of_range: 'amount_out_of_range',
  invalid_amount: 'amount_out_of_range',
  invalid_phone: 'invalid_phone',
  invalid_lightning_address: 'invalid_lightning_address',
  rate_limited: 'rate_limited',
  phone_rate_limited: 'rate_limited',
  service_busy: 'offline',
  no_provider_available: 'unavailable',
  ramp_unavailable: 'unavailable',
  provider_error: 'unavailable',
  provider_unreachable: 'unavailable',
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function limitsOf(value: unknown): BuyLimits | null {
  if (!isRecord(value)) return null;
  const minKes = num(value.minKes);
  const maxKes = num(value.maxKes);
  return minKes !== null && maxKes !== null ? { minKes, maxKes } : null;
}

function quoteOf(value: unknown): BuyQuote | null {
  if (!isRecord(value)) return null;
  const provider = text(value.provider);
  const amountKes = num(value.amountKes);
  const feeKes = num(value.feeKes);
  const sats = num(value.sats);
  const kesPerBtc = num(value.kesPerBtc);
  if (!provider || amountKes === null || feeKes === null || sats === null || kesPerBtc === null) return null;
  return { provider, amountKes, feeKes, sats, kesPerBtc, expiresAt: text(value.expiresAt) };
}

/** The server's order, checked field by field; a malformed answer is never shown as an order. */
export function orderOf(value: unknown): BuyOrder | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const status = text(value.status);
  const amountKes = num(value.amountKes);
  const createdAt = text(value.createdAt);
  const updatedAt = text(value.updatedAt);
  if (!id || !status || !STATUSES.has(status) || amountKes === null || !createdAt || !updatedAt) return null;
  return {
    id,
    status: status as BuyOrder['status'],
    provider: text(value.provider),
    amountKes,
    feeKes: num(value.feeKes),
    sats: num(value.sats),
    reason: text(value.reason),
    mpesaReceipt: text(value.mpesaReceipt),
    paymentExpiresAt: text(value.paymentExpiresAt),
    createdAt,
    updatedAt,
  };
}

export function createRampClient(deps: RampClientDeps): RampClient {
  async function post<T>(path: string, payload: unknown, read: (json: unknown) => T | null): Promise<RampResult<T>> {
    const url = deps.origin + path;
    const body = JSON.stringify(payload);
    let authorization: string;
    try {
      authorization = await deps.authorize(url, body);
    } catch {
      return { ok: false, error: 'not_signed_in' };
    }
    let response: Response;
    // AbortSignal.timeout is not available on every React Native runtime.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 45_000);
    try {
      response = await deps.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: authorization },
        body,
        signal: controller.signal,
      });
    } catch {
      return { ok: false, error: 'offline' };
    } finally {
      clearTimeout(timer);
    }
    let json: unknown = null;
    try {
      json = await response.json();
    } catch {
      // An empty or non-JSON body is handled below as an unusable answer.
    }
    if (response.ok) {
      const value = read(json);
      return value === null ? { ok: false, error: 'unknown' } : { ok: true, value };
    }
    const code = isRecord(json) ? text(json.error) : null;
    const error: RampErrorCode = (code && PASS_THROUGH[code]) || (response.status >= 500 ? 'unavailable' : response.status === 429 ? 'rate_limited' : 'unknown');
    return { ok: false, error, limits: isRecord(json) ? limitsOf(json.limits) : null };
  }

  return {
    quote: (amountKes) =>
      post('/v1/buy/quote', { amountKes }, (json) => {
        if (!isRecord(json) || !Array.isArray(json.quotes)) return null;
        const quotes = json.quotes.map(quoteOf).filter((q): q is BuyQuote => q !== null).sort((a, b) => b.sats - a.sats);
        return { quotes, limits: limitsOf(json.limits) };
      }),
    createOrder: (input) =>
      post('/v1/buy/orders', { amountKes: input.amountKes, phone: input.phone, lightningAddress: input.lightningAddress, clientOrderId: input.clientOrderId }, orderOf),
    orderStatus: (id) => post('/v1/buy/orders/status', { id }, orderOf),
  };
}
