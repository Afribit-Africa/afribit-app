/// <reference types="node" />
import { schnorr } from '@noble/curves/secp256k1.js';
import { hexToBytes, npubFromPublicKey } from '@afribit/kernel';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { countActivePasses } from '../src/shell/meshPasses';
import { DEFAULT_SETTINGS, mergeSettings, notificationPolicy, parseSettings } from '../src/shell/settingsCore';

const { store, getItemAsync, setItemAsync } = vi.hoisted(() => {
  const store = new Map<string, string>();
  return {
    store,
    getItemAsync: vi.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => { store.set(key, value); }),
  };
});
vi.mock('expo-secure-store', () => ({ getItemAsync, setItemAsync, deleteItemAsync: vi.fn(), WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'when-unlocked-this-device-only' }));
vi.mock('expo-crypto', () => ({ getRandomBytes: () => new Uint8Array(32).fill(7), randomUUID: () => 'uuid' }));
vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));

import { restoreIdentity, revealIdentityBackup } from '../src/shell/identity';

// NIP-19 example key.
const SECRET_HEX = '67dea2ed018072d675f5415ecfaed7d2597555e202d85b3d65ea4e58d2d92ffa';
const NSEC = 'nsec1vl029mgpspedva04g90vltkh6fvh240zqtv9k0t9af8935ke9laqsnlfe5';
const NPUB = npubFromPublicKey(Array.from(schnorr.getPublicKey(hexToBytes(SECRET_HEX)), (b) => b.toString(16).padStart(2, '0')).join(''));

describe('settings', () => {
  it('starts from the defaults when nothing or junk is stored', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('[1,2]').notify).toEqual(DEFAULT_SETTINGS.notify);
    expect(parseSettings(JSON.stringify({ haptics: 'yes', notify: { chat: 0 } }))).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps stored choices and fills in fields added later', () => {
    const s = parseSettings(JSON.stringify({ hideBalances: true, notify: { chat: false } }));
    expect(s.hideBalances).toBe(true);
    expect(s.notify).toEqual({ payments: true, chat: false, passes: true });
    expect(s.sounds).toEqual(DEFAULT_SETTINGS.sounds);
  });

  it('merges nested switches without losing their neighbours, and ignores junk', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { notify: { passes: false }, sounds: { message: false } });
    expect(s.notify).toEqual({ payments: true, chat: true, passes: false });
    expect(s.sounds).toEqual({ payment: true, message: false });
    const junk = mergeSettings(s, { haptics: 'loud' as unknown as boolean, version: 9 } as never);
    expect(junk.haptics).toBe(true);
    expect(junk.version).toBe(1);
  });

  it('gives Chat and the Wallet their own switch and sound; other apps stay silent', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { notify: { chat: false }, sounds: { payment: false } });
    expect(notificationPolicy(s, 'chat')).toEqual({ show: false, sound: true });
    expect(notificationPolicy(s, 'wallet')).toEqual({ show: true, sound: false });
    expect(notificationPolicy(s, 'fund')).toEqual({ show: true, sound: false });
  });
});

describe('countActivePasses', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  it('counts only passes active by the phone clock', () => {
    expect(countActivePasses([
      { status: 'active', expiresAt: '2026-12-09T13:00:00Z' },
      { status: 'active', expiresAt: '2026-12-09T11:00:00Z' },
      { status: 'pending', expiresAt: null },
      { status: 'active', expiresAt: null },
      { status: 'expired', expiresAt: '2026-12-10T00:00:00Z' },
    ], now)).toBe(2);
    expect(countActivePasses([], now)).toBe(0);
  });
});

describe('recovery key', () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
  });

  it('shows the stored key as its nsec, and refuses when there is none or it is corrupt', async () => {
    await expect(revealIdentityBackup()).rejects.toThrow('not set up');
    store.set('nostr.secret.v1', 'zz');
    await expect(revealIdentityBackup()).rejects.toThrow('corrupt');
    store.set('nostr.secret.v1', SECRET_HEX);
    await expect(revealIdentityBackup()).resolves.toBe(NSEC);
  });

  it('restores a typed-back key into the identity keychain and returns its npub', async () => {
    store.set('nostr.secret.v1', '11'.repeat(32));
    const result = await restoreIdentity(`  ${NSEC.toUpperCase()}\n`);
    expect(result).toEqual({ ok: true, npub: NPUB });
    expect(setItemAsync).toHaveBeenCalledWith('nostr.secret.v1', SECRET_HEX, expect.objectContaining({ keychainService: 'afribit.shell.identity' }));
    await expect(revealIdentityBackup()).resolves.toBe(NSEC);
  });

  it('refuses anything that is not a valid nsec and leaves the key alone', async () => {
    store.set('nostr.secret.v1', '11'.repeat(32));
    for (const bad of ['', NPUB, NSEC.slice(0, -1), 'nsec1' + 'q'.repeat(58)]) {
      expect(await restoreIdentity(bad)).toEqual({ ok: false, reason: 'invalid' });
    }
    expect(setItemAsync).not.toHaveBeenCalled();
    expect(store.get('nostr.secret.v1')).toBe('11'.repeat(32));
  });

  it('reports a keychain that cannot be written', async () => {
    setItemAsync.mockRejectedValueOnce(new Error('locked'));
    expect(await restoreIdentity(NSEC)).toEqual({ ok: false, reason: 'unavailable' });
  });
});
