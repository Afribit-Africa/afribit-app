import { beforeEach, describe, expect, it, vi } from 'vitest';
import { schnorr } from '@noble/curves/secp256k1.js';
import { hexToBytes, nip98EventId, type SignedNip98Event } from '@afribit/kernel';

const { readKey } = vi.hoisted(() => ({ readKey: vi.fn() }));
vi.mock('expo-secure-store', () => ({ getItemAsync: readKey, WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device' }));
vi.mock('expo-crypto', () => ({ getRandomBytes: () => new Uint8Array(32), randomUUID: () => 'test-nonce' }));
vi.mock('../src/shell/connectivity', () => ({ fetchMeshProof: vi.fn() }));

import { authorizeRequest } from '../src/shell/identity';
import { RAMP_ORIGIN } from '../src/shell/rampOrigins';
import { createRampClient } from '../src/wallet/rampCore';

const order = { id: '6f0c1c1e-8f7a-4f55-9d55-0a9a3b8e1c11', status: 'awaiting_payment', provider: 'vukia', amountKes: 500, feeKes: 15, sats: 3100, reason: null, mpesaReceipt: null, paymentExpiresAt: null, createdAt: '2026-12-09T10:00:00.000Z', updatedAt: '2026-12-09T10:00:00.000Z' };

function client(answer: (url: string, init: RequestInit) => Response | Promise<Response>, authorize = vi.fn(async () => 'Nostr signed')) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const ramp = createRampClient({
    origin: RAMP_ORIGIN,
    authorize,
    fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return answer(url, init); }) as typeof fetch,
  });
  return { ramp, calls, authorize };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Wallet ramp client', () => {
  it('signs the exact body it sends and returns the order', async () => {
    const c = client(() => json(201, order));
    const result = await c.ramp.createOrder({ amountKes: 500, phone: '254712345678', lightningAddress: 'me@blink.sv', clientOrderId: 'c'.repeat(36) });
    expect(result).toEqual({ ok: true, value: order });
    expect(c.calls[0]!.url).toBe(RAMP_ORIGIN + '/v1/buy/orders');
    expect(c.authorize).toHaveBeenCalledWith(RAMP_ORIGIN + '/v1/buy/orders', c.calls[0]!.init.body);
    expect((c.calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Nostr signed');
  });

  it('sorts quotes by sats and drops malformed ones', async () => {
    const c = client(() => json(200, { quotes: [{ provider: 'a', amountKes: 500, feeKes: 1, sats: 10, kesPerBtc: 1, expiresAt: null }, { provider: 'b', amountKes: 500, feeKes: 1, sats: 20, kesPerBtc: 1 }, { provider: 'x' }], limits: { minKes: 10, maxKes: 5000 } }));
    const result = await c.ramp.quote(500);
    expect(result.ok && result.value.quotes.map((q) => q.provider)).toEqual(['b', 'a']);
    expect(result.ok && result.value.limits).toEqual({ minKes: 10, maxKes: 5000 });
  });

  it('turns every failure into a code the Wallet can show', async () => {
    expect(await client(() => json(422, { error: 'amount_out_of_range', limits: { minKes: 10, maxKes: 5000 } })).ramp.quote(9)).toEqual({ ok: false, error: 'amount_out_of_range', limits: { minKes: 10, maxKes: 5000 } });
    expect(await client(() => json(429, { error: 'rate_limited' })).ramp.orderStatus(order.id)).toMatchObject({ ok: false, error: 'rate_limited' });
    expect(await client(() => json(503, { error: 'no_provider_available' })).ramp.quote(500)).toMatchObject({ ok: false, error: 'unavailable' });
    expect(await client(() => json(400, { error: 'something_internal' })).ramp.quote(500)).toMatchObject({ ok: false, error: 'unknown' });
    expect(await client(() => { throw new TypeError('Network request failed'); }).ramp.quote(500)).toEqual({ ok: false, error: 'offline' });
    expect(await client(() => json(200, { ...order, status: 'pwned' })).ramp.orderStatus(order.id)).toEqual({ ok: false, error: 'unknown' });
    const unsigned = client(() => json(200, order), vi.fn(async () => { throw new Error('identity is not set up'); }));
    expect(await unsigned.ramp.orderStatus(order.id)).toEqual({ ok: false, error: 'not_signed_in' });
    expect(unsigned.calls).toHaveLength(0);
  });
});

describe('Wallet signing authority', () => {
  beforeEach(() => { readKey.mockReset().mockResolvedValue('03'.repeat(32)); });
  const request = { method: 'POST' as const, bodySha256: '0'.repeat(64), allowedOrigins: [RAMP_ORIGIN] };

  it('signs the three Buy routes on the ramp origin', async () => {
    for (const path of ['/v1/buy/quote', '/v1/buy/orders', '/v1/buy/orders/status']) {
      const header = await authorizeRequest('wallet', { ...request, url: RAMP_ORIGIN + path });
      const event: SignedNip98Event = JSON.parse(atob(header.slice('Nostr '.length)));
      expect(event.tags).toContainEqual(['u', RAMP_ORIGIN + path]);
      expect(schnorr.verify(hexToBytes(event.sig), hexToBytes(event.id), hexToBytes(event.pubkey))).toBe(true);
      expect(event.id).toBe(nip98EventId(event, event.pubkey));
    }
  });

  it('refuses any other path or origin before reading the key', async () => {
    await expect(authorizeRequest('wallet', { ...request, url: RAMP_ORIGIN + '/webhooks/vukia' })).rejects.toThrow();
    await expect(authorizeRequest('wallet', { ...request, url: RAMP_ORIGIN + '/v1/buy/quote?x=1' })).rejects.toThrow();
    await expect(authorizeRequest('wallet', { ...request, url: 'https://tasks-api.insats.org/v1/buy/quote', allowedOrigins: ['https://tasks-api.insats.org'] })).rejects.toThrow();
    await expect(authorizeRequest('tasks', { ...request, url: RAMP_ORIGIN + '/v1/buy/quote' })).rejects.toThrow();
    expect(readKey).not.toHaveBeenCalled();
  });
});
