import type { FeatureContext, ScopedStorage } from '@afribit/feature-sdk';

export const TASKS_API = 'https://tasks-api.insats.org/v1/app';

export type Field = {
  name: string;
  label: string;
  label_sw?: string;
  required?: boolean;
  max_length?: number;
  type?: string;
  options?: { value: string; label: string; label_sw?: string }[];
};

export type Task = {
  id: string;
  title: string;
  title_sw?: string;
  prompt: string;
  prompt_sw?: string;
  help_text?: string;
  source_text?: string;
  fields: Field[];
  evidence_modes: string[];
  review: 'pending_review' | 'accepted' | 'rejected' | 'paid' | null;
};

export type Earnings = { earned_sats: number; paid_sats: number; paid_kes: number };
export type Draft = { taskId: string; responses: Record<string, string>; photoId?: string };

export class TaskError extends Error {
  constructor(readonly code: string) { super(code); }
}

type Context = Pick<FeatureContext, 'request' | 'secureStorage'>;

export function createTasksApi(ctx: Context, transport: typeof fetch = fetch) {
  async function send<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', body?: string, authorization?: string): Promise<T> {
    const auth = authorization ?? await ctx.secureStorage.getItem('app-session').then((token) => token ? 'Bearer ' + token : '');
    if (!auth) throw new TaskError('signed_out');
    let response: Response;
    try {
      response = await transport(TASKS_API + path, {
        method, body, credentials: 'omit', redirect: 'error',
        headers: { Authorization: auth, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      });
    } catch {
      throw new TaskError('offline');
    }
    if (response.status === 204) return undefined as T;
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      if (typeof payload?.detail === 'string') throw new TaskError(payload.detail);
      throw new TaskError('service_error');
    }
    if (payload === null) throw new TaskError('service_error');
    return payload as T;
  }

  return {
    async signIn(code?: string): Promise<void> {
      const body = JSON.stringify(code ? { code } : {});
      const outcome = await ctx.request({ kind: 'identity.authorizeRequest', url: TASKS_API + '/session', method: 'POST', body });
      if (outcome.status !== 'completed' || outcome.data?.kind !== 'identity.authorization') throw new TaskError('identity_unavailable');
      const { token } = await send<{ token: string }>('/session', 'POST', body, outcome.data.authorization);
      if (typeof token !== 'string' || !token) throw new TaskError('service_error');
      await ctx.secureStorage.setItem('app-session', token);
    },
    async signOut(): Promise<void> {
      await send<void>('/session', 'DELETE');
      await ctx.secureStorage.removeItem('app-session');
    },
    tasks: () => send<{ tasks: Task[]; earnings: Earnings }>('/tasks', 'GET'),
    task: (id: string) => send<Task>('/tasks/' + encodeURIComponent(id), 'GET'),
    submit: (draft: Draft, photo?: string) => send<{ status: NonNullable<Task['review']> }>(
      '/tasks/' + encodeURIComponent(draft.taskId) + '/submission', 'POST',
      JSON.stringify({ responses: draft.responses, photo }),
    ),
    payout: (address: string) => send<{ masked: string }>('/payout', 'PUT', JSON.stringify({ address })),
  };
}

export async function syncWalletDestination(
  ctx: Pick<FeatureContext, 'request' | 'storage'>,
  api: Pick<ReturnType<typeof createTasksApi>, 'payout'>,
  approve = false,
): Promise<'unavailable' | 'needs-consent' | 'saved'> {
  const result = await ctx.request({ kind: 'wallet.contactAddress' });
  if (result.status === 'unavailable' && result.reason === 'no-address') return 'unavailable';
  if (result.status !== 'address') throw new TaskError('service_error');
  if (!approve && await ctx.storage.getItem('payout-consent') !== 'yes') return 'needs-consent';
  // Sent once per address: a refresh with the same Wallet address does not call the service.
  if (approve || await ctx.storage.getItem('payout-address') !== result.address) {
    await api.payout(result.address);
    await ctx.storage.setItem('payout-address', result.address);
  }
  await ctx.storage.setItem('payout-consent', 'yes');
  return 'saved';
}

export async function readDrafts(storage: ScopedStorage): Promise<Draft[]> {
  const raw = await storage.getItem('pending-evidence');
  return raw ? JSON.parse(raw) as Draft[] : [];
}

export async function uploadDraft(
  ctx: Pick<FeatureContext, 'request' | 'storage'>,
  api: Pick<ReturnType<typeof createTasksApi>, 'submit'>,
  draft: Draft,
): Promise<void> {
  let photo: string | undefined;
  if (draft.photoId) {
    const result = await ctx.request({ kind: 'media.taskPhoto', action: 'read', id: draft.photoId });
    if (result.status !== 'completed' || result.data?.kind !== 'media.photoData') throw new TaskError('photo_missing');
    photo = result.data.base64;
  }
  await api.submit(draft, photo);
  const pending = await readDrafts(ctx.storage);
  await ctx.storage.setItem('pending-evidence', JSON.stringify(pending.filter((item) => item.taskId !== draft.taskId)));
  if (draft.photoId) await ctx.request({ kind: 'media.taskPhoto', action: 'remove', id: draft.photoId });
}

export function taskView(online: boolean, busy: boolean, count: number | null, error: string | null) {
  if (!online || error === 'offline') return 'offline';
  if (busy && count === null) return 'loading';
  if (error) return 'error';
  return count ? 'ready' : 'empty';
}
