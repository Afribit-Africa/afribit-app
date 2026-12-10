/**
 * Runs the real provider adapters against each provider's sandbox: quote, start, an idempotent repeat,
 * then lookups until each scenario reaches its expected state. No money moves and no prompt is sent.
 *
 *   SANDBOX_LIGHTNING_ADDRESS=name@wallet.com \
 *   VUKIA_TEST_KEY_FILE=… BITIKA_TEST_KEY_FILE=… node scripts/sandbox-check.ts
 *
 * Live keys are refused. Prints a JSON report without keys or full phone numbers.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BitikaProvider } from '../src/providers/bitika.ts';
import { VukiaProvider } from '../src/providers/vukia.ts';
import { checkLightningAddress, type BuyProvider, type OrderStatus } from '../src/types.ts';

const address = checkLightningAddress(process.env.SANDBOX_LIGHTNING_ADDRESS ?? '');
const key = (name: string, prefix: string) => {
  const file = process.env[name];
  if (!file) return null;
  const value = readFileSync(file, 'utf8').trim().split('\n').map((l) => l.replace(/^[A-Z_]+=/, '').trim()).find((l) => l.startsWith(prefix.slice(0, 3)));
  if (!value?.startsWith(prefix)) throw new Error(name + ' must hold a ' + prefix + ' key; live keys are refused');
  return value;
};

const suites: Array<{ provider: BuyProvider; scenarios: Array<{ phone: string; expect: OrderStatus }> }> = [];
const vukiaKey = key('VUKIA_TEST_KEY_FILE', 'vk_test_');
if (vukiaKey) suites.push({
  provider: new VukiaProvider({ baseUrl: 'https://sandbox.vukia.app/v1', apiKey: vukiaKey, webhookSecret: '' }),
  scenarios: [{ phone: '254700000000', expect: 'completed' }, { phone: '254700000001', expect: 'failed' }, { phone: '254700000002', expect: 'review' }],
});
const bitikaKey = key('BITIKA_TEST_KEY_FILE', 'bk_test_');
if (bitikaKey) suites.push({
  provider: new BitikaProvider({ baseUrl: 'https://bitikaserver.up.railway.app', apiKey: bitikaKey, webhookSecret: '' }),
  scenarios: [{ phone: '254700123456', expect: 'completed' }, { phone: '254700000001', expect: 'failed' }, { phone: '254700000002', expect: 'review' }],
});
if (suites.length === 0) throw new Error('Give VUKIA_TEST_KEY_FILE and/or BITIKA_TEST_KEY_FILE');

const report: Record<string, unknown>[] = [];
let failed = false;
for (const { provider, scenarios } of suites) {
  let quote: unknown;
  try { const q = await provider.quote(200); quote = { sats: q.sats, feeKes: q.feeKes }; } catch (error) { quote = { error: (error as Error).message }; failed = true; }
  report.push({ provider: provider.id, quote });
  for (const scenario of scenarios) {
    const request = { amountKes: 200, phone: scenario.phone, lightningAddress: address, idempotencyKey: 'afribit-' + randomUUID(), customer: 'aos_sandbox_check' };
    const row: Record<string, unknown> = { provider: provider.id, phone: scenario.phone.slice(0, 6) + '…' + scenario.phone.slice(-2), expect: scenario.expect };
    try {
      const first = await provider.start(request);
      const again = await provider.start(request);
      row.idempotent = again.ref === first.ref;
      let order = first;
      const deadline = Date.now() + 60_000;
      while (order.status !== scenario.expect && !['completed', 'failed'].includes(order.status) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        order = await provider.fetch(first.ref);
      }
      Object.assign(row, { started: first.status, final: order.status, sats: order.sats, amountKes: order.amountKes ?? null, reason: order.reason });
      if (order.status !== scenario.expect || !row.idempotent) failed = true;
    } catch (error) {
      row.error = (error as Error).message;
      failed = true;
    }
    report.push(row);
  }
}
process.stdout.write(JSON.stringify({ checkedAt: new Date().toISOString(), moneyMoved: false, ok: !failed, report }, null, 2) + '\n');
process.exitCode = failed ? 1 : 0;
