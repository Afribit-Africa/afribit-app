import type { ConnectivitySnapshot } from '@afribit/feature-sdk';
import { CHAT_POLICY } from './policy';
import type { ChatRoom } from './types';

export class ChatError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}
export function canReachMesh(c: ConnectivitySnapshot): boolean {
  return (c.meshTrust === 'attested' || c.meshTrust === 'local-verified') && ['INTERNET', 'LOCAL_ONLY', 'DEGRADED'].includes(c.state);
}
export function requireEncryptedRoom(room: ChatRoom | undefined): ChatRoom {
  if (!room?.encrypted) throw new ChatError('encryption-required');
  if (room.verification === 'changed') throw new ChatError('verification-changed');
  return room;
}
export function validateMessage(text: string): string {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > CHAT_POLICY.maxMessageCharacters) throw new ChatError('invalid-message');
  return trimmed;
}
export function validateUserId(value: string, serverName: string): string {
  if (!/^@[a-z0-9_.=/-]+:[A-Za-z0-9.-]+(?::[0-9]+)?$/.test(value) || value.split(':').slice(1).join(':') !== serverName) throw new ChatError('invalid-contact');
  return value;
}
/** A contact QR identifies someone. Only the native verification exchange establishes trust. */
export function parseContact(payload: string, serverName: string): { userId: string; verification: string } {
  if (payload.length > 4096) throw new ChatError('invalid-contact');
  let value: unknown;
  try { value = JSON.parse(payload); } catch { throw new ChatError('invalid-contact'); }
  if (!value || typeof value !== 'object') throw new ChatError('invalid-contact');
  const q = value as Record<string, unknown>;
  if (q.v !== 1 || q.type !== 'afribit.chat.contact' || typeof q.userId !== 'string' || typeof q.verification !== 'string' || q.verification.length < 16 || q.verification.length > 2048) throw new ChatError('invalid-contact');
  return { userId: validateUserId(q.userId, serverName), verification: q.verification };
}
export function paymentRequest(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 16 || trimmed.length > 4096 || /[\s\u0000-\u001f]/.test(trimmed)) return null;
  // Full checksum/amount/expiry validation belongs to Wallet, which owns payment approval.
  if (/^(?:lightning:)?ln(?:bc|tb|bcrt)[0-9]*[munp]?1[02-9ac-hj-np-z]+$/i.test(trimmed) || /^(?:lightning:)?lnurl1[02-9ac-hj-np-z]+$/i.test(trimmed)) return trimmed.replace(/^lightning:/i, '');
  return null;
}

/**
 * The broker's `wallet.createRequest` limits (packages/kernel/src/broker.ts). Chat repeats
 * them so a bad request is refused before it reaches the broker, never as a Wallet denial.
 */
const REQUEST_NOTE_MAX = 140;
const REQUEST_MAX_KES = 1_000_000;
const REQUEST_MAX_SATS = 2_100_000_000_000_000;
/** Control characters (including newlines and tabs) and Unicode line separators, as in the broker. */
const CONTROL_OR_LINEBREAK = /[\u0000-\u001F\u007F\u2028\u2029]/;

/** A request amount the Wallet accepts: a finite whole number above zero, within the broker's cap. */
export function validateRequestAmount(amount: { currency: 'KES' | 'BTC'; value: number }): void {
  const { currency, value } = amount;
  if (!Number.isFinite(value) || value <= 0 || !Number.isInteger(value)) throw new ChatError('invalid-request');
  if (value > (currency === 'BTC' ? REQUEST_MAX_SATS : REQUEST_MAX_KES)) throw new ChatError('invalid-request');
}

/** The request note the Wallet accepts, trimmed, or undefined when none was given. */
export function validateRequestNote(note: string | undefined): string | undefined {
  if (note === undefined) return undefined;
  const trimmed = note.trim();
  if (trimmed.length > REQUEST_NOTE_MAX || CONTROL_OR_LINEBREAK.test(trimmed)) throw new ChatError('invalid-request');
  return trimmed;
}
