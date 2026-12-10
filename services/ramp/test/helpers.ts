import { createHmac } from 'node:crypto';
import type { BuyProvider, Fetch, ProviderOrder, StartRequest } from '../src/types.ts';

export interface Call { url: string; method: string; headers: Record<string, string>; body: unknown }

/** A fetch that records every call and answers from a list of handlers, in order. */
export function fakeFetch(...answers: Array<(call: Call) => { status?: number; body: unknown } | Error>) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v])),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)];
    if (!answer) throw new Error('no answer for ' + call.url);
    const result = answer(call);
    if (result instanceof Error) throw result;
    return new Response(JSON.stringify(result.body), { status: result.status ?? 200, headers: { 'Content-Type': 'application/json' } });
  }) as Fetch;
  return { fetch: impl, calls };
}

export function stripeStyle(secret: string, t: number, body: string): string {
  return 't=' + t + ',v1=' + createHmac('sha256', secret).update(t + '.' + body).digest('hex');
}

export function fakeProvider(id: string, sats: number, behaviour: { quote?: () => never; start?: (r: StartRequest) => ProviderOrder | never; fetch?: (ref: string) => ProviderOrder; minKes?: number; maxKes?: number } = {}) {
  const started: StartRequest[] = [];
  const provider: BuyProvider = {
    id,
    limits: { minKes: behaviour.minKes ?? 10, maxKes: behaviour.maxKes ?? 5000 },
    async quote(amountKes) { behaviour.quote?.(); return { provider: id, amountKes, feeKes: 1, sats, kesPerBtc: 1e7, expiresAt: null }; },
    async start(request) {
      started.push(request);
      return behaviour.start?.(request) ?? { ref: id + '-ref-' + started.length, status: 'awaiting_payment', sats, feeKes: 1, reason: null, mpesaReceipt: null, paymentExpiresAt: null };
    },
    async fetch(ref) { return behaviour.fetch?.(ref) ?? { ref, status: 'sending', sats, feeKes: 1, reason: null, mpesaReceipt: null, paymentExpiresAt: null }; },
    verifyWebhook() { return null; },
  };
  return { provider, started };
}
