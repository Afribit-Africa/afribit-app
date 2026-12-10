import { beaconAlert, classifyInternetProbe, parseRevocationList, verifyBeacon, type PinnedMeshRoots, type Probes, type RevocationList } from '@afribit/kernel';
import type { ScopedStorage } from '@afribit/feature-sdk';
import * as Crypto from 'expo-crypto';
import { AfribitNetwork } from '../../modules/afribit-network';
import { meshDnsAdvice, type MeshDnsFix } from './meshDns';

/**
 * Real probes behind the connectivity state (PRD §12.3). Nothing here trusts the
 * Wi-Fi icon or an SSID name.
 */

/** HTTP 204 reachability endpoint (the one Android itself uses). Replace with an Afribit-operated 204 endpoint. */
export const INTERNET_PROBE_URL = 'https://connectivitycheck.gstatic.com/generate_204';

/**
 * The pinned Afribit mesh root keys (rootKeyId -> Ed25519 public key, hex), S-14. Each
 * gateway's key carries a certificate from one of these, so a new gateway needs no app
 * update. With no pinned root the app never claims local mesh trust.
 */
export const PINNED_MESH_ROOTS: PinnedMeshRoots = {
  // Production root, generated 2026-11-27; its private key is kept offline.
  'root-54a10cf468d815ab': '54a10cf468d815abbcecad788cb7098aa78295e2d30e1a335e1635ee7abad2b5',
};
/**
 * Served by the mesh controller to guests only. The router's DNS points this name at the
 * controller, whose certificate is publicly trusted, so an impostor that fakes the DNS
 * still cannot answer over TLS. Off the mesh the public name answers 404: not on the mesh.
 */
/** The mesh controller's name; the router's DNS points it at the local server. */
export const MESH_HOST = 'mesh-core.afribit.africa';
export const MESH_BEACON_URL = `https://${MESH_HOST}/.well-known/afribit-mesh-beacon`;

/**
 * The per-request mesh proof the Chat gate requires (CR-3b). Served by the same
 * controller to guests only, so it too only answers on the mesh.
 */
export const MESH_PROOF_URL = 'https://mesh-core.afribit.africa/.well-known/afribit-mesh-proof';

async function timed<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await run(ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function probeInternet(): Promise<Probes['internet']> {
  const started = Date.now();
  try {
    return await timed(8000, async (signal) => {
      const r = await fetch(`${INTERNET_PROBE_URL}?t=${started}`, { signal, headers: { 'Cache-Control': 'no-cache' } });
      const body = await r.text();
      const redirected = r.redirected || !r.url.startsWith(INTERNET_PROBE_URL);
      return classifyInternetProbe({ status: r.status, redirected, bodyLength: body.length, elapsedMs: Date.now() - started });
    });
  } catch {
    return 'fail';
  }
}

/** A beacon with its certificate and a full revocation list (256 serials) is about 6 KB. */
const BEACON_MAX_BYTES = 16384;

/**
 * The beacon body, or '' when there is none. On Android the request is bound to the Wi-Fi
 * network (the mesh often has no uplink, and Android then routes the default network over
 * mobile data). Elsewhere, or in a binary without the native module, plain fetch.
 */
async function fetchBeaconText(url: string): Promise<string> {
  if (AfribitNetwork) {
    try {
      const r = await AfribitNetwork.wifiGet(url, 3000, BEACON_MAX_BYTES);
      if (!r.unsupported) return r.status >= 200 && r.status < 300 && !r.tooLarge ? r.body : '';
    } catch {
      return '';
    }
  }
  try {
    return await timed(3000, async (signal) => {
      const r = await fetch(url, { signal });
      return r.ok ? await r.text() : '';
    });
  } catch {
    return '';
  }
}

/**
 * This phone's address on the Wi-Fi network. The native module reads it from the Wi-Fi
 * link itself, which still works when Android has made mobile data the default network.
 */
export function wifiAddress(netInfo: { type: string; details: unknown }): string | null {
  const native = AfribitNetwork?.wifiIpv4() ?? null;
  if (native) return native;
  if (netInfo.type !== 'wifi') return null;
  const ip = (netInfo.details as { ipAddress?: unknown } | null)?.ipAddress;
  return typeof ip === 'string' && ip.length > 0 ? ip : null;
}

/** What the person should be told about the current Wi-Fi, beyond the connectivity state. */
export type MeshAlert = 'impersonation' | 'clock' | null;

export interface MeshBeaconProbe {
  readonly beacon: Probes['meshBeacon'];
  readonly alert: MeshAlert;
}

const NO_BEACON: MeshBeaconProbe = { beacon: 'absent', alert: null };

/**
 * The newest revocation list this phone has seen from any of our gateways. A gateway's
 * older list never replaces it. It is checked against the pinned roots each time it is
 * used, so the stored copy needs no protection of its own.
 */
const REVOCATIONS_KEY = 'mesh-revocations';

async function keptRevocations(store?: Pick<ScopedStorage, 'getItem'>): Promise<RevocationList | null> {
  try {
    const text = store ? await store.getItem(REVOCATIONS_KEY) : null;
    return text ? parseRevocationList(JSON.parse(text) as unknown) : null;
  } catch {
    return null;
  }
}

/**
 * Asks the gateway on the current Wi-Fi to prove it is Afribit Mesh.
 *
 * `wifiIp` is this phone's address on the Wi-Fi network (null when not on Wi-Fi or unknown).
 * The mesh is Wi-Fi only, so off Wi-Fi nothing is fetched. An unreachable or missing beacon
 * is simply "not on the mesh"; a beacon that answers but fails verification means the network
 * claims to be Afribit Mesh and cannot prove it.
 */
export async function probeMeshBeacon(
  wifiIp: string | null,
  store?: Pick<ScopedStorage, 'getItem' | 'setItem'>,
  roots: PinnedMeshRoots = PINNED_MESH_ROOTS,
): Promise<MeshBeaconProbe> {
  if (Object.keys(roots).length === 0 || wifiIp === null) return NO_BEACON;
  const nonce = Crypto.randomUUID().replaceAll('-', '');
  const text = await fetchBeaconText(`${MESH_BEACON_URL}?nonce=${nonce}`);
  if (text === '') return NO_BEACON;
  let raw: unknown = null;
  try {
    raw = text.length > BEACON_MAX_BYTES ? null : (JSON.parse(text) as unknown);
  } catch {
    raw = null;
  }
  const known = await keptRevocations(store);
  const result = verifyBeacon(raw, { expectedNonce: nonce, nowMs: Date.now(), pinnedRoots: roots, expectedClientIp: wifiIp, knownRevocations: known });
  if (result.ok) {
    if (store && result.revocations !== known) await store.setItem(REVOCATIONS_KEY, JSON.stringify(result.revocations)).catch(() => undefined);
    return { beacon: 'verified', alert: null };
  }
  const alert = beaconAlert(result.reason);
  return { beacon: 'invalid', alert: alert === 'none' ? null : alert };
}

/** A proof is small: the fields plus a 64-byte signature. */
const PROOF_MAX_BYTES = 2048;

/** The gateway signs each proof; the app only checks the shape and passes it on. */
export interface MeshProof {
  readonly v: 1;
  readonly meshId: string;
  readonly nodeId: string;
  readonly featureId: 'chat';
  readonly subjectPubkey: string;
  readonly issuedAt: number;
  readonly expiresAt: number;
  readonly nonce: string;
  readonly keyId: string;
  readonly sig: string;
}

const NONCE = /^[A-Za-z0-9_-]{22,128}$/;
const PROOF_SIG = /^[A-Za-z0-9_-]{86}$/;

const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value);

/**
 * Shape-checks the controller's proof. The signature is the gateway's to check; here
 * we only confirm it is addressed to this identity, for chat, with a plausible window,
 * nonce and signature encoding, so a malformed body is never signed.
 */
function parseMeshProof(raw: unknown, subjectPubkey: string): MeshProof | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (p.v !== 1 || p.featureId !== 'chat' || p.subjectPubkey !== subjectPubkey) return null;
  if (typeof p.meshId !== 'string' || typeof p.nodeId !== 'string' || typeof p.keyId !== 'string') return null;
  if (!isInt(p.issuedAt) || !isInt(p.expiresAt) || p.expiresAt - p.issuedAt <= 0 || p.expiresAt - p.issuedAt > 60) return null;
  if (typeof p.nonce !== 'string' || !NONCE.test(p.nonce)) return null;
  if (typeof p.sig !== 'string' || !PROOF_SIG.test(p.sig)) return null;
  return { v: 1, meshId: p.meshId, nodeId: p.nodeId, featureId: 'chat', subjectPubkey, issuedAt: p.issuedAt, expiresAt: p.expiresAt, nonce: p.nonce, keyId: p.keyId, sig: p.sig };
}

/**
 * The proof body, or '' when there is none. Same Wi-Fi binding as the beacon: on
 * Android the request goes out on the Wi-Fi network, elsewhere plain fetch.
 */
async function fetchProofText(url: string): Promise<string> {
  if (AfribitNetwork) {
    try {
      const r = await AfribitNetwork.wifiGet(url, 3000, PROOF_MAX_BYTES);
      if (!r.unsupported) return r.status >= 200 && r.status < 300 && !r.tooLarge ? r.body : '';
    } catch {
      return '';
    }
  }
  try {
    return await timed(3000, async (signal) => {
      const r = await fetch(url, { signal });
      return r.ok ? await r.text() : '';
    });
  } catch {
    return '';
  }
}

/**
 * Asks the mesh controller for a proof for this identity, or null when there is none:
 * off the mesh, refused, malformed, or issued for someone else. A fresh nonce comes
 * with every call, so the caller fetches one per signed request.
 */
export async function fetchMeshProof(subjectPubkey: string): Promise<MeshProof | null> {
  if (!/^[0-9a-f]{64}$/.test(subjectPubkey)) return null;
  const text = await fetchProofText(`${MESH_PROOF_URL}?feature=chat&subject=${subjectPubkey}`);
  if (text === '' || text.length > PROOF_MAX_BYTES) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  return parseMeshProof(raw, subjectPubkey);
}

/**
 * When the beacon is absent: asks whether this Wi-Fi is a mesh that the phone cannot see
 * because of Private DNS or a VPN. Null when it is not, when unsure, or in a binary
 * without the native check.
 */
export async function probeMeshDnsFix(): Promise<MeshDnsFix | null> {
  if (!AfribitNetwork?.meshDnsCheck) return null;
  try {
    const c = await AfribitNetwork.meshDnsCheck(MESH_HOST, 1500);
    const kind = meshDnsAdvice(c);
    return kind ? { kind, manufacturer: c.manufacturer } : null;
  } catch {
    return null;
  }
}

/** Opens the Settings screen for the fix. False when it could not be opened. */
export function openMeshDnsSettings(kind: MeshDnsFix['kind']): boolean {
  try {
    return AfribitNetwork?.openNetworkSettings?.(kind) ?? false;
  } catch {
    return false;
  }
}
