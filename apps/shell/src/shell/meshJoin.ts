import { AfribitNetwork } from '../../modules/afribit-network';
import { loadMeshCredentials, saveMeshCredentials } from './meshCredentials';
import { START_MAX_BYTES, START_TIMEOUT_MS, joinMeshFromApp, redeemMeshJoin, type MeshJoinDeps, type MeshJoinResult } from './meshJoinCore';
import type { JoinLink } from '@afribit/kernel';

async function timed<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await run(ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * On Android the ticket request is bound to the Wi-Fi network (the Mesh often has no uplink and
 * Android then routes over mobile data) and never follows a redirect, so an older controller's
 * browser redirect cannot spend the ticket. Elsewhere, plain fetch.
 */
async function getStart(url: string): Promise<{ status: number; body: string } | null> {
  if (AfribitNetwork) {
    try {
      const r = await AfribitNetwork.wifiGet(url, START_TIMEOUT_MS, START_MAX_BYTES);
      if (!r.unsupported) return r.tooLarge ? { status: r.status, body: '' } : { status: r.status, body: r.body };
    } catch {
      return null;
    }
  }
  try {
    return await timed(START_TIMEOUT_MS, async (signal) => {
      const r = await fetch(url, { signal, headers: { Accept: 'application/json' } });
      const body = await r.text();
      return { status: r.redirected ? 0 : r.status, body: body.length > START_MAX_BYTES ? '' : body };
    });
  } catch {
    return null;
  }
}

async function postJoin(url: string, body: unknown): Promise<{ status: number; json: unknown } | null> {
  try {
    return await timed(10_000, async (signal) => {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
      return { status: r.status, json: await r.json().catch(() => null) };
    });
  } catch {
    return null;
  }
}

const deps: MeshJoinDeps = { getStart, postJoin, loadCredentials: loadMeshCredentials, saveCredentials: saveMeshCredentials };

export const joinMesh = (): Promise<MeshJoinResult> => joinMeshFromApp(deps);
export const redeemJoinLink = (link: JoinLink): Promise<MeshJoinResult> => redeemMeshJoin(link, deps);
export type { MeshJoinResult };
