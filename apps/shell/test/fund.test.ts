import { describe, expect, it, vi } from 'vitest';
import type { FeatureContext, ScopedStorage } from '@afribit/feature-sdk';
import { createBroker, createRegistry } from '@afribit/kernel';
import { FEATURE_MANIFESTS, RELEASE_POLICY } from '../src/release-policy';
import { createFundApi, fundView, linkCode, openRepayment } from '../../../features/fund/src/api';

function store(): ScopedStorage {
  const values = new Map<string, string>();
  return {
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
    async removeItem(key) { values.delete(key); },
  };
}

describe('Fund', () => {
  it('uses an Afribit identity for code import, authenticates member votes, and revokes on sign out', async () => {
    const request = vi.fn<FeatureContext['request']>().mockResolvedValue({ requestId: '1', status: 'completed', data: { kind: 'identity.authorization', authorization: 'Nostr test' } });
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ token: 'session' }))
      .mockResolvedValueOnce(Response.json({ status: 'voting' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const secureStorage = store();
    const api = createFundApi({ request, secureStorage }, transport);
    await api.signIn({ code: '12aabbccdd' });
    expect(request).toHaveBeenCalledWith({
      kind: 'identity.authorizeRequest', method: 'POST', url: 'https://fund.afribit.africa/api/app/session', body: '{"code":"12aabbccdd"}',
    });
    await api.vote('clan', 'grant', 'abstain');
    expect(transport.mock.calls[1]).toEqual([
      'https://fund.afribit.africa/api/app/clans/clan/grants/grant/vote',
      expect.objectContaining({ method: 'POST', body: '{"choice":"abstain"}', headers: expect.objectContaining({ Authorization: 'Bearer session' }) }),
    ]);
    await api.signOut();
    expect(await secureStorage.getItem('app-session')).toBeNull();
  });

  it('returns cancelled, pending or failed without labelling a Wallet handoff paid', async () => {
    const request = vi.fn<FeatureContext['request']>();
    const invoice = { status: 'pending', bolt11: 'lnbc-synthetic' };
    request.mockResolvedValueOnce({ requestId: '1', status: 'cancelled' });
    request.mockResolvedValueOnce({ requestId: '2', status: 'pending', correlationId: 'payment' });
    request.mockResolvedValueOnce({ requestId: '3', status: 'failed', code: 'unavailable' });
    request.mockResolvedValueOnce({ requestId: '4', status: 'opened' });
    request.mockResolvedValueOnce({ requestId: '5', status: 'completed' });
    await expect(openRepayment({ request }, invoice)).resolves.toBe('cancelled');
    await expect(openRepayment({ request }, invoice)).resolves.toBe('waiting');
    await expect(openRepayment({ request }, invoice)).resolves.toBe('failed');
    await expect(openRepayment({ request }, invoice)).resolves.toBe('waiting');
    await expect(openRepayment({ request }, invoice)).resolves.toBe('waiting');
    await expect(openRepayment({ request }, { status: 'settled', bolt11: null })).resolves.toBe('paid');
    expect(request).toHaveBeenCalledTimes(5);
    expect(request).toHaveBeenCalledWith({ kind: 'wallet.preparePayment', purpose: 'manual', paymentRequest: invoice.bolt11 });
  });

  it('reads printed, spaced or pasted Fund codes and rejects anything else', () => {
    expect(linkCode('ab3f9-c21d7')).toBe('ab3f9c21d7');
    expect(linkCode(' AB3F9 C21D7 ')).toBe('ab3f9c21d7');
    expect(linkCode('ab3f9c21d7')).toBe('ab3f9c21d7');
    expect(linkCode('ab3f9-c21d')).toBeNull();
    expect(linkCode('ab3f9-c21dz')).toBeNull();
    expect(linkCode('ab3f9-c21d7-0')).toBeNull();
  });

  it('opens Fund first on Home', () => {
    const { features } = createRegistry(FEATURE_MANIFESTS, RELEASE_POLICY);
    expect(features.filter((feature) => feature.enabled)[0]?.manifest.id).toBe('fund');
  });

  it('distinguishes loading, empty, offline and errors', () => {
    expect(fundView(true, true, null, null)).toBe('loading');
    expect(fundView(true, false, { clan: null, grants: [], repayments: [] }, null)).toBe('empty');
    expect(fundView(false, false, null, null)).toBe('offline');
    expect(fundView(true, false, null, 'service_error')).toBe('error');
  });

  it('denies Fund-only passkey and external browser capabilities to every other registered feature', async () => {
    const registry = createRegistry(FEATURE_MANIFESTS, RELEASE_POLICY);
    const handler = vi.fn();
    const broker = createBroker({ registry, handlers: { shell: handler }, isAvailable: () => true });
    for (const feature of registry.features.filter((item) => item.manifest.id !== 'fund' && item.enabled)) {
      const client = broker.clientFor(feature.manifest.id);
      if (feature.manifest.id !== 'tasks') {
        await expect(client.request({
          kind: 'identity.authorizeRequest', url: 'https://fund.afribit.africa/api/app/session', method: 'POST', body: '{}',
        })).resolves.toMatchObject({ status: 'denied', reason: 'capability-not-granted' });
      }
      for (const intent of [
        { kind: 'fund.passkey', challenge: 'a'.repeat(43) },
        { kind: 'fund.openWebsite' },
      ]) await expect(client.request(intent)).resolves.toMatchObject({ status: 'denied', reason: 'capability-not-granted' });
    }
    expect(handler).not.toHaveBeenCalled();
  });
});
