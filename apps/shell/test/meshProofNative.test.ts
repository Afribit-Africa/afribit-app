import { afterEach, describe, expect, it, vi } from 'vitest';
import vector from '../../../services/chat-gate/test/fixtures/mesh-chat-proof-vector.json';

// On a device the proof request must leave on the Wi-Fi network; when the native
// module is present the shell uses it, and falls back to fetch only where there is
// no binding (iOS).

const { wifiGet } = vi.hoisted(() => ({ wifiGet: vi.fn() }));
vi.mock('expo', () => ({ requireOptionalNativeModule: (name: string) => (name === 'AfribitNetwork' ? { wifiGet } : null) }));
vi.mock('expo-crypto', () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));

import { MESH_PROOF_URL, fetchMeshProof } from '../src/shell/connectivity';

const SUBJECT = vector.proof.subjectPubkey;
const url = `${MESH_PROOF_URL}?feature=chat&subject=${SUBJECT}`;

afterEach(() => {
  wifiGet.mockReset();
  vi.unstubAllGlobals();
});

describe('fetchMeshProof on Android', () => {
  it('asks the Wi-Fi-bound native request for the proof', async () => {
    wifiGet.mockResolvedValue({ status: 200, body: JSON.stringify(vector.proof), unsupported: false, tooLarge: false });
    expect(await fetchMeshProof(SUBJECT)).toEqual(vector.proof);
    expect(wifiGet).toHaveBeenCalledWith(url, 3000, 2048);
  });

  it('returns null when the controller refuses on the Wi-Fi request', async () => {
    wifiGet.mockResolvedValue({ status: 403, body: '', unsupported: false, tooLarge: false });
    expect(await fetchMeshProof(SUBJECT)).toBeNull();
  });

  it('falls back to fetch when the native module is unsupported (iOS)', async () => {
    wifiGet.mockResolvedValue({ status: 0, body: '', unsupported: true, tooLarge: false });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(vector.proof), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchMeshProof(SUBJECT)).toEqual(vector.proof);
    expect(fetchMock).toHaveBeenCalledWith(url, expect.anything());
  });
});
