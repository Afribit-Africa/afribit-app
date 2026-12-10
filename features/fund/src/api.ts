import type { CapabilityOutcome, FeatureContext } from '@afribit/feature-sdk';

const BASE = 'https://fund.afribit.africa/api/app';
type Context = Pick<FeatureContext, 'request' | 'secureStorage'>;
export type Vote = 'approve' | 'reject' | 'abstain';
export type Grant = {
  id: string; purpose: string; amount_sats: number; status: string; mine: boolean;
  can_vote: boolean; my_vote: Vote | null; remaining_sats: number;
};
export type Repayment = { id: string; grant_id: string; status: string; amount_sats: number };
export type Home = { clan: { id: string; name: string } | null; grants: Grant[]; repayments: Repayment[] };
type Invoice = { status: string; bolt11: string | null };
type Session = { token: string };

export class FundError extends Error {
  constructor(readonly code: string) { super(code); }
}

export function createFundApi(ctx: Context, transport: typeof fetch = fetch) {
  async function send<T>(path: string, method: string, body?: string, authorization?: string, key?: string): Promise<T> {
    const token = authorization ? null : await ctx.secureStorage.getItem('app-session');
    const auth = authorization ?? (token ? 'Bearer ' + token : null);
    if (!auth) throw new FundError('signed_out');
    let response: Response;
    try {
      response = await transport(BASE + path, {
        method, body, credentials: 'omit', redirect: 'error',
        headers: {
          Authorization: auth,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(key ? { 'Idempotency-Key': key } : {}),
        },
      });
    } catch {
      throw new FundError('offline');
    }
    if (response.status === 204) return undefined as T;
    const json = await response.json().catch(() => null);
    if (!response.ok) throw new FundError(typeof json?.detail === 'string' ? json.detail : 'service_error');
    if (json === null) throw new FundError('service_error');
    return json as T;
  }

  async function signed<T>(path: string, payload: object): Promise<T> {
    const body = JSON.stringify(payload);
    const result = await ctx.request({ kind: 'identity.authorizeRequest', url: BASE + path, method: 'POST', body });
    if (result.status !== 'completed' || result.data?.kind !== 'identity.authorization') throw new FundError('identity_unavailable');
    return send<T>(path, 'POST', body, result.data.authorization);
  }

  async function storeSession({ token }: Session) {
    if (typeof token !== 'string' || !token) throw new FundError('service_error');
    await ctx.secureStorage.setItem('app-session', token);
  }

  const clanPath = (clan: string) => '/clans/' + encodeURIComponent(clan);
  return {
    async signIn(details: { nickname?: string; code?: string } = {}) {
      await storeSession(await signed<Session>('/session', details));
    },
    async importPasskey() {
      const challenge = await signed<{ challenge_id: string; options: { challenge: string } }>('/passkey/options', {});
      const outcome = await ctx.request({ kind: 'fund.passkey', challenge: challenge.options.challenge });
      if (outcome.status === 'cancelled') return false;
      if (outcome.status !== 'completed' || outcome.data?.kind !== 'fund.assertion') throw new FundError('passkey_unavailable');
      await storeSession(await signed<Session>('/passkey/link', {
        challenge_id: challenge.challenge_id, credential: outcome.data.assertion,
      }));
      return true;
    },
    async signOut() {
      await send<void>('/session', 'DELETE');
      await ctx.secureStorage.removeItem('app-session');
    },
    home: () => send<Home>('/home', 'GET'),
    grant: (clan: string, amount: number, purpose: string, key: string) =>
      send<{ grant_id: string }>(clanPath(clan) + '/grants', 'POST', JSON.stringify({ amount_sats: amount, purpose }), undefined, key),
    vote: (clan: string, grant: string, choice: Vote) =>
      send<{ status: string }>(clanPath(clan) + '/grants/' + encodeURIComponent(grant) + '/vote', 'POST', JSON.stringify({ choice })),
    repay: (clan: string, grant: string, amount: number, key: string) =>
      send<{ request_id: string }>(clanPath(clan) + '/deposits', 'POST', JSON.stringify({ grant_id: grant, amount_sats: amount }), undefined, key),
    invoice: (clan: string, id: string) => send<Invoice>(clanPath(clan) + '/deposits/' + encodeURIComponent(id), 'GET'),
  };
}

/** A typed or pasted Fund code, as the API expects it: ten hex digits; spaces and dashes are ignored. */
export function linkCode(typed: string): string | null {
  const code = typed.replace(/[\s-]/g, '').toLowerCase();
  return /^[a-f0-9]{10}$/.test(code) ? code : null;
}

export function fundView(online: boolean, busy: boolean, home: Home | null, error: string | null) {
  if (!online || error === 'offline') return 'offline';
  if (busy && !home) return 'loading';
  if (error) return 'error';
  return home?.clan ? 'ready' : 'empty';
}

export function repaymentStatus(status: string) {
  if (status === 'settled') return 'paid';
  if (status === 'expired') return 'expired';
  if (['failed', 'invalid', 'review_required'].includes(status)) return 'failed';
  return 'waiting';
}

function walletMessage(outcome: CapabilityOutcome) {
  if (outcome.status === 'cancelled') return 'cancelled';
  if (outcome.status === 'pending' || outcome.status === 'opened' || outcome.status === 'completed') return 'waiting';
  return 'failed';
}

export async function openRepayment(ctx: Pick<FeatureContext, 'request'>, invoice: Invoice) {
  const state = repaymentStatus(invoice.status);
  if (state !== 'waiting' || invoice.status !== 'pending' || !invoice.bolt11) return state;
  return walletMessage(await ctx.request({
    kind: 'wallet.preparePayment', purpose: 'manual', paymentRequest: invoice.bolt11,
  }));
}
