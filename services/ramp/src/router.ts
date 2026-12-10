import { RampError, UNCERTAIN, type BuyProvider, type ProviderOrder, type Quote, type StartRequest } from './types.ts';

/** Refusals that apply to every order, not just this one: no float, a paused service, no rate, or our key refused. */
const PAUSED = /^(liquidity_[a-z_]+|service_paused|rate_unavailable|http_401|http_403)$/;

export interface RouterOptions {
  quoteTimeoutMs?: number; failuresToOpen?: number; openForMs?: number; now?: () => number;
  /** How long a provider that refused an order as paused (or rejected our key) is left out of quotes. */
  pauseForMs?: number;
  /** Told when a provider fails a quote or refuses an order, so operators can see why without a debugger. */
  onProviderError?: (event: { provider: string; stage: 'quote' | 'start'; code: string; detail: string }) => void;
}

/**
 * Chooses a provider per order. The person never picks a provider unless they ask to;
 * the router compares live quotes and sends the order to whoever gives the most sats.
 */
export class BuyRouter {
  private readonly providers: ReadonlyMap<string, BuyProvider>;
  private readonly health = new Map<string, { failures: number; openUntil: number }>();
  private readonly options: Required<Omit<RouterOptions, 'now' | 'onProviderError'>> & Pick<RouterOptions, 'onProviderError'> & { now: () => number };

  constructor(providers: readonly BuyProvider[], options: RouterOptions = {}) {
    this.providers = new Map(providers.map((p) => [p.id, p]));
    this.options = { quoteTimeoutMs: 8000, failuresToOpen: 3, openForMs: 60_000, pauseForMs: 300_000, now: Date.now, ...options };
  }

  get(id: string): BuyProvider | undefined { return this.providers.get(id); }
  ids(): string[] { return [...this.providers.keys()]; }

  /** The combined range across healthy providers, for the amount field's hint. */
  limits(): { minKes: number; maxKes: number } | null {
    const open = this.available();
    if (open.length === 0) return null;
    return { minKes: Math.min(...open.map((p) => p.limits.minKes)), maxKes: Math.max(...open.map((p) => p.limits.maxKes)) };
  }

  /** Every usable quote, best first. Throws only when nobody can serve the amount. */
  async quotes(amountKes: number, only?: string): Promise<Quote[]> {
    const open = this.available();
    // Every provider is paused or failing: say so, rather than blaming the amount.
    if (open.length === 0 && (!only || this.providers.has(only))) throw new RampError(503, 'no_provider_available');
    const candidates = open.filter((p) => (!only || p.id === only) && amountKes >= p.limits.minKes && amountKes <= p.limits.maxKes);
    if (candidates.length === 0) throw new RampError(only && !this.providers.has(only) ? 400 : 422, only && !this.providers.has(only) ? 'unknown_provider' : 'amount_out_of_range');
    const settled = await Promise.allSettled(candidates.map((p) => this.withTimeout(p.quote(amountKes))));
    const quotes: Quote[] = [];
    settled.forEach((result, index) => {
      const provider = candidates[index]!;
      if (result.status === 'fulfilled' && result.value.sats > 0) { this.succeeded(provider.id); quotes.push(result.value); }
      else {
        this.failed(provider.id);
        this.report(provider.id, 'quote', result.status === 'rejected' ? result.reason : new RampError(502, 'provider_bad_response'));
      }
    });
    if (quotes.length === 0) throw new RampError(503, 'no_provider_available');
    return quotes.sort((a, b) => b.sats - a.sats);
  }

  /**
   * Starts the order with the best provider. Moves on only when the error proves no prompt was sent;
   * anything uncertain is returned to the caller, which retries the same provider with the same key.
   */
  async start(request: StartRequest & { provider?: string }, onAttempt: (providerId: string) => void): Promise<{ provider: string; order: ProviderOrder }> {
    const ranked = await this.quotes(request.amountKes, request.provider);
    let last: unknown;
    for (const quote of ranked) {
      const provider = this.providers.get(quote.provider)!;
      onAttempt(provider.id);
      try {
        const order = await provider.start(request);
        this.succeeded(provider.id);
        return { provider: provider.id, order };
      } catch (error) {
        last = error;
        this.report(provider.id, 'start', error);
        // An uncertain answer still counts against the provider's health, so an outage opens the breaker.
        if (error instanceof RampError && (error.retryable || (UNCERTAIN.has(error.code) && error.code !== 'order_in_progress'))) this.failed(provider.id);
        // A provider that says it is paused or rejects our key would keep winning quotes it cannot fill; stop offering it for a while.
        if (error instanceof RampError && error.retryable && error.detail !== null && PAUSED.test(error.detail)) this.pause(provider.id);
        if (!(error instanceof RampError) || !error.retryable) throw error;
      }
    }
    throw last instanceof RampError ? new RampError(503, 'no_provider_available') : last;
  }

  private available(): BuyProvider[] {
    const now = this.options.now();
    return [...this.providers.values()].filter((p) => (this.health.get(p.id)?.openUntil ?? 0) <= now);
  }
  private report(provider: string, stage: 'quote' | 'start', error: unknown): void {
    const e = error instanceof RampError ? error : null;
    try { this.options.onProviderError?.({ provider, stage, code: e?.code ?? 'unexpected', detail: e?.detail ?? '' }); } catch { /* logging never breaks an order */ }
  }
  private pause(id: string): void { this.health.set(id, { failures: 0, openUntil: this.options.now() + this.options.pauseForMs }); }
  private succeeded(id: string): void { this.health.delete(id); }
  private failed(id: string): void {
    const entry = this.health.get(id) ?? { failures: 0, openUntil: 0 };
    entry.failures += 1;
    if (entry.failures >= this.options.failuresToOpen) { entry.openUntil = this.options.now() + this.options.openForMs; entry.failures = 0; }
    this.health.set(id, entry);
  }
  private withTimeout<T>(promise: Promise<T>): Promise<T> {
    return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new RampError(504, 'quote_timeout', true)), this.options.quoteTimeoutMs).unref())]);
  }
}
