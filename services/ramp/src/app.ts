import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { performance } from 'node:perf_hooks';
import { authenticate, keyed, object, type AuthConfig } from './auth.ts';
import type { BuyRouter } from './router.ts';
import type { OrderRow, RampStore } from './store.ts';
import { RampError, TERMINAL, UNCERTAIN, checkLightningAddress, normalizePhone, type OrderStatus, type ProviderOrder } from './types.ts';

export interface RampDependencies {
  config: AuthConfig;
  store: RampStore;
  router: BuyRouter;
  now?: () => number;
  log?: (record: Record<string, string | number | boolean>) => void;
}

/** What the Wallet sees. Never includes the phone number or which keys were used. */
export function view(order: OrderRow) {
  return {
    id: order.id,
    status: order.status,
    provider: order.provider,
    amountKes: order.amount_kes,
    feeKes: order.fee_kes,
    sats: order.sats,
    reason: order.reason,
    mpesaReceipt: order.mpesa_receipt,
    paymentExpiresAt: order.payment_expires_at,
    createdAt: new Date(order.created * 1000).toISOString(),
    updatedAt: new Date(order.updated * 1000).toISOString(),
  };
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  if (response.headersSent || response.destroyed) return;
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  response.end(JSON.stringify(body));
}
async function readBody(request: IncomingMessage, limit: number, exactType: boolean): Promise<Buffer> {
  const type = request.headers['content-type'] ?? '';
  if (exactType ? type !== 'application/json' : !/^application\/json(\s*;|$)/i.test(type)) throw new RampError(415, 'json_required');
  if (request.headers['content-encoding']) throw new RampError(415, 'encoding_not_supported');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new RampError(413, 'request_too_large');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
function fields(body: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): void {
  const keys = Object.keys(body);
  if (required.some((k) => !(k in body)) || keys.some((k) => !required.includes(k) && !optional.includes(k))) throw new RampError(400, 'invalid_request');
}
function amount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 150_000) throw new RampError(400, 'invalid_amount');
  return value;
}

/** Seconds in which an uncertain start may be retried with the same key. After that the order goes to support review. */
const RESUME_WINDOW = 180;

/**
 * A provider answer that names a different amount or Lightning address than the stored order is never shown as
 * progress, and above all never as "completed". It goes to support review instead.
 */
export function vetted(order: OrderRow, answer: ProviderOrder): ProviderOrder | (Partial<ProviderOrder> & { status: OrderStatus; reason: string }) {
  const amountDiffers = answer.amountKes != null && answer.amountKes !== order.amount_kes;
  const addressDiffers = answer.lightningAddress != null && answer.lightningAddress.toLowerCase() !== order.lightning_address;
  return amountDiffers || addressDiffers ? { status: 'review', reason: 'provider_mismatch' } : answer;
}

export function createRamp(deps: RampDependencies) {
  const clock = () => deps.now?.() ?? Math.floor(Date.now() / 1000);
  const log = (record: Record<string, string | number | boolean>) => deps.log?.(record);
  const customer = (identity: string) => 'aos_' + keyed(deps.config, 'customer', identity).slice(0, 40);
  const accept = (order: OrderRow, answer: ProviderOrder) => deps.store.accepted(order.id, answer.ref, vetted(order, answer), clock());

  /** Moves one order forward from its provider. Safe to call at any time and more than once. */
  async function refresh(order: OrderRow): Promise<OrderRow> {
    try {
      return await advance(order);
    } catch (error) {
      log({ event: 'ramp_refresh_failed', order: order.id, provider: order.provider ?? 'none', code: error instanceof RampError ? error.code : 'unexpected' });
      return order;
    }
  }

  /** Like refresh, but a provider error is thrown, so a webhook can ask to be delivered again. */
  async function advance(order: OrderRow): Promise<OrderRow> {
    if (TERMINAL.has(order.status)) return order;
    const now = clock();
    if (!order.provider) {
      // The process stopped before any provider was called, so nothing was sent to the phone.
      return now - order.created > 60 ? deps.store.update(order.id, { status: 'failed', reason: 'not_started' }, now) : order;
    }
    const provider = deps.router.get(order.provider);
    if (!provider) return order;
    if (!order.provider_ref) {
      if (order.status === 'review' || !order.phone) return order;
      // Never send a prompt minutes after the person stopped waiting for one.
      if (now - order.created > RESUME_WINDOW) return deps.store.update(order.id, { status: 'review', reason: 'provider_unconfirmed' }, now);
    }
    if (!order.provider_ref) {
      // Same key as the first attempt: the provider returns the order it already made instead of charging again.
      const started = await provider.start({ amountKes: order.amount_kes, phone: order.phone!, lightningAddress: order.lightning_address, idempotencyKey: idempotencyKey(order.id), customer: customer(order.identity) });
      return accept(order, started);
    }
    return deps.store.update(order.id, vetted(order, await provider.fetch(order.provider_ref)), clock());
  }

  async function createOrder(identity: string, body: Record<string, unknown>, now: number) {
    fields(body, ['amountKes', 'phone', 'lightningAddress', 'clientOrderId'], ['provider']);
    const amountKes = amount(body.amountKes);
    const phone = normalizePhone(String(body.phone));
    const lightningAddress = checkLightningAddress(String(body.lightningAddress));
    if (typeof body.clientOrderId !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(body.clientOrderId)) throw new RampError(400, 'invalid_request');
    if (body.provider !== undefined && (typeof body.provider !== 'string' || !deps.router.get(body.provider))) throw new RampError(400, 'unknown_provider');
    const phoneHash = keyed(deps.config, 'phone', phone);

    const existing = deps.store.create({ id: randomUUID(), identity, client_order_id: body.clientOrderId, amount_kes: amountKes, phone, phone_hash: phoneHash, lightning_address: lightningAddress, status: 'awaiting_payment', created: now });
    if (!existing.created) {
      const same = existing.order.amount_kes === amountKes && existing.order.phone_hash === phoneHash && existing.order.lightning_address === lightningAddress;
      if (!same) throw new RampError(409, 'client_order_id_reused');
      return { status: 200, order: await refresh(existing.order) };
    }
    const order = existing.order;
    try {
      // Every STK prompt costs the person a decision on their phone, so prompts are limited per person and per number.
      deps.store.charge([
        { key: 'orders:' + identity, max: 5, windowSeconds: 600 },
        { key: 'phone:' + phoneHash, max: 3, windowSeconds: 600 },
        { key: 'orders:all', max: 120, windowSeconds: 60 },
      ], now);
    } catch (error) {
      deps.store.update(order.id, { status: 'failed', reason: 'rate_limited' }, now);
      throw error;
    }
    try {
      const result = await deps.router.start(
        { amountKes, phone, lightningAddress, idempotencyKey: idempotencyKey(order.id), customer: customer(identity), provider: body.provider as string | undefined },
        (providerId) => deps.store.assignProvider(order.id, providerId, clock()),
      );
      return { status: 201, order: accept(deps.store.byId(order.id)!, result.order) };
    } catch (error) {
      const latest = deps.store.byId(order.id)!;
      const uncertain = error instanceof RampError && UNCERTAIN.has(error.code);
      // The provider may have sent the prompt. Keep the order open; the reconciler asks again with the same key.
      if (uncertain && latest.provider) return { status: 202, order: latest };
      const code = error instanceof RampError ? error.code : 'provider_error';
      deps.store.update(order.id, { status: 'failed', reason: code }, clock());
      throw error instanceof RampError ? error : new RampError(502, 'provider_error');
    }
  }

  let credits = 30; let refillAt = performance.now(); let active = 0;
  const server = createServer({ maxHeaderSize: 16384 }, async (req, res) => {
    const requestId = randomUUID();
    const now = clock();
    const url = req.url ?? '';
    let status = 500;
    let admitted = false;
    try {
      if (req.method === 'GET' && url === '/health') { status = 200; reply(res, status, { status: 'ok', providers: deps.router.ids() }); return; }

      const webhook = /^\/webhooks\/([a-z0-9-]{2,32})$/.exec(url);
      if (req.method === 'POST' && webhook) {
        const provider = deps.router.get(webhook[1]!);
        if (!provider) throw new RampError(404, 'not_found');
        const raw = await readBody(req, 65_536, false);
        const event = provider.verifyWebhook(req.headers, raw, now);
        if (!event) throw new RampError(401, 'invalid_signature');
        // The event is only a cue. The order's state always comes from an authenticated lookup at the provider.
        const order = event.ref ? deps.store.byRef(provider.id, event.ref) : undefined;
        let moved = order;
        if (order && !TERMINAL.has(order.status)) {
          try { moved = await advance(order); } catch { throw new RampError(503, 'lookup_unavailable'); }
        }
        const first = deps.store.firstDelivery(provider.id, event.eventId, now);
        log({ event: 'ramp_webhook', requestId, provider: provider.id, known: Boolean(order), first, status: moved?.status ?? 'none' });
        status = 200;
        reply(res, status, { received: true });
        return;
      }

      if (req.method !== 'POST' || !['/v1/buy/quote', '/v1/buy/orders', '/v1/buy/orders/status'].includes(url)) throw new RampError(404, 'not_found');
      const tick = performance.now(); credits = Math.min(30, credits + (tick - refillAt) / 100); refillAt = tick;
      if (credits < 1 || active >= 16) { req.resume(); throw new RampError(429, 'service_busy'); }
      credits--; active++; admitted = true;
      const raw = await readBody(req, 4096, true);
      const principal = authenticate(deps.config, req.headers.authorization, req.method, url, raw, now);
      let body: Record<string, unknown>;
      try { body = object(JSON.parse(raw.toString('utf8'))); } catch { throw new RampError(400, 'invalid_request'); }
      deps.store.claim(principal.replayKey, principal.replayExpires, [{ key: 'requests:' + principal.identityHash, max: 60, windowSeconds: 60 }], now);

      if (url === '/v1/buy/quote') {
        fields(body, ['amountKes'], ['provider']);
        const amountKes = amount(body.amountKes);
        try {
          const quotes = await deps.router.quotes(amountKes, typeof body.provider === 'string' ? body.provider : undefined);
          status = 200;
          reply(res, status, { quotes, limits: deps.router.limits() });
        } catch (error) {
          if (error instanceof RampError && error.code === 'amount_out_of_range') { status = 422; reply(res, status, { error: error.code, limits: deps.router.limits(), requestId }); return; }
          throw error;
        }
      } else if (url === '/v1/buy/orders') {
        const result = await createOrder(principal.identityHash, body, now);
        status = result.status;
        reply(res, status, view(result.order));
        log({ event: 'ramp_order', requestId, order: result.order.id, provider: result.order.provider ?? 'none', status: result.order.status, amountKes: result.order.amount_kes });
      } else {
        fields(body, ['id']);
        if (typeof body.id !== 'string' || !/^[a-f0-9-]{36}$/.test(body.id)) throw new RampError(400, 'invalid_request');
        let order = deps.store.owned(principal.identityHash, body.id);
        if (!order) throw new RampError(404, 'order_not_found');
        // Webhooks are the main path; asking the provider at most every 5 s covers a missed one.
        if (!TERMINAL.has(order.status) && now - order.updated >= 5) order = await refresh(order);
        status = 200;
        reply(res, status, view(order));
      }
    } catch (error) {
      const safe = error instanceof RampError ? error : new RampError(503, 'ramp_unavailable');
      status = safe.status;
      reply(res, status, { error: safe.code, requestId });
      log({ event: 'ramp_rejected', requestId, status, code: safe.code });
    } finally { if (admitted) active--; }
  });
  server.requestTimeout = 60_000;
  server.headersTimeout = 10_000;
  server.maxRequestsPerSocket = 100;
  server.maxHeadersCount = 32;

  /** Walks open orders whose webhooks have not arrived. Run every 30 s by the server. */
  async function reconcile(): Promise<number> {
    const due = deps.store.stale(clock() - 30);
    for (const order of due) await refresh(order);
    return due.length;
  }
  return { server, reconcile };
}

export const idempotencyKey = (orderId: string) => 'afribit-' + orderId;
