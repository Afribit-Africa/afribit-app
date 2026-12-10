import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BuyRouter } from '../src/router.ts';
import { RampError } from '../src/types.ts';
import { fakeProvider } from './helpers.ts';

test('quotes are ranked by sats and filtered by each provider range', async () => {
  const router = new BuyRouter([fakeProvider('a', 100).provider, fakeProvider('b', 120).provider, fakeProvider('small', 999, { maxKes: 100 }).provider]);
  assert.deepEqual((await router.quotes(500)).map((q) => q.provider), ['b', 'a']);
  assert.deepEqual(router.limits(), { minKes: 10, maxKes: 5000 });
  await assert.rejects(router.quotes(6000), (e: unknown) => e instanceof RampError && e.code === 'amount_out_of_range');
});

test('start fails over only when the provider proves nothing was sent', async () => {
  const busy = fakeProvider('best', 200, { start: () => { throw new RampError(503, 'provider_error', true); } });
  const next = fakeProvider('next', 100);
  const attempts: string[] = [];
  const result = await new BuyRouter([busy.provider, next.provider]).start({ amountKes: 500, phone: '254700000000', lightningAddress: 'a@b.co', idempotencyKey: 'k1', customer: 'aos_1' }, (id) => attempts.push(id));
  assert.equal(result.provider, 'next');
  assert.deepEqual(attempts, ['best', 'next']);

  const uncertain = fakeProvider('best', 200, { start: () => { throw new RampError(504, 'provider_unreachable', false); } });
  const spare = fakeProvider('next', 100);
  await assert.rejects(new BuyRouter([uncertain.provider, spare.provider]).start({ amountKes: 500, phone: '254700000000', lightningAddress: 'a@b.co', idempotencyKey: 'k1', customer: 'aos_1' }, () => {}),
    (e: unknown) => e instanceof RampError && e.code === 'provider_unreachable');
  assert.equal(spare.started.length, 0, 'a second prompt must never be sent while the first may be live');
});

test('a provider that keeps failing is skipped for a minute, then tried again', async () => {
  let clock = 0;
  const broken = fakeProvider('broken', 500, { quote: () => { throw new Error('down'); } });
  const router = new BuyRouter([broken.provider, fakeProvider('ok', 100).provider], { now: () => clock });
  for (let i = 0; i < 3; i++) await router.quotes(500);
  assert.deepEqual(router.ids(), ['broken', 'ok']);
  assert.deepEqual((await router.quotes(500)).map((q) => q.provider), ['ok']);
  clock = 60_001;
  await router.quotes(500);
});

test('each provider refusal is reported with its own reason, and a bad detail is dropped', async () => {
  const events: unknown[] = [];
  const closed = fakeProvider('a', 200, { start: () => { throw new RampError(400, 'provider_error', true, 'liquidity_closed'); } });
  const small = fakeProvider('b', 100, { start: () => { throw new RampError(400, 'provider_error', true, 'bad detail with spaces'); } });
  const router = new BuyRouter([closed.provider, small.provider], { onProviderError: (e) => events.push(e) });
  await assert.rejects(router.start({ amountKes: 500, phone: '254700000000', lightningAddress: 'a@b.co', idempotencyKey: 'k1', customer: 'aos_1' }, () => {}),
    (e: unknown) => e instanceof RampError && e.code === 'no_provider_available');
  assert.deepEqual(events, [
    { provider: 'a', stage: 'start', code: 'provider_error', detail: 'liquidity_closed' },
    { provider: 'b', stage: 'start', code: 'provider_error', detail: '' },
  ]);
});

test('a provider that refuses as paused is left out of quotes for five minutes; an amount refusal is not', async () => {
  let clock = 0;
  const paused = fakeProvider('paused', 300, { start: () => { throw new RampError(400, 'provider_error', true, 'liquidity_paused'); } });
  const picky = fakeProvider('picky', 200, { start: () => { throw new RampError(400, 'provider_error', true, 'AMOUNT_BELOW_MINIMUM'); } });
  const ok = fakeProvider('ok', 100);
  const router = new BuyRouter([paused.provider, picky.provider, ok.provider], { now: () => clock });
  const request = { amountKes: 500, phone: '254700000000', lightningAddress: 'a@b.co', idempotencyKey: 'k1', customer: 'aos_1' };
  assert.equal((await router.start(request, () => {})).provider, 'ok');
  assert.deepEqual((await router.quotes(500)).map((q) => q.provider), ['picky', 'ok']);
  clock = 300_001;
  assert.deepEqual((await router.quotes(500)).map((q) => q.provider), ['paused', 'picky', 'ok']);

  const alone = new BuyRouter([fakeProvider('only', 300, { start: () => { throw new RampError(502, 'provider_error', true, 'http_401'); } }).provider]);
  await assert.rejects(alone.start(request, () => {}), (e: unknown) => e instanceof RampError && e.code === 'no_provider_available');
  await assert.rejects(alone.quotes(500), (e: unknown) => e instanceof RampError && e.code === 'no_provider_available');
});
