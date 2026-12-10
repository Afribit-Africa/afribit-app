import { createHash, createHmac } from 'node:crypto';
import { verifyEvent } from 'nostr-tools/pure';
import { RampError } from './types.ts';

export interface AuthConfig { publicOrigin: string; identityPepper: string }
export interface Principal { identityHash: string; replayKey: string; replayExpires: number }

export const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RampError(400, 'invalid_request');
  return value as Record<string, unknown>;
}
/** Keyed hash so the database never holds a phone number or a public key in a form that can be looked up. */
export function keyed(config: AuthConfig, domain: string, value: string): string {
  return createHmac('sha256', config.identityPepper).update(domain + '\0' + value).digest('hex');
}

/** NIP-98: a kind 27235 event signed by the Afribit OS identity, bound to method, exact URL and body hash. */
export function authenticate(config: AuthConfig, authorization: string | undefined, method: string, path: string, rawBody: Buffer, now: number): Principal {
  if (!authorization?.startsWith('Nostr ') || authorization.length > 8192) throw new RampError(401, 'invalid_authorization');
  let event: Record<string, unknown>;
  try {
    const encoded = authorization.slice(6);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error();
    event = object(JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')));
  } catch { throw new RampError(401, 'invalid_authorization'); }
  if (event.kind !== 27235 || event.content !== '' || typeof event.pubkey !== 'string' || !/^[a-f0-9]{64}$/.test(event.pubkey)
    || typeof event.id !== 'string' || typeof event.created_at !== 'number' || !Number.isSafeInteger(event.created_at)
    || event.created_at > now + 5 || event.created_at < now - 60 || !Array.isArray(event.tags)) throw new RampError(401, 'invalid_authorization');
  try { if (!verifyEvent(event as never)) throw new Error(); } catch { throw new RampError(401, 'invalid_signature'); }
  const tag = (name: string): string => {
    const tags = (event.tags as unknown[]).filter((t): t is string[] => Array.isArray(t) && t[0] === name);
    if (tags.length !== 1 || tags[0]!.length !== 2 || typeof tags[0]![1] !== 'string') throw new RampError(401, 'invalid_authorization');
    return tags[0]![1]!;
  };
  if (method !== 'POST' || tag('method') !== method || tag('u') !== config.publicOrigin + path || tag('payload') !== sha256(rawBody)) throw new RampError(401, 'request_binding_failed');
  return { identityHash: keyed(config, 'identity', event.pubkey), replayKey: 'event:' + event.id, replayExpires: now + 120 };
}
