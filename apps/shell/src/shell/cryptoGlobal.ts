import { getRandomValues } from 'expo-crypto';

/**
 * Hermes has no Web Crypto. @noble/curves draws randomness from
 * globalThis.crypto.getRandomValues when it signs (BIP-340 auxiliary data and the scalar
 * blinding of 2.x), so without this every identity signature throws
 * "crypto.getRandomValues must be defined" and Chat cannot sign in.
 *
 * Installs expo-crypto's CSPRNG there before anything signs. An existing implementation
 * (a test runner, or a polyfill another module loaded first) is left alone.
 */
export function installCryptoGlobal(): void {
  const g = globalThis as { crypto?: { getRandomValues?: unknown } };
  if (typeof g.crypto?.getRandomValues === 'function') return;
  const webCrypto = (g.crypto ?? {}) as Record<string, unknown>;
  webCrypto.getRandomValues = getRandomValues;
  if (!g.crypto) Object.defineProperty(globalThis, 'crypto', { value: webCrypto, configurable: true, writable: true });
}

installCryptoGlobal();
