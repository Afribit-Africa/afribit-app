import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseTimestampedSignature } from './types.ts';

export function hmacHex(algorithm: 'sha256' | 'sha512', secret: string, data: Buffer | string): string {
  return createHmac(algorithm, secret).update(data).digest('hex');
}

export function equalHex(a: string, b: string): boolean {
  if (a.length !== b.length || !/^[a-f0-9]*$/.test(a) || !/^[a-f0-9]*$/.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

/** Stripe-style `t=…,v1=…` over "<t>.<raw body>", rejected outside a 300 s window. */
export function verifyTimestamped(value: string | undefined, secret: string, rawBody: Buffer, nowSeconds: number): boolean {
  const parsed = parseTimestampedSignature(value);
  if (!parsed || Math.abs(nowSeconds - parsed.t) > 300) return false;
  const expected = hmacHex('sha256', secret, Buffer.concat([Buffer.from(parsed.t + '.'), rawBody]));
  return equalHex(expected, parsed.v1);
}
