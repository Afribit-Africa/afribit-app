/**
 * Why a phone on Afribit Mesh Wi-Fi can fail to find the mesh: the router points the mesh
 * names at its local server, but a phone set to a Private DNS hostname (or running a VPN)
 * asks someone else, gets the public answer, and never reaches the mesh. Android does not
 * let an app change either setting, so the shell names the cause and opens the right
 * Settings screen. This file is the pure decision; the probe lives in connectivity.ts.
 */

/** What the native check reports. See modules/afribit-network. */
export interface MeshDnsObservation {
  readonly onWifi: boolean;
  readonly privateDnsHost?: string | null;
  readonly vpn: boolean;
  readonly wifiAnswer: readonly string[];
  readonly systemAnswer: readonly string[];
  readonly unsupported?: boolean;
}

export type MeshDnsFixKind = 'private-dns' | 'vpn';

export interface MeshDnsFix {
  readonly kind: MeshDnsFixKind;
  /** Android Build.MANUFACTURER, used only to word where the setting lives. */
  readonly manufacturer: string;
}

/** RFC 1918 and carrier-grade NAT space: where a mesh router keeps its local server. */
const LOCAL_IPV4 = /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.\d+\.\d+$/;

/**
 * The fix to suggest, or null. Only when this Wi-Fi's own DNS points the mesh name at a
 * local server (so this is a mesh), and the phone's normal lookup does not get that answer,
 * and a cause the person can switch off is present. A home Wi-Fi never triggers it: its
 * DNS gives the public answer.
 */
export function meshDnsAdvice(c: MeshDnsObservation | null): MeshDnsFixKind | null {
  if (!c || c.unsupported || !c.onWifi) return null;
  const local = c.wifiAnswer.filter((ip) => LOCAL_IPV4.test(ip));
  if (local.length === 0) return null;
  if (c.systemAnswer.some((ip) => local.includes(ip))) return null;
  if (typeof c.privateDnsHost === 'string' && c.privateDnsHost.length > 0) return 'private-dns';
  if (c.vpn) return 'vpn';
  return null;
}

export type SettingsPath = 'xiaomi' | 'samsung' | 'generic';

/** Which wording of the Settings path fits this phone. */
export function settingsPathFor(manufacturer: string): SettingsPath {
  const m = manufacturer.toLowerCase();
  if (/xiaomi|redmi|poco/.test(m)) return 'xiaomi';
  if (m.includes('samsung')) return 'samsung';
  return 'generic';
}
