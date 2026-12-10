import type { Probes } from '@afribit/kernel';

type Beacon = Probes['meshBeacon'];

/** Misses in a row, on the same network, before a verified Mesh is shown as gone. */
export const MESH_MISSES_TO_DROP = 2;

/** Quiet re-checks after a fresh check finds no beacon on Wi-Fi (ms after the previous one). */
export const MESH_FOLLOW_UP_MS = [2_000, 3_000] as const;

export interface MeshHold {
  readonly beacon: Beacon;
  readonly misses: number;
}

/**
 * Smooths over one lost beacon reply. A busy gateway or a phone waking its Wi-Fi radio can miss
 * a single 3-second reply, and dropping "On Afribit Mesh" for that made the status flicker.
 *
 * Only a verified Mesh is held, only on the same network (the caller passes `previous: 'absent'`
 * after the network changes or Wi-Fi is gone), and only for one miss. The caller re-checks
 * within seconds, so a Mesh that really is gone drops almost at once. A beacon that answers
 * but fails verification is never smoothed over.
 */
export function holdMeshBeacon(previous: Beacon, probed: Beacon, misses: number): MeshHold {
  if (probed !== 'absent') return { beacon: probed, misses: 0 };
  if (previous === 'verified' && misses + 1 < MESH_MISSES_TO_DROP) return { beacon: 'verified', misses: misses + 1 };
  return { beacon: 'absent', misses: 0 };
}

/**
 * What identifies the network the phone is on, from a NetInfo state. Signal strength, link speed
 * and frequency are left out: Android reports them in every update, and counting each update as
 * a new network cleared the router attestation and re-checked the Mesh over and over.
 */
export function networkIdentity(state: { type: string; isConnected?: boolean | null; details?: unknown }): string {
  const d = (state.details ?? {}) as Record<string, unknown>;
  const fields = ['ssid', 'bssid', 'ipAddress', 'subnet', 'carrier', 'cellularGeneration'].map((k) => (typeof d[k] === 'string' ? d[k] : ''));
  return [state.type, state.isConnected === false ? 'down' : 'up', ...fields].join('|');
}
