/// <reference types="node" />
import { schnorr } from '@noble/curves/secp256k1.js';
import { hexToBytes, nip98Event, nip98EventId, type SignedNip98Event } from '@afribit/kernel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticate, type AuthConfig } from '../../../services/chat-gate/src/auth';
import vector from '../../../services/chat-gate/test/fixtures/mesh-chat-proof-vector.json';

// CR-3b end to end: the key of `03`×32 signs a Chat request with the mesh proof the
// controller signs, and without a proof the request is refused before any signature is
// produced. The gate's own authenticate() verifies the result, so both sides of the
// contract are exercised here.

const { getItemAsync, SECRET } = vi.hoisted(() => ({ getItemAsync: vi.fn(), SECRET: '03'.repeat(32) }));
vi.mock('expo-secure-store', () => ({ getItemAsync, setItemAsync: vi.fn(), deleteItemAsync: vi.fn(), WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'when-unlocked-this-device-only' }));
vi.mock('expo-crypto', () => ({ getRandomBytes: () => new Uint8Array(32) }));
vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));

import { MeshProofUnavailableError, authorizeRequest } from '../src/shell/identity';

const ORIGIN = 'https://mesh-core.afribit.africa';
const URL = `${ORIGIN}/v1/session`;
const PAYLOAD = '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a';
const OTHER = 'a'.repeat(64);
const args = { method: 'POST' as const, url: URL, bodySha256: PAYLOAD, allowedOrigins: [`${ORIGIN}/v1/`] };
const gateConfig: AuthConfig = {
  publicOrigin: ORIGIN,
  identityPepper: 'ab'.repeat(32),
  meshKeys: vector.gateKeys,
  allowedMeshes: [vector.proof.meshId],
};

const proofResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const decode = (header: string): SignedNip98Event => JSON.parse(atob(header.slice('Nostr '.length))) as SignedNip98Event;

describe('authorizeRequest with the mesh proof', () => {
  beforeEach(() => {
    getItemAsync.mockResolvedValue(SECRET);
    vi.spyOn(Date, 'now').mockReturnValue((vector.proof.issuedAt + 10) * 1000);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('attaches the fresh proof as an afribit.mesh tag inside the signed event', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => proofResponse(vector.proof)));
    const event = decode(await authorizeRequest('chat', args));
    expect(event.tags).toEqual([
      ['u', URL],
      ['method', 'POST'],
      ['payload', PAYLOAD],
      ['afribit.mesh', JSON.stringify(vector.proof)],
    ]);
    expect(event.pubkey).toBe(vector.proof.subjectPubkey);
    expect(event.created_at).toBe(vector.proof.issuedAt + 10);
  });

  it('binds the proof into the event id and the signature', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => proofResponse(vector.proof)));
    const event = decode(await authorizeRequest('chat', args));
    const unsigned = { kind: event.kind, content: event.content, created_at: event.created_at, tags: event.tags };
    expect(event.id).toBe(nip98EventId(unsigned, event.pubkey));
    expect(schnorr.verify(hexToBytes(event.sig), hexToBytes(event.id), hexToBytes(event.pubkey))).toBe(true);
    const withoutProof = nip98Event({ url: URL, method: 'POST', bodySha256: PAYLOAD, createdAt: event.created_at });
    expect(nip98EventId(withoutProof, event.pubkey)).not.toBe(event.id);
  });

  it('the gate accepts the request signed with the proof', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => proofResponse(vector.proof)));
    const header = await authorizeRequest('chat', args);
    const principal = authenticate(gateConfig, header, 'POST', '/v1/session', Buffer.from('{}'), vector.proof.issuedAt + 10);
    expect(principal.meshId).toBe(vector.proof.meshId);
    expect(principal.nodeId).toBe(vector.proof.nodeId);
    expect(principal.replayKeys).toContain(`mesh:${vector.proof.keyId}:${vector.proof.nonce}`);
  });

  it('refuses the request when there is no proof', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403 })));
    await expect(authorizeRequest('chat', args)).rejects.toBeInstanceOf(MeshProofUnavailableError);
  });

  it('refuses a proof issued to another identity', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => proofResponse({ ...vector.proof, subjectPubkey: OTHER })));
    await expect(authorizeRequest('chat', args)).rejects.toBeInstanceOf(MeshProofUnavailableError);
  });

  it('does not fetch a proof for a feature that is not chat', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(authorizeRequest('diagnostics', args)).rejects.toThrow('identity signing is not enabled for feature diagnostics');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
