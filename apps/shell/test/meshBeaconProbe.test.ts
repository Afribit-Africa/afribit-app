import { ed25519 } from '@noble/curves/ed25519.js';
import { canonicalBeacon, canonicalCertificate, canonicalRevocations, type RevocationList } from '@afribit/kernel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESH_BEACON_URL, PINNED_MESH_ROOTS, probeMeshBeacon } from '../src/shell/connectivity';

// SH-11 acceptance for the beacon probe: a fake gateway answers the app's real request.
// On a device the impostor cases can't be staged this way, since a fake access point
// can't present a trusted certificate for mesh-core.afribit.africa. That is the point.

vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('expo-crypto', () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));


const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const DAY = 86_400_000;
const PHONE_IP = '10.30.0.42';

interface Gateway {
  readonly rootSecret: Uint8Array;
  readonly nodeSecret: Uint8Array;
  readonly rootKeyId: string;
  readonly rootPublic: string;
}

function gateway(): Gateway {
  const rootSecret = ed25519.utils.randomSecretKey();
  const rootPublic = toHex(ed25519.getPublicKey(rootSecret));
  return { rootSecret, nodeSecret: ed25519.utils.randomSecretKey(), rootKeyId: `root-${rootPublic.slice(0, 16)}`, rootPublic };
}

function revocationList(g: Gateway, serials: string[], issuedAt: number): RevocationList {
  const unsigned = { v: 1 as const, rootKeyId: g.rootKeyId, issuedAt, serials: [...serials].sort() };
  return { ...unsigned, sig: toHex(ed25519.sign(canonicalRevocations(unsigned), g.rootSecret)) };
}

/** What the mesh controller would answer, signing the address it saw. */
function answer(g: Gateway, nonce: string, seenIp: string, revoked: string[] = []): unknown {
  const now = Date.now();
  const unsignedCert = {
    v: 1 as const, rootKeyId: g.rootKeyId, serial: '0123456789abcdef', meshId: 'afribit-kibera', nodeId: 'KM-LAB-001',
    nodeKey: toHex(ed25519.getPublicKey(g.nodeSecret)), notBefore: now - DAY, notAfter: now + 89 * DAY,
  };
  const cert = { ...unsignedCert, sig: toHex(ed25519.sign(canonicalCertificate(unsignedCert), g.rootSecret)) };
  const unsigned = { v: 2 as const, meshId: 'afribit-kibera', nodeId: 'KM-LAB-001', issuedAt: now, expiresAt: now + 60_000, nonce, clientIp: seenIp };
  const sig = toHex(ed25519.sign(canonicalBeacon(unsigned, cert.serial), g.nodeSecret));
  return { ...unsigned, cert, revocations: revocationList(g, revoked, now - DAY), sig };
}

function serve(handler: (nonce: string) => Response): void {
  vi.stubGlobal('fetch', async (url: string) => {
    expect(url.startsWith(`${MESH_BEACON_URL}?nonce=`)).toBe(true);
    return handler(new URL(url).searchParams.get('nonce') ?? '');
  });
}

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function memoryStore() {
  const items = new Map<string, string>();
  return { items, getItem: async (k: string) => items.get(k) ?? null, setItem: async (k: string, v: string) => void items.set(k, v) };
}

const ours = gateway();
const roots = { [ours.rootKeyId]: ours.rootPublic };

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe('probeMeshBeacon (SH-11)', () => {
  it('pins the production root in its proper form', () => {
    const entries = Object.entries(PINNED_MESH_ROOTS);
    expect(entries.length).toBeGreaterThan(0);
    for (const [id, key] of entries) {
      expect(key).toMatch(/^[0-9a-f]{64}$/);
      expect(id).toBe(`root-${key.slice(0, 16)}`);
    }
  });

  it('shows Verified for our gateway and keeps its revocation list', async () => {
    serve((nonce) => json(answer(ours, nonce, PHONE_IP)));
    const store = memoryStore();
    expect(await probeMeshBeacon(PHONE_IP, store, roots)).toEqual({ beacon: 'verified', alert: null });
    expect(JSON.parse(store.items.get('mesh-revocations') ?? 'null')).toMatchObject({ rootKeyId: ours.rootKeyId, serials: [] });
  });

  it('flags a fake gateway whose key is not certified by a pinned root', async () => {
    const impostor = gateway();
    serve((nonce) => json(answer(impostor, nonce, PHONE_IP)));
    expect(await probeMeshBeacon(PHONE_IP, memoryStore(), roots)).toEqual({ beacon: 'invalid', alert: 'impersonation' });
  });

  it('flags a real beacon relayed by a fake access point', async () => {
    // The relay fetched the beacon from its own address, which the gateway signed.
    serve((nonce) => json(answer(ours, nonce, '10.30.0.77')));
    expect(await probeMeshBeacon(PHONE_IP, memoryStore(), roots)).toEqual({ beacon: 'invalid', alert: 'impersonation' });
  });

  it('flags a replayed beacon', async () => {
    serve(() => json(answer(ours, 'an-old-nonce-from-yesterday', PHONE_IP)));
    expect(await probeMeshBeacon(PHONE_IP, memoryStore(), roots)).toEqual({ beacon: 'invalid', alert: 'impersonation' });
  });

  it('flags a gateway revoked in a newer list the phone kept from another gateway', async () => {
    const store = memoryStore();
    await store.setItem('mesh-revocations', JSON.stringify(revocationList(ours, ['0123456789abcdef'], Date.now() - 1000)));
    serve((nonce) => json(answer(ours, nonce, PHONE_IP)));
    expect(await probeMeshBeacon(PHONE_IP, store, roots)).toEqual({ beacon: 'invalid', alert: 'impersonation' });
  });

  it('flags garbage from a network that answers the beacon path', async () => {
    serve(() => new Response('<html>Welcome to KiberaMesh</html>', { status: 200 }));
    expect(await probeMeshBeacon(PHONE_IP, memoryStore(), roots)).toEqual({ beacon: 'invalid', alert: 'impersonation' });
  });

  it('says Not on mesh off the mesh, when the public server refuses, or with no Wi-Fi address', async () => {
    serve(() => new Response('', { status: 403 }));
    expect(await probeMeshBeacon(PHONE_IP, memoryStore(), roots)).toEqual({ beacon: 'absent', alert: null });
    vi.stubGlobal('fetch', async () => { throw new TypeError('Network request failed'); });
    expect(await probeMeshBeacon(PHONE_IP, memoryStore(), roots)).toEqual({ beacon: 'absent', alert: null });
    expect(await probeMeshBeacon(null, memoryStore(), roots)).toEqual({ beacon: 'absent', alert: null });
  });
});
