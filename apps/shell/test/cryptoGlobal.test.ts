/// <reference types="node" />
import { webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-crypto', () => ({ getRandomValues: <T extends ArrayBufferView>(a: T): T => webcrypto.getRandomValues(a as never) as T }));

describe('crypto global for signing on Hermes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('noble signing fails without a global crypto (the Hermes case)', async () => {
    const { schnorr } = await import('@noble/curves/secp256k1.js');
    vi.stubGlobal('crypto', undefined);
    expect(() => schnorr.sign(new Uint8Array(32).fill(7), new Uint8Array(32).fill(3))).toThrow(/getRandomValues/);
  });

  it('installs expo-crypto so signing works and verifies', async () => {
    vi.stubGlobal('crypto', undefined);
    await import('../src/shell/cryptoGlobal');
    expect(typeof (globalThis as { crypto?: { getRandomValues?: unknown } }).crypto?.getRandomValues).toBe('function');
    const { schnorr } = await import('@noble/curves/secp256k1.js');
    const sk = new Uint8Array(32).fill(3);
    const msg = new Uint8Array(32).fill(7);
    expect(schnorr.verify(schnorr.sign(msg, sk), msg, schnorr.getPublicKey(sk))).toBe(true);
  });

  it('keeps an existing implementation', async () => {
    const own = vi.fn((a: Uint8Array) => a);
    vi.stubGlobal('crypto', { getRandomValues: own });
    const { installCryptoGlobal } = await import('../src/shell/cryptoGlobal');
    installCryptoGlobal();
    expect((globalThis as unknown as { crypto: { getRandomValues: unknown } }).crypto.getRandomValues).toBe(own);
  });
});
