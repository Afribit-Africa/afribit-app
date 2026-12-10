import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { SwiftWalletPayouts } from '../src/payouts/swiftwallet.ts';
import { TaifaPayPayouts } from '../src/payouts/taifapay.ts';
import { checkDestination } from '../src/payouts/types.ts';
import { RampError } from '../src/types.ts';
import { fakeFetch } from './helpers.ts';

const reference = 'pay-0123456789abcdef';

test('destinations are checked before any money moves', () => {
  assert.deepEqual(checkDestination({ kind: 'phone', phone: '0712345678' }), { kind: 'phone', phone: '254712345678' });
  assert.deepEqual(checkDestination({ kind: 'paybill', paybill: '247247', account: ' 0712345678 ' }), { kind: 'paybill', paybill: '247247', account: '0712345678' });
  for (const bad of [{ kind: 'till', till: '12' }, { kind: 'paybill', paybill: '247247', account: 'x'.repeat(21) }, { kind: 'paybill', paybill: 'abc', account: '1' }] as const) {
    assert.throws(() => checkDestination(bad as never), RampError);
  }
});

test('TaifaPay: each destination uses its own endpoint and field names', async () => {
  const f = fakeFetch((call) => ({ body: { data: { id: 'tp_' + call.url.split('/').at(-2), status: 'pending' } } }));
  const taifa = new TaifaPayPayouts({ baseUrl: 'https://sandbox.merchants.taifapay.africa', accessToken: 't', webhookSecret: 's', contactPhone: '254700000000', fetch: f.fetch });
  await taifa.send({ amountKes: 100, destination: { kind: 'till', till: '123456' }, reference, description: 'Afribit' });
  await taifa.send({ amountKes: 100, destination: { kind: 'paybill', paybill: '247247', account: 'ACC1' }, reference, description: 'Afribit' });
  await taifa.send({ amountKes: 100, destination: { kind: 'phone', phone: '0712345678' }, reference, description: 'Afribit' });
  const result = await taifa.send({ amountKes: 100, destination: { kind: 'pochi', phone: '0712345678' }, reference, description: 'Afribit' });
  assert.deepEqual(f.calls.map((c) => c.url.replace('https://sandbox.merchants.taifapay.africa/v1/transactions/m-pesa/', '')), ['till/initiate', 'paybill/initiate', 'b2c/initiate', 'pochi/initiate']);
  assert.equal((f.calls[0]!.body as Record<string, unknown>).tillNumber, '123456');
  assert.equal((f.calls[1]!.body as Record<string, unknown>).accountNumber, 'ACC1');
  assert.equal((f.calls[2]!.body as Record<string, unknown>).phoneNumber, '254712345678');
  assert.equal((f.calls[3]!.body as Record<string, unknown>).pochiNumber, '254712345678');
  assert.deepEqual([result.ref, result.status], ['tp_pochi', 'pending']);
});

test('TaifaPay: webhook is an HMAC-SHA512 of the raw body', () => {
  const taifa = new TaifaPayPayouts({ baseUrl: 'https://sandbox.merchants.taifapay.africa', accessToken: 't', webhookSecret: 'tps' });
  const body = JSON.stringify({ data: { id: 'tp_1', externalId: reference, status: 'complete', mpesaReceipt: 'SAB1CD2EF3' } });
  const signature = 'sha512=' + createHmac('sha512', 'tps').update(body).digest('hex');
  const event = taifa.verifyWebhook({ 'x-webhook-signature': signature }, Buffer.from(body));
  assert.deepEqual([event?.status, event?.reference, event?.receipt], ['completed', reference, 'SAB1CD2EF3']);
  assert.equal(taifa.verifyWebhook({ 'x-webhook-signature': signature }, Buffer.from(body.replace('complete', 'failed'))), null);
});

test('SwiftWallet: tills and paybills go through B2B, phones and Pochi through their own commands', async () => {
  const f = fakeFetch(() => ({ body: { status: 'INITIATED', transaction_id: 77 } }));
  const swift = new SwiftWalletPayouts({ apiKey: 'k', webhookSecret: 's', callbackUrl: 'https://ramp.afribit.test/webhooks/payouts/swiftwallet', fetch: f.fetch });
  await swift.send({ amountKes: 200, destination: { kind: 'till', till: '123456' }, reference, description: 'Afribit' });
  await swift.send({ amountKes: 200, destination: { kind: 'paybill', paybill: '247247', account: 'ACC1' }, reference, description: 'Afribit' });
  await swift.send({ amountKes: 200, destination: { kind: 'phone', phone: '0712345678' }, reference, description: 'Afribit' });
  await swift.send({ amountKes: 200, destination: { kind: 'pochi', phone: '0712345678' }, reference, description: 'Afribit' });
  const bodies = f.calls.map((c) => c.body as Record<string, unknown>);
  assert.deepEqual([bodies[0]!.transaction_type, bodies[1]!.transaction_type, bodies[1]!.account_reference], ['buygoods', 'paybill', 'ACC1']);
  assert.deepEqual([bodies[2]!.command_id, bodies[3]!.command_id], ['BusinessPayment', 'BusinessPayToPochi']);
  await assert.rejects(swift.send({ amountKes: 80_000, destination: { kind: 'phone', phone: '0712345678' }, reference, description: 'x' }), (e: unknown) => e instanceof RampError && e.code === 'amount_out_of_range');
});

test('SwiftWallet: a "completed" callback with a non-zero M-Pesa result is a failure', () => {
  const swift = new SwiftWalletPayouts({ apiKey: 'k', webhookSecret: 'sws', callbackUrl: 'https://ramp.afribit.test/cb' });
  const sign = (body: string) => createHmac('sha256', 'sws').update(body).digest('hex');
  const ok = JSON.stringify({ transaction_id: 77, external_reference: reference, result: { ResultCode: 0, TransactionReceipt: 'SAB1CD2EF3' } });
  const bad = JSON.stringify({ transaction_id: 78, result: { ResultCode: 2001 } });
  const headers = (body: string) => ({ 'x-swiftwallet-signature': sign(body), 'x-swiftwallet-event': 'transaction.completed', 'x-swiftwallet-delivery': 'd1' });
  assert.deepEqual([swift.verifyWebhook(headers(ok), Buffer.from(ok))?.status, swift.verifyWebhook(headers(ok), Buffer.from(ok))?.receipt], ['completed', 'SAB1CD2EF3']);
  assert.equal(swift.verifyWebhook(headers(bad), Buffer.from(bad))?.status, 'failed');
  assert.equal(swift.verifyWebhook({ ...headers(ok), 'x-swiftwallet-signature': sign(bad) }, Buffer.from(ok)), null);
});
