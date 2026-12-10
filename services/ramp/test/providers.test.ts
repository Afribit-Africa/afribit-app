import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BitikaProvider } from '../src/providers/bitika.ts';
import { VukiaProvider } from '../src/providers/vukia.ts';
import { RampError, advances, checkLightningAddress, normalizePhone, type StartRequest } from '../src/types.ts';
import { fakeFetch, stripeStyle } from './helpers.ts';

const now = 1_795_500_000;
const orderId = '0b6f3a52-7c1e-4d2a-9f43-5e8a1c2b3d4e';
const request: StartRequest = { amountKes: 500, phone: '254700000000', lightningAddress: 'a@blink.sv', idempotencyKey: 'afribit-' + orderId, customer: 'aos_' + 'c'.repeat(40) };
const vukiaOrder = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 'test_' + 'a'.repeat(32), object: 'order', status, amount: 50_000, fee: 1_500, sats: 3_100, failure: null,
  payment: { method: 'mpesa_prompt', expires_at: '2026-12-09T10:02:00Z' }, ...extra,
});
const rejects = (code: string, retryable: boolean) => (error: unknown) => error instanceof RampError && error.code === code && error.retryable === retryable;
const vukiaWith = (...answers: Parameters<typeof fakeFetch>) => {
  const f = fakeFetch(...answers);
  return { f, vukia: new VukiaProvider({ baseUrl: 'https://sandbox.vukia.app/v1', apiKey: 'vk_test_x', webhookSecret: 'whsec_x', fetch: f.fetch }) };
};
const bitikaWith = (key: string, ...answers: Parameters<typeof fakeFetch>) => {
  const f = fakeFetch(...answers);
  return { f, bitika: new BitikaProvider({ baseUrl: 'https://bitikaserver.up.railway.app', apiKey: key, webhookSecret: 'bs', fetch: f.fetch }) };
};
const hash = 'ab'.repeat(32);

test('phone numbers normalise to 254 and reject anything that is not a Kenyan mobile', () => {
  for (const input of ['0712345678', '+254712345678', '254712345678', '0712 345 678', '0112345678']) assert.match(normalizePhone(input), /^254[17]\d{8}$/);
  for (const input of ['071234567', '0812345678', '+255712345678', 'abc']) assert.throws(() => normalizePhone(input));
  assert.equal(checkLightningAddress('Name@Blink.SV'), 'name@blink.sv');
  assert.throws(() => checkLightningAddress('lnurl1dp68gurn8ghj7'));
});

test('order states only move forward and stop at a final state', () => {
  assert.equal(advances('awaiting_payment', 'sending'), true);
  assert.equal(advances('sending', 'awaiting_payment'), false);
  assert.equal(advances('review', 'completed'), true);
  assert.equal(advances('completed', 'failed'), false);
  assert.equal(advances('failed', 'completed'), false);
});

test('Vukia: cents, idempotency key, customer device and reference are sent; status maps to the shared states', async () => {
  const quoted = vukiaWith(() => ({ body: { object: 'quote', amount: 50_000, fee: 1_500, sats: 3_100, kes_per_btc: 15_500_000, expires_at: '2026-12-09T10:01:00Z' } }));
  const quote = await quoted.vukia.quote(500);
  assert.deepEqual(quoted.f.calls[0]!.body, { amount: 50_000 });
  assert.deepEqual([quote.feeKes, quote.sats], [15, 3_100]);
  const { f, vukia } = vukiaWith(() => ({ status: 201, body: vukiaOrder('awaiting_payment') }), () => ({ body: vukiaOrder('processing') }));
  const order = await vukia.start(request);
  assert.deepEqual(f.calls[0]!.body, {
    amount: 50_000, phone: '254700000000', lightning_address: 'a@blink.sv', payment_method: 'mpesa_prompt', currency: 'KES',
    reference: request.idempotencyKey, customer_device: request.customer,
  });
  assert.equal(f.calls[0]!.headers['idempotency-key'], request.idempotencyKey);
  assert.equal(f.calls[0]!.headers.authorization, 'Bearer vk_test_x');
  assert.deepEqual([order.status, order.feeKes, order.amountKes], ['awaiting_payment', 15, 500]);
  assert.equal((await vukia.fetch(order.ref)).status, 'sending');
  assert.throws(() => new VukiaProvider({ baseUrl: 'https://api.vukia.app/v1', apiKey: 'sk_live_x', webhookSecret: '' }));
});

test('Vukia: only refusals made before any prompt let another provider try', async () => {
  const failing = (status: number, code: string) => vukiaWith(() => ({ status, body: { error: { code, message: 'x' } } })).vukia;
  for (const code of ['liquidity_paused', 'liquidity_unavailable', 'service_paused', 'daily_limit_reached', 'customer_daily_limit']) {
    await assert.rejects(failing(503, code).start(request), rejects('provider_error', true), code);
  }
  // Vukia may already have asked M-Pesa: stay with Vukia and resume with the same key.
  await assert.rejects(failing(502, 'upstream_unavailable').start(request), rejects('provider_uncertain', false));
  await assert.rejects(failing(503, 'service_unavailable').start(request), rejects('provider_uncertain', false));
  await assert.rejects(failing(409, 'request_in_progress').start(request), rejects('order_in_progress', false));
  await assert.rejects(failing(400, 'invalid_phone').start(request), rejects('invalid_phone', false));
  await assert.rejects(vukiaWith(() => ({ status: 201, body: { surprise: true } })).vukia.start(request), rejects('provider_uncertain', false));
  const timeout = vukiaWith(() => new Error('timeout')).vukia;
  await assert.rejects(timeout.start(request), rejects('provider_unreachable', false));
  await assert.rejects(timeout.quote(500), rejects('provider_unreachable', true));
});

test('Vukia: a webhook names the order to look up, and needs a fresh valid signature', () => {
  const { vukia } = vukiaWith(() => ({ body: {} }));
  const body = JSON.stringify({ id: 'evt_1', type: 'order.completed', data: { object: vukiaOrder('completed') } });
  assert.deepEqual(vukia.verifyWebhook({ 'vukia-signature': stripeStyle('whsec_x', now, body) }, Buffer.from(body), now), { ref: 'test_' + 'a'.repeat(32), eventId: 'evt_1' });
  const ping = JSON.stringify({ id: 'evt_2', type: 'ping', data: { message: 'hi' } });
  assert.deepEqual(vukia.verifyWebhook({ 'vukia-signature': stripeStyle('whsec_x', now, ping) }, Buffer.from(ping), now), { ref: null, eventId: 'evt_2' });
  assert.equal(vukia.verifyWebhook({ 'vukia-signature': stripeStyle('wrong', now, body) }, Buffer.from(body), now), null);
  assert.equal(vukia.verifyWebhook({ 'vukia-signature': stripeStyle('whsec_x', now - 301, body) }, Buffer.from(body), now), null);
  assert.equal(vukia.verifyWebhook({ 'vukia-signature': stripeStyle('whsec_x', now, body) }, Buffer.from(body + ' '), now), null);
  const unsigned = new VukiaProvider({ baseUrl: 'https://api.vukia.app/v1', apiKey: 'vk_live_x', webhookSecret: '' });
  assert.equal(unsigned.verifyWebhook({ 'vukia-signature': stripeStyle('', now, body) }, Buffer.from(body), now), null);
});

test('Bitika: quote uses the provider\'s own sats and fee for the exact amount', async () => {
  const { f, bitika } = bitikaWith('bk_test_x', () => ({ body: { success: true, data: { kesAmount: 1000, satsAmount: 8_400, feePercentage: 0.03 } } }));
  const quote = await bitika.quote(1000);
  assert.equal(f.calls[0]!.url, 'https://bitikaserver.up.railway.app/api/v1/exchange/rate?amount=1000');
  assert.deepEqual([quote.sats, quote.feeKes], [8_400, 30]);
  const wrong = bitikaWith('bk_test_x', () => ({ body: { success: true, data: { kesAmount: 999, satsAmount: 8_400, feePercentage: 0.03 } } })).bitika;
  await assert.rejects(wrong.quote(1000), rejects('provider_bad_response', true));
  await assert.rejects(bitikaWith('bk_test_x', () => ({ body: { rate: 12_500_000 } })).bitika.quote(1000), rejects('provider_bad_response', true));
});

test('Bitika: a live collect answers PENDING with a qadi_ code; the idempotency key is the bare order UUID', async () => {
  const { f, bitika } = bitikaWith('bk_live_x', () => ({ status: 201, body: { transaction_code: 'qadi_' + 'f'.repeat(32), status: 'PENDING' } }));
  const order = await bitika.start({ ...request, amountKes: 1000 });
  assert.equal(f.calls[0]!.url, 'https://bitikaserver.up.railway.app/api/v1/xwift/collect');
  assert.deepEqual(f.calls[0]!.body, { amount: '1000', phone: '254700000000', lightningAddress: 'a@blink.sv' });
  assert.equal(f.calls[0]!.headers['idempotency-key'], orderId);
  assert.deepEqual([order.ref, order.status], ['qadi_' + 'f'.repeat(32), 'awaiting_payment']);
});

test('Bitika: a generic 400, a 5xx or an unreadable 2xx on collect is uncertain; a rejected key is not', async () => {
  const failing = (status: number, body: unknown = { code: status, message: 'An unexpected error occurred. Please try again.' }) => bitikaWith('bk_live_x', () => ({ status, body })).bitika;
  await assert.rejects(failing(400).start(request), rejects('provider_uncertain', false));
  await assert.rejects(failing(500).start(request), rejects('provider_uncertain', false));
  await assert.rejects(failing(409).start(request), rejects('order_in_progress', false));
  await assert.rejects(failing(201, { transaction_code: 'SBX-1234', status: 'PENDING' }).start(request), rejects('provider_uncertain', false));
  await assert.rejects(failing(401).start(request), rejects('provider_error', true));
  // A named refusal sends no prompt; the minimum it reports is kept for the next quotes.
  const low = failing(400, { statusCode: 400, error: 'Bad Request', code: 'AMOUNT_BELOW_MINIMUM', message: 'The minimum purchase is KES 155.', minKes: 155, maxKes: 10000 });
  await assert.rejects(low.start(request), rejects('provider_error', true));
  assert.equal(low.limits.minKes, 155);
});

test('Bitika: fulfilled counts only with sats and a payment hash; sandbox and live codes never mix', async () => {
  const tx = (data: Record<string, unknown>) => () => ({ body: { success: true, data: { transaction_code: 'SBX-1234', amount: 500, lightningAddress: 'a@blink.sv', ...data } } });
  const done = await bitikaWith('bk_test_x', tx({ status: 'fulfilled', sats: 86, paymentHash: hash })).bitika.fetch('SBX-1234');
  assert.deepEqual([done.status, done.sats, done.amountKes, done.lightningAddress], ['completed', 86, 500, 'a@blink.sv']);
  assert.equal((await bitikaWith('bk_test_x', tx({ status: 'fulfilled', sats: 86, paymentHash: null })).bitika.fetch('SBX-1234')).status, 'sending');
  assert.equal((await bitikaWith('bk_test_x', tx({ status: 'payment_failed', sats: null })).bitika.fetch('SBX-1234')).status, 'review');
  await assert.rejects(bitikaWith('bk_live_x', tx({ status: 'fulfilled' })).bitika.fetch('SBX-1234'), rejects('invalid_reference', false));
});

test('Bitika: a webhook names the transaction to look up; without a secret every webhook is refused', () => {
  const { bitika } = bitikaWith('bk_live_x', () => ({ body: {} }));
  const body = JSON.stringify({ id: 'evt_9', event: 'payment.completed', data: { transaction_code: 'qadi_abc123' } });
  assert.deepEqual(bitika.verifyWebhook({ 'x-bitika-signature': stripeStyle('bs', now, body) }, Buffer.from(body), now), { ref: 'qadi_abc123', eventId: 'evt_9' });
  assert.equal(bitika.verifyWebhook({ 'x-bitika-signature': stripeStyle('other', now, body) }, Buffer.from(body), now), null);
  const unsigned = new BitikaProvider({ baseUrl: 'https://bitikaserver.up.railway.app', apiKey: 'bk_live_x', webhookSecret: '' });
  assert.equal(unsigned.verifyWebhook({ 'x-bitika-signature': stripeStyle('', now, body) }, Buffer.from(body), now), null);
  assert.throws(() => new BitikaProvider({ baseUrl: 'https://bitikaserver.up.railway.app', apiKey: 'qadi_x', webhookSecret: '' }));
});
