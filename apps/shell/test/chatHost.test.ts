/// <reference types="node" />
import type { CapabilityIntent, CapabilityOutcome } from '@afribit/feature-sdk';
import { describe, expect, it, vi } from 'vitest';

// chatHost pulls in the native vault and Expo modules; those edges are faked here (C1).
vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('expo-crypto', () => ({
  getRandomBytes: (length: number) => new Uint8Array(length),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async () => '',
}));
vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn() } }));
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'whenUnlockedThisDeviceOnly',
}));
vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => ({ execAsync: async () => undefined, getFirstAsync: async () => null, runAsync: async () => undefined, closeAsync: async () => undefined }),
  deleteDatabaseAsync: async () => undefined,
}));

import { createChatHost, type ChatHostDeps } from '../src/shell/chatHost';

const contact = { displayName: 'Amina', paymentAddress: 'lnbc1qqqq', verification: 'verified' } as const;

function chatHost(request: ChatHostDeps['request']) {
  const deps: ChatHostDeps = { profile: async () => ({ npub: 'npub1', nickname: 'Amina' }), request, dataDir: 'file:///data/features/chat/' };
  return createChatHost(deps);
}

describe('chatHost payment hand-off (CR-11)', () => {
  it('asks Wallet to pay the contact and never prepares a manual payment', async () => {
    const outcome: CapabilityOutcome = { requestId: 'p', status: 'unavailable', reason: 'wallet-not-ready' };
    const request = vi.fn(async (_intent: CapabilityIntent): Promise<CapabilityOutcome> => outcome);
    await expect(chatHost(request).payContact(contact)).resolves.toEqual(outcome);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith({ kind: 'wallet.payContact', contact });
    expect(request.mock.calls.map(([intent]) => intent.kind)).not.toContain('wallet.preparePayment');
  });
  it('asks Wallet to open Receive for a request, with the note only when given', async () => {
    const outcome: CapabilityOutcome = { requestId: 'r', status: 'opened' };
    const request = vi.fn(async (_intent: CapabilityIntent): Promise<CapabilityOutcome> => outcome);
    const host = chatHost(request);
    await expect(host.createRequest({ amount: { currency: 'KES', value: 500 }, note: 'Lunch' })).resolves.toEqual(outcome);
    expect(request).toHaveBeenCalledWith({ kind: 'wallet.createRequest', amount: { currency: 'KES', value: 500 }, note: 'Lunch' });
    request.mockClear();
    await host.createRequest({ amount: { currency: 'BTC', value: 1000 } });
    expect(request).toHaveBeenCalledWith({ kind: 'wallet.createRequest', amount: { currency: 'BTC', value: 1000 } });
    expect(Object.keys(request.mock.calls[0]![0])).not.toContain('note');
  });
  it("reads the user's own Wallet address, or null when the Wallet has none (#148)", async () => {
    const request = vi.fn(async (_intent: CapabilityIntent): Promise<CapabilityOutcome> => ({ requestId: 'a', status: 'address', address: 'me@pay.test' }));
    await expect(chatHost(request).ownPayAddress()).resolves.toBe('me@pay.test');
    expect(request).toHaveBeenCalledWith({ kind: 'wallet.contactAddress' });
    request.mockResolvedValue({ requestId: 'a', status: 'unavailable', reason: 'no-address' });
    await expect(chatHost(request).ownPayAddress()).resolves.toBeNull();
  });
});
