import { beforeEach, describe, expect, it, vi } from 'vitest';
import { schnorr } from '@noble/curves/secp256k1.js';
import { hexToBytes, nip98EventId, type SignedNip98Event } from '@afribit/kernel';

const { readKey } = vi.hoisted(() => ({ readKey: vi.fn() }));
vi.mock('expo-secure-store', () => ({ getItemAsync: readKey, WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device' }));
vi.mock('expo-crypto', () => ({ getRandomBytes: () => new Uint8Array(32), randomUUID: () => 'test-nonce' }));
vi.mock('../src/shell/connectivity', () => ({ fetchMeshProof: vi.fn() }));

import { authorizeRequest } from '../src/shell/identity';

const origin = 'https://tasks-api.insats.org';
const request = { url: origin + '/v1/app/session', method: 'POST' as const, bodySha256: '0'.repeat(64), allowedOrigins: [origin] };

describe('Tasks signing authority', () => {
  beforeEach(() => { readKey.mockReset().mockResolvedValue('03'.repeat(32)); });

  it('signs only the member exchange request with the Afribit key', async () => {
    const header = await authorizeRequest('tasks', request);
    const event: SignedNip98Event = JSON.parse(atob(header.slice('Nostr '.length)));
    expect(event.tags).toContainEqual(['nonce', 'test-nonce']);
    expect(event.tags).toContainEqual(['u', request.url]);
    expect(event.id).toBe(nip98EventId(event, event.pubkey));
    expect(schnorr.verify(hexToBytes(event.sig), hexToBytes(event.id), hexToBytes(event.pubkey))).toBe(true);
  });

  it('refuses a wrong origin, wrong API path, and an ungranted feature before reading the key', async () => {
    await expect(authorizeRequest('tasks', { ...request, url: 'https://unrelated.invalid/v1/app/session' })).rejects.toThrow();
    await expect(authorizeRequest('tasks', { ...request, url: origin + '/v1/admin/invites' })).rejects.toThrow();
    await expect(authorizeRequest('wallet', request)).rejects.toThrow();
    expect(readKey).not.toHaveBeenCalled();
  });
});
