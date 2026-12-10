import { ed25519 } from '@noble/curves/ed25519.js';

/**
 * Afribit Mesh trust primitives.
 *
 * 1. Local beacon (S-14): a gateway on mesh Wi-Fi answers the app's fresh nonce with an
 *    Ed25519-signed statement. Its key carries a certificate from the Afribit mesh root key,
 *    whose public key is pinned in the signed release, so a new gateway needs no app update.
 *    A root-signed revocation list travels with every beacon, and the app keeps the newest
 *    one it has seen. Formats match the mesh service (Afribit Wi-Fi repository,
 *    lib/mesh-access/beacon.ts); both test the same fixed vector.
 * 2. Join link: the captive welcome hands the router-minted one-time ticket to
 *    the app (`afribit://connect/join`) instead of the browser. Formats match
 *    the mesh service (Afribit Wi-Fi repository, lib/mesh-access/service.ts).
 */

export interface NodeCertificate {
  readonly v: 1;
  readonly rootKeyId: string;
  readonly serial: string;
  readonly meshId: string;
  readonly nodeId: string;
  /** The gateway's Ed25519 public key, hex. */
  readonly nodeKey: string;
  readonly notBefore: number;
  readonly notAfter: number;
  readonly sig: string;
}

export interface RevocationList {
  readonly v: 1;
  readonly rootKeyId: string;
  readonly issuedAt: number;
  /** Revoked certificate serials, sorted and unique. */
  readonly serials: readonly string[];
  readonly sig: string;
}

export interface MeshBeacon {
  readonly v: 2;
  readonly meshId: string;
  readonly nodeId: string;
  readonly issuedAt: number;
  readonly expiresAt: number;
  readonly nonce: string;
  readonly clientIp: string;
  readonly cert: NodeCertificate;
  readonly revocations: RevocationList;
  readonly sig: string;
}

/** Pinned Afribit mesh root keys: rootKeyId -> 32-byte Ed25519 public key, hex. */
export type PinnedMeshRoots = Readonly<Record<string, string>>;

export type BeaconFailure =
  | 'malformed' | 'unknown-root' | 'bad-certificate' | 'certificate-mismatch' | 'bad-signature'
  | 'nonce-mismatch' | 'not-yet-valid' | 'expired' | 'window-too-long'
  | 'client-ip-unknown' | 'client-ip-mismatch' | 'bad-revocations' | 'revoked'
  | 'certificate-not-yet-valid' | 'certificate-expired';

export type BeaconResult =
  /** `revocations` is the newest list known after this beacon; keep it for the next check. */
  | { readonly ok: true; readonly beacon: MeshBeacon; readonly revocations: RevocationList }
  | { readonly ok: false; readonly reason: BeaconFailure };

/**
 * What a failed beacon means for the person holding the phone.
 *
 * - 'impersonation': the network answered as an Afribit Mesh gateway but could not prove it
 *   (unpinned root, forged certificate or beacon, replayed nonce, relayed from another
 *   address, a revoked gateway, malformed).
 * - 'clock': the beacon is authentic and fresh for this request but its times do not match
 *   this phone's clock, which is almost always a wrong date on the phone.
 * - 'none': no warning for the person. Either the phone could not check its own address, or
 *   one of our own gateways is misconfigured (an overlong window, or a certificate outside
 *   its period while the beacon itself is on time). The beacon still fails, so mesh trust
 *   stays off.
 */
export function beaconAlert(reason: BeaconFailure): 'impersonation' | 'clock' | 'none' {
  switch (reason) {
    case 'not-yet-valid':
    case 'expired':
      return 'clock';
    case 'client-ip-unknown':
    case 'window-too-long':
    case 'certificate-not-yet-valid':
    case 'certificate-expired':
      return 'none';
    default:
      return 'impersonation';
  }
}

const MAX_SKEW_MS = 5 * 60_000;
const MAX_WINDOW_MS = 10 * 60_000;
const MAX_CERTIFICATE_LIFETIME_MS = 400 * 24 * 60 * 60_000;
const MAX_REVOKED_SERIALS = 256;
const TOKEN = /^[A-Za-z0-9_-]{8,64}$/;
const NONCE = /^[A-Za-z0-9_-]{22,64}$/;
const SERIAL = /^[0-9a-f]{16}$/;
const KEY_HEX = /^[0-9a-f]{64}$/;
const SIG_HEX = /^[0-9a-f]{128}$/;
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const HEX = /^[0-9a-f]+$/;
const BEACON_KEYS = ['v', 'meshId', 'nodeId', 'issuedAt', 'expiresAt', 'nonce', 'clientIp', 'cert', 'revocations', 'sig'];
const CERT_KEYS = ['v', 'rootKeyId', 'serial', 'meshId', 'nodeId', 'nodeKey', 'notBefore', 'notAfter', 'sig'];
const LIST_KEYS = ['v', 'rootKeyId', 'issuedAt', 'serials', 'sig'];

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !HEX.test(hex)) throw new Error('invalid hex');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const encode = (lines: readonly (string | number)[]) => new TextEncoder().encode(lines.map(String).join('\n'));

/** The exact bytes each party signs. Prefixes, field order and separators are part of the protocol. */
export function canonicalCertificate(c: Omit<NodeCertificate, 'sig'>): Uint8Array {
  return encode(['afribit-mesh-node-cert/1', c.rootKeyId, c.serial, c.meshId, c.nodeId, c.nodeKey, c.notBefore, c.notAfter]);
}
export function canonicalRevocations(r: Omit<RevocationList, 'sig'>): Uint8Array {
  return encode(['afribit-mesh-revocations/1', r.rootKeyId, r.issuedAt, r.serials.join(',')]);
}
export function canonicalBeacon(b: Omit<MeshBeacon, 'sig' | 'cert' | 'revocations'>, serial: string): Uint8Array {
  return encode(['afribit-mesh-beacon/2', serial, b.meshId, b.nodeId, b.issuedAt, b.expiresAt, b.nonce, b.clientIp]);
}

function record(raw: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => own.includes(k)) ? o : null;
}

function parseCertificate(raw: unknown): NodeCertificate | null {
  const o = record(raw, CERT_KEYS);
  if (!o || o.v !== 1) return null;
  for (const k of ['rootKeyId', 'meshId', 'nodeId'] as const) if (typeof o[k] !== 'string' || !TOKEN.test(o[k] as string)) return null;
  if (typeof o.serial !== 'string' || !SERIAL.test(o.serial)) return null;
  if (typeof o.nodeKey !== 'string' || !KEY_HEX.test(o.nodeKey)) return null;
  if (!Number.isSafeInteger(o.notBefore) || !Number.isSafeInteger(o.notAfter)) return null;
  if (typeof o.sig !== 'string' || !SIG_HEX.test(o.sig)) return null;
  return o as unknown as NodeCertificate;
}

export function parseRevocationList(raw: unknown): RevocationList | null {
  const o = record(raw, LIST_KEYS);
  if (!o || o.v !== 1) return null;
  if (typeof o.rootKeyId !== 'string' || !TOKEN.test(o.rootKeyId)) return null;
  if (!Number.isSafeInteger(o.issuedAt)) return null;
  if (!Array.isArray(o.serials) || o.serials.length > MAX_REVOKED_SERIALS) return null;
  const serials = o.serials as unknown[];
  for (let i = 0; i < serials.length; i++) {
    const s = serials[i];
    // Sorted and unique, as the root signs them, so one list has one encoding.
    if (typeof s !== 'string' || !SERIAL.test(s) || (i > 0 && (serials[i - 1] as string) >= s)) return null;
  }
  if (typeof o.sig !== 'string' || !SIG_HEX.test(o.sig)) return null;
  return o as unknown as RevocationList;
}

function parseBeacon(raw: unknown): MeshBeacon | null {
  const o = record(raw, BEACON_KEYS);
  if (!o || o.v !== 2) return null;
  for (const k of ['meshId', 'nodeId'] as const) if (typeof o[k] !== 'string' || !TOKEN.test(o[k] as string)) return null;
  if (typeof o.nonce !== 'string' || !NONCE.test(o.nonce)) return null;
  if (typeof o.clientIp !== 'string' || !IPV4.test(o.clientIp)) return null;
  if (!Number.isSafeInteger(o.issuedAt) || !Number.isSafeInteger(o.expiresAt)) return null;
  if (typeof o.sig !== 'string' || !SIG_HEX.test(o.sig)) return null;
  if (!parseCertificate(o.cert) || !parseRevocationList(o.revocations)) return null;
  return o as unknown as MeshBeacon;
}

function verifies(sig: string, message: Uint8Array, publicKeyHex: string): boolean {
  try {
    return ed25519.verify(hexToBytes(sig), message, hexToBytes(publicKeyHex));
  } catch {
    return false;
  }
}

const pinnedRoot = (roots: PinnedMeshRoots, id: string) => (Object.prototype.hasOwnProperty.call(roots, id) ? roots[id] : undefined);

/** True when `list` is signed by its pinned root. */
export function revocationListValid(list: RevocationList, roots: PinnedMeshRoots): boolean {
  const pub = pinnedRoot(roots, list.rootKeyId);
  const { sig, ...unsigned } = list;
  return pub !== undefined && verifies(sig, canonicalRevocations(unsigned), pub);
}

export function verifyBeacon(
  raw: unknown,
  opts: {
    readonly expectedNonce: string;
    readonly nowMs: number;
    readonly pinnedRoots: PinnedMeshRoots;
    /**
     * This phone's address on the Wi-Fi network, or null when the OS does not report one.
     * The gateway signs the address it saw the request come from. A different address means
     * the beacon was fetched by someone else and relayed here, for example by a fake access
     * point that proxies a real gateway.
     */
    readonly expectedClientIp: string | null;
    /**
     * The newest revocation list this phone has kept, if any. An older list from a gateway
     * never replaces it, so a gateway cannot hide its own revocation behind a stale list.
     */
    readonly knownRevocations?: RevocationList | null;
  },
): BeaconResult {
  const b = parseBeacon(raw);
  if (!b) return { ok: false, reason: 'malformed' };
  const { cert } = b;

  const rootPub = pinnedRoot(opts.pinnedRoots, cert.rootKeyId);
  if (!rootPub) return { ok: false, reason: 'unknown-root' };
  const { sig: certSig, ...certUnsigned } = cert;
  if (cert.notAfter <= cert.notBefore || cert.notAfter - cert.notBefore > MAX_CERTIFICATE_LIFETIME_MS) return { ok: false, reason: 'bad-certificate' };
  if (!verifies(certSig, canonicalCertificate(certUnsigned), rootPub)) return { ok: false, reason: 'bad-certificate' };
  if (cert.meshId !== b.meshId || cert.nodeId !== b.nodeId) return { ok: false, reason: 'certificate-mismatch' };

  const { sig, cert: _cert, revocations: _list, ...unsigned } = b;
  if (!verifies(sig, canonicalBeacon(unsigned, cert.serial), cert.nodeKey)) return { ok: false, reason: 'bad-signature' };
  // Checked after the signatures so the reasons below are about an authentic beacon.
  if (b.nonce !== opts.expectedNonce) return { ok: false, reason: 'nonce-mismatch' };
  if (b.expiresAt - b.issuedAt > MAX_WINDOW_MS || b.expiresAt <= b.issuedAt) return { ok: false, reason: 'window-too-long' };
  if (b.issuedAt > opts.nowMs + MAX_SKEW_MS) return { ok: false, reason: 'not-yet-valid' };
  if (b.expiresAt <= opts.nowMs - MAX_SKEW_MS) return { ok: false, reason: 'expired' };
  if (opts.expectedClientIp === null) return { ok: false, reason: 'client-ip-unknown' };
  if (b.clientIp !== opts.expectedClientIp) return { ok: false, reason: 'client-ip-mismatch' };

  if (!revocationListValid(b.revocations, opts.pinnedRoots)) return { ok: false, reason: 'bad-revocations' };
  const known = opts.knownRevocations && revocationListValid(opts.knownRevocations, opts.pinnedRoots) ? opts.knownRevocations : null;
  const newest = known && known.issuedAt > b.revocations.issuedAt ? known : b.revocations;
  // A serial revoked in either list stays revoked; the kept list may come from another root.
  if (newest.serials.includes(cert.serial) || (known?.serials.includes(cert.serial) ?? false)) return { ok: false, reason: 'revoked' };

  if (cert.notBefore > opts.nowMs + MAX_SKEW_MS) return { ok: false, reason: 'certificate-not-yet-valid' };
  if (cert.notAfter <= opts.nowMs - MAX_SKEW_MS) return { ok: false, reason: 'certificate-expired' };
  return { ok: true, beacon: b, revocations: newest };
}

export interface JoinLink {
  readonly ticket: string;
  readonly session: string;
}

const TICKET = /^[A-Za-z0-9_-]{43}$/;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/i;
const JOIN_ORIGINS: ReadonlyArray<{ protocol: string; host: string; path: string }> = [
  { protocol: 'afribit:', host: 'connect', path: '/join' },
  { protocol: 'https:', host: 'wifi.afribit.africa', path: '/api/mesh/join' },
];

/**
 * Validates a join hand-off link. It never acts on the link: the caller must show
 * a review screen first (PRD §3.3: deep links never auto-consent).
 */
export function parseJoinLink(url: string): JoinLink | null {
  if (url.length > 512) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const path = u.pathname === '' ? '/' : u.pathname;
  const origin = JOIN_ORIGINS.find((o) => o.protocol === u.protocol && o.host === u.host && o.path === path);
  if (!origin || u.username || u.password || u.hash) return null;
  const keys = [...u.searchParams.keys()];
  if (keys.length !== 2 || !keys.includes('ticket') || !keys.includes('session')) return null;
  const ticket = u.searchParams.get('ticket') ?? '';
  const session = u.searchParams.get('session') ?? '';
  if (!TICKET.test(ticket) || !SESSION.test(session)) return null;
  return { ticket, session };
}

export interface AppJoinResponse {
  readonly deviceKey: string;
  readonly grantId: string | null;
  readonly restored: boolean;
}

const DEVICE_KEY = /^[A-Za-z0-9_-]{43}$/;
const GRANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APP_JOIN_KEYS = ['deviceKey', 'grantId', 'restored'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Validates the mesh service's app-join answer. The device key in it is the credential the
 * shell keeps and presents on later mesh calls, so every field is checked exactly here: a
 * caller must never store a value this function did not approve.
 */
export function parseAppJoinResponse(raw: unknown): AppJoinResponse | null {
  if (!isRecord(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length !== APP_JOIN_KEYS.length || !APP_JOIN_KEYS.every((k) => keys.includes(k))) return null;
  const { deviceKey, grantId, restored } = raw;
  if (typeof deviceKey !== 'string' || !DEVICE_KEY.test(deviceKey)) return null;
  if (grantId !== null && (typeof grantId !== 'string' || !GRANT_ID.test(grantId))) return null;
  if (typeof restored !== 'boolean') return null;
  return { deviceKey, grantId, restored };
}
