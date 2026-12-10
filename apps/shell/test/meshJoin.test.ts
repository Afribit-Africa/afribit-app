import { describe, expect, it } from 'vitest';
import { MESH_APP_JOIN_URL, MESH_APP_START_URL, joinMeshFromApp, parseStartTicket, type MeshJoinDeps, type StoredMeshCredentials } from '../src/shell/meshJoinCore';

const ticket = 'T'.repeat(43);
const session = `0f8fad5b-d9cb-469f-a165-70867728950e.${'s'.repeat(43)}`;
const deviceKey = 'K'.repeat(43);

function deps(opts: {
  start?: { status: number; body: string } | null;
  join?: { status: number; json: unknown } | null;
  stored?: StoredMeshCredentials | null;
}) {
  const calls: { start: string[]; join: Array<{ url: string; body: unknown }>; saved: StoredMeshCredentials[] } = { start: [], join: [], saved: [] };
  const d: MeshJoinDeps = {
    getStart: async (url) => { calls.start.push(url); return opts.start === undefined ? { status: 200, body: JSON.stringify({ ticket, session }) } : opts.start; },
    postJoin: async (url, body) => { calls.join.push({ url, body }); return opts.join === undefined ? { status: 200, json: { deviceKey, grantId: null, restored: false } } : opts.join; },
    loadCredentials: async () => opts.stored ?? null,
    saveCredentials: async (c) => { calls.saved.push(c); },
  };
  return { d, calls };
}

describe('parseStartTicket', () => {
  it('accepts exactly a ticket and a session in the captive-link format', () => {
    expect(parseStartTicket(JSON.stringify({ ticket, session }))).toEqual({ ticket, session });
  });
  it('refuses extra fields, wrong shapes, HTML and oversized bodies', () => {
    for (const body of [
      JSON.stringify({ ticket, session, extra: 1 }),
      JSON.stringify({ ticket: 'short', session }),
      JSON.stringify({ ticket, session: 'not-a-session' }),
      JSON.stringify([ticket, session]),
      '<html>Welcome to Mesh</html>',
      JSON.stringify({ ticket, session }) + ' '.repeat(1100),
    ]) expect(parseStartTicket(body)).toBeNull();
  });
});

describe('joinMeshFromApp', () => {
  it('asks the controller for a ticket, redeems it, and keeps the session and device key', async () => {
    const { d, calls } = deps({});
    expect(await joinMeshFromApp(d)).toEqual({ kind: 'joined' });
    expect(calls.start).toEqual([MESH_APP_START_URL]);
    expect(calls.join).toEqual([{ url: MESH_APP_JOIN_URL, body: { ticket, session } }]);
    expect(calls.saved).toEqual([{ session, deviceKey }]);
  });

  it('sends the device key it already has, so a bought pass follows the phone', async () => {
    const { d, calls } = deps({ stored: { session, deviceKey: 'D'.repeat(43) }, join: { status: 200, json: { deviceKey: 'D'.repeat(43), grantId: '0f8fad5b-d9cb-469f-a165-70867728950e', restored: true } } });
    expect(await joinMeshFromApp(d)).toEqual({ kind: 'restored' });
    expect((calls.join[0]!.body as { deviceKey?: string }).deviceKey).toBe('D'.repeat(43));
  });

  it('says "not on the Mesh" when the controller does not answer as one', async () => {
    for (const start of [null, { status: 0, body: '' }, { status: 403, body: 'Join Mesh Wi-Fi to continue' }, { status: 404, body: '' }]) {
      const { d, calls } = deps({ start });
      expect(await joinMeshFromApp(d)).toEqual({ kind: 'not-on-mesh' });
      expect(calls.join).toEqual([]);
    }
  });

  it('never redeems an unreadable answer, and never stores an unreadable success', async () => {
    const redirect = deps({ start: { status: 302, body: '' } });
    expect(await joinMeshFromApp(redirect.d)).toEqual({ kind: 'not-ready' });
    expect(redirect.calls.join).toEqual([]);
    const html = deps({ start: { status: 200, body: '<html></html>' } });
    expect(await joinMeshFromApp(html.d)).toEqual({ kind: 'not-ready' });
    const odd = deps({ join: { status: 200, json: { deviceKey: 'short' } } });
    expect(await joinMeshFromApp(odd.d)).toEqual({ kind: 'not-ready' });
    expect(odd.calls.saved).toEqual([]);
  });

  it('passes on the mesh service refusal in its own words', async () => {
    const { d } = deps({ join: { status: 403, json: { error: 'Reconnect to Mesh Wi-Fi, then try again.' } } });
    expect(await joinMeshFromApp(d)).toEqual({ kind: 'denied', error: 'Reconnect to Mesh Wi-Fi, then try again.' });
    const busy = deps({ join: { status: 503, json: null } });
    expect(await joinMeshFromApp(busy.d)).toEqual({ kind: 'not-ready' });
  });
});
