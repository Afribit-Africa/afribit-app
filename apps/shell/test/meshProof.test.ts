import { afterEach, describe, expect, it, vi } from 'vitest';
import vector from '../../../services/chat-gate/test/fixtures/mesh-chat-proof-vector.json';
import { MESH_PROOF_URL, fetchMeshProof } from '../src/shell/connectivity';

// CR-3b: the app fetches the proof the mesh controller signs and checks its shape
// only; the Chat gate checks the signature. The vector is the same one the gate
// accepts, so a proof that works here is a proof the gate would sign off on.

vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('expo-crypto', () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));

const SUBJECT = vector.proof.subjectPubkey;
const OTHER = 'a'.repeat(64);
const proof = () => ({ ...vector.proof });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function serve(body: unknown, status = 200): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => json(body, status));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchMeshProof', () => {
  it('fetches the proof for this identity from the controller', async () => {
    const fetchMock = serve(vector.proof);
    expect(await fetchMeshProof(SUBJECT)).toEqual(vector.proof);
    expect(fetchMock).toHaveBeenCalledWith(`${MESH_PROOF_URL}?feature=chat&subject=${SUBJECT}`, expect.anything());
  });

  it.each([
    ['refused off the mesh', () => new Response('', { status: 403 })],
    ['not JSON', () => new Response('not json', { status: 200 })],
    ['an empty body', () => new Response('', { status: 200 })],
  ])('returns null when the controller answers with %s', async (_label, answer) => {
    vi.stubGlobal('fetch', vi.fn(async () => answer()));
    expect(await fetchMeshProof(SUBJECT)).toBeNull();
  });

  it('returns null for a proof issued to another identity', async () => {
    serve({ ...proof(), subjectPubkey: OTHER });
    expect(await fetchMeshProof(SUBJECT)).toBeNull();
  });

  it.each([
    ['v is not 1', { v: 2 }],
    ['featureId is not chat', { featureId: 'wallet' }],
    ['the window is zero', { expiresAt: vector.proof.issuedAt }],
    ['the window is over a minute', { expiresAt: vector.proof.issuedAt + 61 }],
    ['issuedAt is not an integer', { issuedAt: vector.proof.issuedAt + 0.5 }],
    ['the nonce is too short', { nonce: 'short' }],
    ['the nonce has illegal characters', { nonce: 'x'.repeat(22) + '!' }],
    ['the signature is not 86 chars', { sig: 'a'.repeat(85) }],
    ['the signature has illegal characters', { sig: 'a'.repeat(85) + '!' }],
    ['meshId is missing', { meshId: undefined }],
  ])('returns null when %s', async (_label, override) => {
    serve({ ...proof(), ...override });
    expect(await fetchMeshProof(SUBJECT)).toBeNull();
  });

  it('returns null for an oversized body before parsing it', async () => {
    serve('x'.repeat(2049));
    expect(await fetchMeshProof(SUBJECT)).toBeNull();
  });

  it('returns null for a subject that is not this identity\'s pubkey', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchMeshProof('not-hex')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
