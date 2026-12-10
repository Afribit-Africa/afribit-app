import { RampError, normalizePhone } from '../types.ts';

/**
 * Paying M-Pesa from Afribit's KES float: send money (B2C), Buy Goods till, Paybill and Pochi la Biashara.
 * Not reachable over HTTP yet. The flow that funds it (the person pays a Lightning invoice first, then the
 * float pays out) needs the licensing review in docs/ramps-research.md before it is switched on.
 */
export type PayoutDestination =
  | { kind: 'phone'; phone: string }
  | { kind: 'till'; till: string }
  | { kind: 'paybill'; paybill: string; account: string }
  | { kind: 'pochi'; phone: string };

export interface PayoutRequest {
  amountKes: number;
  destination: PayoutDestination;
  /** Our order id. Sent as the provider's external reference so a retry or a webhook maps back to one payout. */
  reference: string;
  /** Shown on the recipient's statement where the provider allows it. */
  description: string;
}

export type PayoutStatus = 'pending' | 'completed' | 'failed';
export interface PayoutResult { ref: string; status: PayoutStatus; receipt: string | null; reason: string | null }
export interface PayoutEvent { ref: string; reference: string | null; status: PayoutStatus; receipt: string | null; eventId: string }

export interface PayoutProvider {
  readonly id: string;
  /** Kinds this provider can pay, with its per-payout range. */
  readonly supports: Readonly<Partial<Record<PayoutDestination['kind'], { minKes: number; maxKes: number }>>>;
  send(request: PayoutRequest): Promise<PayoutResult>;
  /** Null when the provider only reports results by webhook. */
  fetch: ((ref: string) => Promise<PayoutResult>) | null;
  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer): PayoutEvent | null;
}

/** Checks a destination the person typed and returns it in one canonical form. */
export function checkDestination(destination: PayoutDestination): PayoutDestination {
  switch (destination.kind) {
    case 'phone': return { kind: 'phone', phone: normalizePhone(destination.phone) };
    case 'pochi': return { kind: 'pochi', phone: normalizePhone(destination.phone) };
    case 'till':
      if (!/^\d{5,8}$/.test(destination.till)) throw new RampError(400, 'invalid_till');
      return destination;
    case 'paybill': {
      const account = destination.account.trim();
      if (!/^\d{5,7}$/.test(destination.paybill)) throw new RampError(400, 'invalid_paybill');
      // M-Pesa account references are at most 20 characters.
      if (!/^[A-Za-z0-9 ._#/-]{1,20}$/.test(account)) throw new RampError(400, 'invalid_account');
      return { kind: 'paybill', paybill: destination.paybill, account };
    }
    default: throw new RampError(400, 'invalid_destination');
  }
}

export function checkPayout(provider: PayoutProvider, request: PayoutRequest): PayoutRequest {
  const destination = checkDestination(request.destination);
  const range = provider.supports[destination.kind];
  if (!range) throw new RampError(422, 'destination_not_supported');
  if (!Number.isSafeInteger(request.amountKes) || request.amountKes < range.minKes || request.amountKes > range.maxKes) throw new RampError(422, 'amount_out_of_range');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(request.reference)) throw new RampError(400, 'invalid_reference');
  return { ...request, destination, description: request.description.replace(/[^A-Za-z0-9 .,-]/g, '').slice(0, 40) || 'Afribit' };
}
