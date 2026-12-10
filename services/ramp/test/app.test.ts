import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';
import { createRamp } from '../src/app.ts';
import { sha256, type AuthConfig } from '../src/auth.ts';
import { BuyRouter } from '../src/router.ts';
import { RampStore } from '../src/store.ts';
import { RampError, type BuyProvider } from '../src/types.ts';
import { fakeProvider } from './helpers.ts';

const config: AuthConfig = { publicOrigin: 'https://ramp.afribit.test', identityPepper: randomBytes(32).toString('hex') };

async function harness(providers: BuyProvider[]) {
  const directory = mkdtempSync(join(tmpdir(), 'afribit-ramp-'));
  const store = new RampStore(join(directory, 'ramp.sqlite'));
  let offset = 0;
  const now = () => Math.floor(Date.now() / 1000) + offset;
  const { server, reconcile } = createRamp({ config, store, router: new BuyRouter(providers), now });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const user = generateSecretKey();

  // A nonce, as the Wallet sends, so two identical requests in the same second are distinct events.
  async function call(path: string, body: unknown, options: { key?: Uint8Array; tamper?: boolean } = {}) {
    const raw = JSON.stringify(body);
    const event = finalizeEvent({ kind: 27235, content: '', created_at: now(), tags: [['u', config.publicOrigin + path], ['method', 'POST'], ['payload', sha256(options.tamper ? raw + ' ' : raw)], ['nonce', randomUUID()]] }, options.key ?? user);
    const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Nostr ' + Buffer.from(JSON.stringify(event)).toString('base64') }, body: raw });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  }
  const order = (overrides: Record<string, unknown> = {}) => ({ amountKes: 500, phone: '0712345678', lightningAddress: 'me@blink.sv', clientOrderId: randomUUID(), ...overrides });
  return {
    call, order, store, reconcile, base,
    advance(seconds: number) { offset += seconds; },
    async close() { await new Promise((resolve) => server.close(resolve)); store.close(); rmSync(directory, { recursive: true }); },
  };
}

test('quote returns every provider best first, and the amount range when out of bounds', async () => {
  const h = await harness([fakeProvider('vukia', 3000).provider, fakeProvider('bitika', 3100, { maxKes: 10_000 }).provider]);
  const quote = await h.call('/v1/buy/quote', { amountKes: 500 });
  assert.equal(quote.status, 200);
  assert.deepEqual((quote.body.quotes as Array<{ provider: string }>).map((q) => q.provider), ['bitika', 'vukia']);
  const tooBig = await h.call('/v1/buy/quote', { amountKes: 20_000 });
  assert.equal(tooBig.status, 422);
  assert.deepEqual(tooBig.body.limits, { minKes: 10, maxKes: 10_000 });
  await h.close();
});

test('requests must be signed for this exact URL and body, and cannot be replayed', async () => {
  const h = await harness([fakeProvider('vukia', 3000).provider]);
  assert.equal((await h.call('/v1/buy/quote', { amountKes: 500 }, { tamper: true })).body.error, 'request_binding_failed');
  const response = await fetch(h.base + '/v1/buy/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"amountKes":500}' });
  assert.equal(response.status, 401);
  await h.close();
});

test('an order starts with the best provider, a retry returns the same order, and the phone is not kept', async () => {
  const best = fakeProvider('bitika', 3100);
  const h = await harness([fakeProvider('vukia', 3000).provider, best.provider]);
  const body = h.order();
  const first = await h.call('/v1/buy/orders', body);
  assert.equal(first.status, 201);
  assert.equal(first.body.provider, 'bitika');
  assert.equal(first.body.status, 'awaiting_payment');
  assert.equal(JSON.stringify(first.body).includes('712345678'), false);
  assert.equal(best.started[0]!.phone, '254712345678');
  assert.equal(best.started[0]!.idempotencyKey, 'afribit-' + first.body.id);
  assert.equal(h.store.byId(first.body.id as string)!.phone, null);

  const again = await h.call('/v1/buy/orders', body);
  assert.equal(again.body.id, first.body.id);
  assert.equal(best.started.length, 1, 'a retried request must not send a second prompt');
  assert.equal((await h.call('/v1/buy/orders', { ...body, amountKes: 900 })).body.error, 'client_order_id_reused');
  await h.close();
});

test('status refreshes from the provider and is private to the person who made the order', async () => {
  const h = await harness([fakeProvider('vukia', 3000).provider]);
  const made = await h.call('/v1/buy/orders', h.order());
  h.advance(6);
  const status = await h.call('/v1/buy/orders/status', { id: made.body.id });
  assert.equal(status.body.status, 'sending');
  const stranger = await h.call('/v1/buy/orders/status', { id: made.body.id }, { key: generateSecretKey() });
  assert.equal(stranger.status, 404);
  await h.close();
});

test('a webhook is only a cue: the order moves by an authenticated lookup, never by the signed body', async () => {
  let lookup: 'completed' | 'sending' = 'completed';
  let lookupFails = false;
  const p = fakeProvider('vukia', 3000, { fetch: (ref) => {
    if (lookupFails) throw new RampError(502, 'provider_error', true);
    return { ref, status: lookup, sats: 2999, feeKes: 1, reason: null, mpesaReceipt: 'SAB1CD2EF3', paymentExpiresAt: null, amountKes: 500 };
  } });
  let eventId = 'evt_1';
  p.provider.verifyWebhook = (headers) => headers['x-test'] === 'ok' ? { ref: 'vukia-ref-1', eventId } : headers['x-test'] === 'ping' ? { ref: null, eventId: 'evt_ping' } : null;
  const h = await harness([p.provider]);
  const made = await h.call('/v1/buy/orders', h.order());
  const send = (headers: Record<string, string>) => fetch(h.base + '/webhooks/vukia', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }, body: '{}' });
  assert.equal((await send({})).status, 401);
  assert.equal((await send({ 'x-test': 'ping' })).status, 200);
  lookupFails = true;
  assert.equal((await send({ 'x-test': 'ok' })).status, 503, 'a failed lookup asks the provider to deliver again');
  assert.equal(h.store.byId(made.body.id as string)!.status, 'awaiting_payment');
  lookupFails = false;
  assert.equal((await send({ 'x-test': 'ok' })).status, 200);
  lookup = 'sending'; eventId = 'evt_2';
  assert.equal((await send({ 'x-test': 'ok' })).status, 200);
  const row = h.store.byId(made.body.id as string)!;
  assert.deepEqual([row.status, row.sats, row.mpesa_receipt], ['completed', 2999, 'SAB1CD2EF3']);
  await h.close();
});

test('a provider answer for a different amount or wallet goes to review, never to completed', async () => {
  const p = fakeProvider('bitika', 3000, { fetch: (ref) => ({ ref, status: 'completed', sats: 3000, feeKes: null, reason: null, mpesaReceipt: null, paymentExpiresAt: null, amountKes: 500, lightningAddress: 'thief@blink.sv' }) });
  const h = await harness([p.provider]);
  const made = await h.call('/v1/buy/orders', h.order());
  h.advance(6);
  const status = await h.call('/v1/buy/orders/status', { id: made.body.id });
  assert.deepEqual([status.body.status, status.body.reason], ['review', 'provider_mismatch']);
  await h.close();
});

test('each person has one stable, opaque customer id for the provider', async () => {
  const p = fakeProvider('vukia', 3000);
  const h = await harness([p.provider]);
  await h.call('/v1/buy/orders', h.order());
  await h.call('/v1/buy/orders', h.order({ phone: '0723456789' }));
  await h.call('/v1/buy/orders', h.order({ phone: '0734567890' }), { key: generateSecretKey() });
  const [a, b, c] = p.started.map((r) => r.customer);
  assert.match(a!, /^aos_[a-f0-9]{40}$/);
  assert.equal(a, b);
  assert.notEqual(a, c);
  await h.close();
});

test('an uncertain start keeps the order open and resumes with the same key, then gives up to review', async () => {
  let fail = true;
  const p = fakeProvider('vukia', 3000, { start: () => { if (fail) throw new RampError(502, 'provider_uncertain', false); return undefined as never; } });
  const h = await harness([p.provider]);
  const made = await h.call('/v1/buy/orders', h.order());
  assert.equal(made.status, 202);
  assert.equal(made.body.status, 'awaiting_payment');
  fail = false;
  h.advance(31);
  assert.equal(await h.reconcile(), 1);
  assert.equal(p.started.length, 2);
  assert.equal(p.started[0]!.idempotencyKey, p.started[1]!.idempotencyKey);
  assert.ok(h.store.byId(made.body.id as string)!.provider_ref);

  fail = true;
  const stuck = await h.call('/v1/buy/orders', h.order());
  h.advance(200);
  await h.reconcile();
  const row = h.store.byId(stuck.body.id as string)!;
  assert.deepEqual([row.status, row.reason, row.phone], ['review', 'provider_unconfirmed', null]);
  await h.close();
});

test('one phone number gets at most three prompts in ten minutes', async () => {
  const h = await harness([fakeProvider('vukia', 3000).provider]);
  for (let i = 0; i < 3; i++) assert.equal((await h.call('/v1/buy/orders', h.order())).status, 201);
  const fourth = await h.call('/v1/buy/orders', h.order({}), { key: generateSecretKey() });
  assert.deepEqual([fourth.status, fourth.body.error], [429, 'rate_limited']);
  await h.close();
});
