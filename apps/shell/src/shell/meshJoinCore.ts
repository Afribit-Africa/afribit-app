import { parseAppJoinResponse, parseJoinLink, type JoinLink } from '@afribit/kernel';

/**
 * Joining Afribit Mesh from the app itself (no browser, no captive page).
 *
 * 1. On the Mesh Wi-Fi, the app asks the mesh controller for a one-use ticket:
 *    `GET https://mesh-core.afribit.africa/start?view=app` answers `{ ticket, session }`.
 *    The controller hands it out only to a guest device the router can see, so the ticket
 *    proves this phone is on the Mesh. It never answers off the Mesh.
 * 2. The app redeems it at the mesh service's app endpoint, which returns this phone's
 *    device key, and keeps the session and key in the keychain.
 *
 * The captive page's `afribit://connect/join` link uses step 2 only.
 */
export const MESH_APP_START_URL = 'https://mesh-core.afribit.africa/start?view=app';
export const MESH_APP_JOIN_URL = 'https://wifi.afribit.africa/api/mesh/app/join';

/** The router and the mesh service can each take a few seconds. */
export const START_TIMEOUT_MS = 15_000;
export const START_MAX_BYTES = 1024;
const MAX_ERROR_CHARS = 200;

export type MeshJoinResult =
  | { readonly kind: 'joined' }
  | { readonly kind: 'restored' }
  /** The mesh service refused; `error` is its own words when it sent any. */
  | { readonly kind: 'denied'; readonly error: string | null }
  /** The controller did not answer as a Mesh: not on the Mesh Wi-Fi, or it is busy. */
  | { readonly kind: 'not-on-mesh' }
  /** Something answered that we cannot read, or the network failed: try again later. */
  | { readonly kind: 'not-ready' };

export interface StoredMeshCredentials {
  readonly session: string;
  readonly deviceKey: string;
}

export interface MeshJoinDeps {
  /** GET over the Wi-Fi network. Null when the request failed. */
  readonly getStart: (url: string) => Promise<{ readonly status: number; readonly body: string } | null>;
  /** POST JSON; `json` is the parsed body or null. Null when the request failed. */
  readonly postJoin: (url: string, body: unknown) => Promise<{ readonly status: number; readonly json: unknown } | null>;
  readonly loadCredentials: () => Promise<StoredMeshCredentials | null>;
  readonly saveCredentials: (c: StoredMeshCredentials) => Promise<void>;
}

/** The controller's `{ ticket, session }`, checked with the same rules as the captive link. */
export function parseStartTicket(body: string): JoinLink | null {
  if (body.length > START_MAX_BYTES) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(body) as unknown;
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length !== 2 || !keys.includes('ticket') || !keys.includes('session')) return null;
  const { ticket, session } = raw as Record<string, unknown>;
  if (typeof ticket !== 'string' || typeof session !== 'string') return null;
  return parseJoinLink(`afribit://connect/join?ticket=${encodeURIComponent(ticket)}&session=${encodeURIComponent(session)}`);
}

function serverError(json: unknown): string | null {
  if (typeof json !== 'object' || json === null) return null;
  const error = (json as Record<string, unknown>).error;
  return typeof error === 'string' && error.trim() ? error.trim().slice(0, MAX_ERROR_CHARS) : null;
}

/** Redeems a ticket and keeps the credentials. A success we cannot read is never stored. */
export async function redeemMeshJoin(link: JoinLink, deps: MeshJoinDeps): Promise<MeshJoinResult> {
  const stored = await deps.loadCredentials().catch(() => null);
  const body: { ticket: string; session: string; deviceKey?: string } = { ticket: link.ticket, session: link.session };
  // A phone that joined before keeps its device key, so its passes follow it.
  if (stored) body.deviceKey = stored.deviceKey;
  const r = await deps.postJoin(MESH_APP_JOIN_URL, body);
  if (!r) return { kind: 'not-ready' };
  if (r.status >= 200 && r.status < 300) {
    const joined = parseAppJoinResponse(r.json);
    if (!joined) return { kind: 'not-ready' };
    await deps.saveCredentials({ session: link.session, deviceKey: joined.deviceKey });
    return joined.restored || joined.grantId !== null ? { kind: 'restored' } : { kind: 'joined' };
  }
  if (r.status === 400 || r.status === 403) return { kind: 'denied', error: serverError(r.json) };
  return { kind: 'not-ready' };
}

/** Steps 1 and 2 together: what the Connect screen's "Join Mesh" button runs. */
export async function joinMeshFromApp(deps: MeshJoinDeps): Promise<MeshJoinResult> {
  const start = await deps.getStart(MESH_APP_START_URL);
  if (!start) return { kind: 'not-on-mesh' };
  // 403: not a guest on this Mesh. 404 / 0: the public name off the Mesh, or no Wi-Fi.
  if (start.status === 403 || start.status === 404 || start.status === 0) return { kind: 'not-on-mesh' };
  if (start.status !== 200) return { kind: 'not-ready' };
  const link = parseStartTicket(start.body);
  if (!link) return { kind: 'not-ready' };
  return redeemMeshJoin(link, deps);
}
