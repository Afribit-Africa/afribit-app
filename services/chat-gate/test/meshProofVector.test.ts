import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { authenticate, GateError, sha256, type AuthConfig } from '../src/auth.ts';

// The proof the mesh controller signs (CR-3b), copied from the mesh repo's
// tests/fixtures/mesh-chat-proof-vector.json. Its subject is the Nostr key of the secret
// 03 x 32, so this test can sign the request around it. If either side changes the proof
// format, this test or the mesh repo's fails.
const vector = JSON.parse(readFileSync(new URL('./fixtures/mesh-chat-proof-vector.json', import.meta.url), 'utf8'));
const secret = Uint8Array.from(Buffer.from('03'.repeat(32), 'hex'));
const now: number = vector.proof.issuedAt + 10;
const config: AuthConfig = {
  publicOrigin: 'https://chat-gate.mesh.test', identityPepper: 'ab'.repeat(32),
  meshKeys: vector.gateKeys, allowedMeshes: [vector.proof.meshId],
};

function header(proof: unknown, at = now): string {
  const tags = [['u', `${config.publicOrigin}/v1/session`], ['method', 'POST'], ['payload', sha256('{}')], ['afribit.mesh', JSON.stringify(proof)]];
  const event = finalizeEvent({ kind: 27235, content: '', created_at: at, tags }, secret);
  return `Nostr ${Buffer.from(JSON.stringify(event)).toString('base64')}`;
}

function refusal(auth: string, at = now, cfg = config): string {
  try { authenticate(cfg, auth, 'POST', '/v1/session', Buffer.from('{}'), at); return 'accepted'; }
  catch (error) { return error instanceof GateError ? error.code : 'unexpected'; }
}

test('the gate accepts the proof the mesh controller signs', () => {
  assert.equal(getPublicKey(secret), vector.proof.subjectPubkey);
  const principal = authenticate(config, header(vector.proof), 'POST', '/v1/session', Buffer.from('{}'), now);
  assert.equal(principal.meshId, 'afribit-kibera');
  assert.equal(principal.nodeId, 'KM-LAB-001');
  assert.ok(principal.replayKeys.includes(`mesh:${vector.proof.keyId}:${vector.proof.nonce}`));
});

test('the gate refuses that proof tampered, expired or from a gateway it does not list', () => {
  assert.equal(refusal(header({ ...vector.proof, nonce: 'proof-nonce-0123456789ac' })), 'invalid_mesh_signature');
  assert.equal(refusal(header({ ...vector.proof, nodeId: 'KM-LAB-002' })), 'untrusted_mesh');
  const late = vector.proof.expiresAt + 1;
  assert.equal(refusal(header(vector.proof, late), late), 'mesh_proof_expired');
  assert.equal(refusal(header(vector.proof), now, { ...config, meshKeys: {} }), 'untrusted_mesh');
});
