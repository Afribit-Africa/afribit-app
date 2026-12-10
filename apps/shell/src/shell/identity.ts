import './cryptoGlobal';
import { assertAllowedRequest, hexToBytes, nip98Event, nip98EventId, nip98Header, npubFromPublicKey, nsecFromSecretKey, secretKeyFromNsec, type Nip98Tag } from '@afribit/kernel';
import { schnorr } from '@noble/curves/secp256k1.js';
import { getRandomBytes, randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { CHAT_GATE_ORIGINS } from './chatOrigins';
import { fetchMeshProof } from './connectivity';
import { MEMBER_AUTH_PATHS, MEMBER_SIGNING } from './memberOrigins';
import { RAMP_ORIGIN, RAMP_PATHS } from './rampOrigins';

/**
 * The shell owns the device Nostr key (S-09). It is created once, kept in the
 * OS keychain under a shell-only service, and never leaves the shell: features
 * only ever receive the npub through the broker's profile.read.
 *
 * The secret is never logged, never sent through the broker, and only one function
 * here returns it: `revealIdentityBackup`, for the shell's own backup screen.
 */
const SECRET_KEY = 'nostr.secret.v1';
const HEX32 = /^[0-9a-f]{64}$/;
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: 'afribit.shell.identity',
  requireAuthentication: false,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** Why the device key could not be produced. */
export type IdentityFailure = 'unavailable' | 'corrupt';

export type IdentityResult =
  | { readonly ok: true; readonly npub: string }
  | { readonly ok: false; readonly reason: IdentityFailure };

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** BIP-340 x-only public key (hex). Throws if the secret is not a valid secp256k1 scalar. */
function publicKeyHex(secret: Uint8Array): string {
  return toHex(schnorr.getPublicKey(secret));
}

function createSecret(): Uint8Array | null {
  // A random 32-byte draw is a valid scalar except with negligible probability;
  // redraw rather than let a bad draw abort setup.
  for (let attempt = 0; attempt < 16; attempt++) {
    const secret = getRandomBytes(32);
    try {
      schnorr.getPublicKey(secret);
      return secret;
    } catch {
      // Not a valid scalar; draw fresh randomness.
    }
  }
  return null;
}

/** npub for a stored secret, or null when it is not 32 bytes of valid hex / a valid scalar. */
function npubFromStoredSecret(hex: string): string | null {
  if (!HEX32.test(hex)) return null;
  try {
    return npubFromPublicKey(publicKeyHex(hexToBytes(hex)));
  } catch {
    return null;
  }
}

async function createIdentity(): Promise<IdentityResult> {
  let stored: string | null;
  try {
    stored = await SecureStore.getItemAsync(SECRET_KEY, OPTIONS);
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  if (stored !== null) {
    const npub = npubFromStoredSecret(stored);
    return npub ? { ok: true, npub } : { ok: false, reason: 'corrupt' };
  }
  const secret = createSecret();
  if (!secret) return { ok: false, reason: 'unavailable' };
  const npub = npubFromPublicKey(publicKeyHex(secret));
  try {
    await SecureStore.setItemAsync(SECRET_KEY, toHex(secret), OPTIONS);
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  return { ok: true, npub };
}

let inFlight: Promise<IdentityResult> | null = null;

/**
 * Creates the device key once (idempotent) and returns the npub, or a typed
 * failure: 'unavailable' when the keychain could not be read or written,
 * 'corrupt' when the stored secret is not a valid secp256k1 scalar.
 *
 * Overlapping callers (a double tap on Finish, the boot effect racing
 * onboarding) share one run. Without that, both read an empty keychain, each
 * generates a different secret and the later write orphans the earlier npub.
 * The promise is cleared once it settles so a later call re-reads storage.
 */
export function ensureIdentity(): Promise<IdentityResult> {
  if (inFlight === null) {
    inFlight = createIdentity().finally(() => { inFlight = null; });
  }
  return inFlight;
}

/**
 * The device key as an `nsec`, for the Profile → Recovery key screen ONLY. That screen asks for the
 * device lock first, blocks screen capture while it is shown, and drops the value when the app
 * leaves the foreground. Nothing else may call this: features never see the secret (S-09).
 */
export async function revealIdentityBackup(): Promise<string> {
  const stored = await SecureStore.getItemAsync(SECRET_KEY, OPTIONS);
  if (stored === null) throw new Error('identity is not set up');
  if (npubFromStoredSecret(stored) === null) throw new Error('identity key is corrupt');
  return nsecFromSecretKey(stored);
}

export type RestoreResult = IdentityResult | { readonly ok: false; readonly reason: 'invalid' };

/**
 * "I already have an identity": replaces the device key with one the person typed back from an
 * earlier backup. Onboarding only: the caller must refuse once setup is complete, since anything
 * signed up with the old key (Chat, Fund, the ramp) would stop recognising this phone.
 */
export async function restoreIdentity(input: string): Promise<RestoreResult> {
  const hex = secretKeyFromNsec(input);
  const npub = hex === null ? null : npubFromStoredSecret(hex);
  if (hex === null || npub === null) return { ok: false, reason: 'invalid' };
  // A key being created right now must land first, or it would overwrite the restored one.
  if (inFlight !== null) await inFlight.catch(() => undefined);
  try {
    await SecureStore.setItemAsync(SECRET_KEY, hex, OPTIONS);
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  return { ok: true, npub };
}

/** Deletes the device key ("Reset setup"). */
export async function resetIdentity(): Promise<void> {
  await SecureStore.deleteItemAsync(SECRET_KEY, OPTIONS);
}

/** Short display form: `npub1abcd…wxyz`. */
export function shortNpub(npub: string): string {
  return `${npub.slice(0, 9)}…${npub.slice(-4)}`;
}

/**
 * The allow-list each feature may sign against. A feature outside this map gets no signature.
 * `wallet` is signed only by the shell's own ramp client, never through the broker.
 */
const SIGNING_ORIGINS: Readonly<Record<string, readonly string[]>> = { chat: CHAT_GATE_ORIGINS, wallet: [RAMP_ORIGIN], ...MEMBER_SIGNING };
const SIGNING_PATHS: Readonly<Record<string, readonly string[]>> = { wallet: RAMP_PATHS, ...MEMBER_AUTH_PATHS };

/**
 * Thrown when Chat cannot get a mesh proof. The gate refuses every signed request
 * without the `afribit.mesh` tag, so the caller must fail the request, not send it.
 */
export class MeshProofUnavailableError extends Error {
  constructor() {
    super('not on the mesh');
    this.name = 'MeshProofUnavailableError';
  }
}

/**
 * The `afribit.mesh` tag for one Chat request: a fresh proof from the controller,
 * fetched per request so its nonce is new, or a typed refusal off the mesh.
 */
async function meshProofTag(pubkey: string): Promise<readonly Nip98Tag[]> {
  const proof = await fetchMeshProof(pubkey);
  if (proof === null) throw new MeshProofUnavailableError();
  return [['afribit.mesh', JSON.stringify(proof)]];
}

/** A request to sign. `bodySha256` is the lowercase-hex SHA-256 of the JSON body. */
export interface AuthorizeRequest {
  readonly method: 'POST';
  readonly url: string;
  readonly bodySha256: string;
  /** Exact origins the caller allows. The feature's registered policy caps them. */
  readonly allowedOrigins: readonly string[];
}

/**
 * Signs one request as this identity and returns only the `Authorization` header (CR-3).
 * The key is read and used here and is never returned, logged or put in state, so the caller
 * only ever sees the header. The origin is checked against the caller's allow-list, capped by
 * the feature's own policy, before any signing happens.
 *
 * Chat requests also carry a fresh `afribit.mesh` proof from the mesh controller (CR-3b),
 * bound into the signed event before its id is computed. Off the mesh there is no proof and
 * the request is refused.
 *
 * Throws when the feature has no policy, the origin is not allowed, the key is missing or
 * corrupt, or Chat has no proof: the caller must fail the request rather than send it unsigned.
 */
export async function authorizeRequest(featureId: string, request: AuthorizeRequest): Promise<string> {
  const policy = SIGNING_ORIGINS[featureId];
  if (!policy) throw new Error(`identity signing is not enabled for feature ${featureId}`);
  assertAllowedRequest(request.url, request.allowedOrigins.filter((origin) => policy.includes(origin)));

  if (featureId !== 'chat') {
    const url = new URL(request.url);
    if (url.search || !SIGNING_PATHS[featureId]?.includes(url.pathname)) throw new Error('identity endpoint is not allowed');
  }

  const stored = await SecureStore.getItemAsync(SECRET_KEY, OPTIONS);
  if (stored === null) throw new Error('identity is not set up');
  if (!HEX32.test(stored)) throw new Error('identity key is corrupt');
  const secret = hexToBytes(stored);

  const pubkey = publicKeyHex(secret);
  const extraTags: readonly Nip98Tag[] = featureId === 'chat' ? await meshProofTag(pubkey) : [['nonce', randomUUID()]];
  const event = nip98Event({ url: request.url, method: request.method, bodySha256: request.bodySha256, createdAt: Math.floor(Date.now() / 1000) }, extraTags);
  const id = nip98EventId(event, pubkey);
  const sig = toHex(schnorr.sign(hexToBytes(id), secret));
  return nip98Header({ ...event, id, pubkey, sig });
}
