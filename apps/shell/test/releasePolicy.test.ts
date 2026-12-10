import { availability, createRegistry } from '@afribit/kernel';
import { describe, expect, it } from 'vitest';
import { FEATURE_MANIFESTS, RELEASE_POLICY } from '../src/release-policy';

const online = { state: 'INTERNET', meshTrust: 'none', uplink: 'mesh', checkedAt: 0 } as const;

describe('shipped release policy', () => {
  const registry = createRegistry(FEATURE_MANIFESTS, RELEASE_POLICY);

  it('registers every shipped app', () => {
    expect(registry.rejected).toEqual([]);
  });

  it('builds the Wallet in (S-17): it opens inside Afribit', () => {
    const wallet = registry.get('wallet')!;
    expect(wallet.manifest.classification).toBe('A');
    expect(wallet.manifest.isolation.process).toBe('builtin');
    const ctx = { connectivity: online, quarantined: new Set<string>(), hasAccount: false, host: { dedicatedProcess: false } };
    expect(availability(wallet, ctx).status).toBe('available');
  });

  // A Mesh with no pass yet lets the wallet's servers through (Afribit-Wifi
  // lib/free-access.json), so a person can pay for a pass from their own Wallet.
  it('opens the Wallet on a verified Afribit Mesh before a pass is paid', () => {
    const wallet = registry.get('wallet')!;
    const at = (connectivity: Parameters<typeof availability>[1]['connectivity']) =>
      availability(wallet, { connectivity, quarantined: new Set<string>(), hasAccount: false, host: { dedicatedProcess: false } }).status;
    expect(at({ state: 'LOCAL_ONLY', meshTrust: 'local-verified', uplink: 'none', checkedAt: 0 })).toBe('available');
    expect(at({ state: 'LOCAL_ONLY', meshTrust: 'attested', uplink: 'none', checkedAt: 0 })).toBe('available');
    // Any other Wi-Fi that wants a sign-in, or no network at all: still closed.
    expect(at({ state: 'UNTRUSTED_PORTAL', meshTrust: 'none', uplink: 'none', checkedAt: 0 })).toBe('unavailable');
    expect(at({ state: 'OFFLINE', meshTrust: 'none', uplink: 'none', checkedAt: 0 })).toBe('unavailable');
  });
});
