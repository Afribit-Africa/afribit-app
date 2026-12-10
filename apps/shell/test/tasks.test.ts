import { describe, expect, it, vi } from 'vitest';
import type { FeatureContext, ScopedStorage } from '@afribit/feature-sdk';
import { createBroker, createRegistry } from '@afribit/kernel';
import { FEATURE_MANIFESTS, RELEASE_POLICY } from '../src/release-policy';
import { createTasksApi, readDrafts, syncWalletDestination, taskView, uploadDraft, type Draft } from '../../../features/tasks/src/api';

function storage(): ScopedStorage {
  const values = new Map<string, string>();
  return {
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
    async removeItem(key) { values.delete(key); },
  };
}

describe('Tasks', () => {
  it('signs the exact JSON it sends and revokes the app session on sign-out', async () => {
    const ctx = {
      secureStorage: storage(),
      request: vi.fn<FeatureContext['request']>().mockResolvedValue({ requestId: '1', status: 'completed', data: { kind: 'identity.authorization', authorization: 'Nostr test' } }),
    };
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ token: 'app-token' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const api = createTasksApi(ctx, transport);
    await api.signIn('invite');
    expect(ctx.request).toHaveBeenCalledWith({
      kind: 'identity.authorizeRequest', method: 'POST',
      url: 'https://tasks-api.insats.org/v1/app/session', body: '{"code":"invite"}',
    });
    expect(transport.mock.calls[0]?.[1]).toMatchObject({ body: '{"code":"invite"}', headers: { Authorization: 'Nostr test' } });
    expect(await ctx.secureStorage.getItem('app-session')).toBe('app-token');
    await api.signOut();
    expect(transport.mock.calls[1]?.[1]).toMatchObject({ method: 'DELETE', headers: { Authorization: 'Bearer app-token' } });
    expect(await ctx.secureStorage.getItem('app-session')).toBeNull();
  });

  it('keeps queued evidence after a failed upload and clears it after the retry is accepted', async () => {
    const draft: Draft = { taskId: 'first', responses: { answer: 'test' }, photoId: 'photo' };
    const ctx = { storage: storage(), request: vi.fn<FeatureContext['request']>() };
    ctx.request.mockResolvedValue({ requestId: '1', status: 'completed', data: { kind: 'media.photoData', base64: 'synthetic' } });
    await ctx.storage.setItem('pending-evidence', JSON.stringify([draft]));
    const api = { submit: vi.fn().mockRejectedValueOnce(new Error('interrupted')).mockResolvedValueOnce({ status: 'pending_review' }) };
    await expect(uploadDraft(ctx, api, draft)).rejects.toThrow('interrupted');
    expect(await readDrafts(ctx.storage)).toEqual([draft]);
    await uploadDraft(ctx, api, draft);
    expect(api.submit).toHaveBeenLastCalledWith(draft, 'synthetic');
    expect(await readDrafts(ctx.storage)).toEqual([]);
    expect(ctx.request).toHaveBeenLastCalledWith({ kind: 'media.taskPhoto', action: 'remove', id: 'photo' });
  });

  it('asks before sending a Wallet address, resends a changed address, and handles missing setup', async () => {
    const ctx = { storage: storage(), request: vi.fn<FeatureContext['request']>() };
    const api = { payout: vi.fn().mockResolvedValue({ masked: '••••alid' }) };
    ctx.request.mockResolvedValue({ requestId: '1', status: 'unavailable', reason: 'no-address' });
    await expect(syncWalletDestination(ctx, api)).resolves.toBe('unavailable');
    ctx.request.mockResolvedValue({
      requestId: '2', status: 'address', address: 'first@example.invalid',
    });
    await expect(syncWalletDestination(ctx, api)).resolves.toBe('needs-consent');
    expect(api.payout).not.toHaveBeenCalled();
    await expect(syncWalletDestination(ctx, api, true)).resolves.toBe('saved');
    expect(api.payout).toHaveBeenLastCalledWith('first@example.invalid');
    ctx.request.mockResolvedValue({
      requestId: '3', status: 'address', address: 'new@example.invalid',
    });
    await expect(syncWalletDestination(ctx, api)).resolves.toBe('saved');
    expect(api.payout).toHaveBeenLastCalledWith('new@example.invalid');
    await expect(syncWalletDestination(ctx, api)).resolves.toBe('saved');
    expect(api.payout).toHaveBeenCalledTimes(2);
  });

  it('distinguishes loading, empty, offline and request errors', () => {
    expect(taskView(true, true, null, null)).toBe('loading');
    expect(taskView(true, false, 0, null)).toBe('empty');
    expect(taskView(false, false, 1, null)).toBe('offline');
    expect(taskView(true, false, null, 'service_error')).toBe('error');
  });

  it('denies Tasks-only capabilities to the other registered apps', async () => {
    const registry = createRegistry(FEATURE_MANIFESTS, RELEASE_POLICY);
    const handler = vi.fn().mockResolvedValue({ requestId: '1', status: 'unavailable', reason: 'no-address' });
    const broker = createBroker({ registry, handlers: { shell: handler }, isAvailable: () => true });
    for (const feature of registry.features.filter((item) => item.manifest.id !== 'tasks' && item.enabled)) {
      const client = broker.clientFor(feature.manifest.id);
      if (feature.manifest.id !== 'fund') {
        await expect(client.request({
          kind: 'identity.authorizeRequest', method: 'POST', url: 'https://tasks-api.insats.org/v1/app/session', body: '{}',
        })).resolves.toMatchObject({ status: 'denied', reason: 'capability-not-granted' });
      }
      const intents: Record<string, unknown>[] = [{ kind: 'media.taskPhoto', action: 'capture' }];
      // Chat also reads the address, to offer it to contacts (#148).
      if (feature.manifest.id !== 'chat') intents.push({ kind: 'wallet.contactAddress' });
      for (const intent of intents) await expect(client.request(intent)).resolves.toMatchObject({ status: 'denied', reason: 'capability-not-granted' });
    }
    expect(handler).not.toHaveBeenCalled();
    await expect(broker.clientFor('tasks').request({ kind: 'wallet.contactAddress' })).resolves.toMatchObject({
      status: 'unavailable', reason: 'no-address',
    });
  });
});
