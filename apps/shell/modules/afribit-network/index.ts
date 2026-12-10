import { requireOptionalNativeModule } from 'expo';

export interface WifiGetResult {
  /** HTTP status, or 0 when not on Wi-Fi or the request failed. */
  readonly status: number;
  readonly body: string;
  readonly onWifi: boolean;
  readonly tooLarge: boolean;
  /** iOS: no binding available; use fetch instead. */
  readonly unsupported?: boolean;
}

export interface MeshDnsCheck {
  readonly onWifi: boolean;
  /** The hostname set under Private DNS, or null when it is Automatic or Off. */
  readonly privateDnsHost: string | null;
  readonly vpn: boolean;
  /** IPv4 answers from the Wi-Fi's own DNS server, asked directly. */
  readonly wifiAnswer: readonly string[];
  /** IPv4 answers from the phone's normal lookup (Private DNS or VPN applied). */
  readonly systemAnswer: readonly string[];
  readonly manufacturer: string;
  /** iOS: not available. */
  readonly unsupported?: boolean;
}

interface AfribitNetworkNative {
  wifiIpv4(): string | null;
  wifiGet(url: string, timeoutMs: number, maxBytes: number): Promise<WifiGetResult>;
  meshDnsCheck(host: string, timeoutMs: number): Promise<MeshDnsCheck>;
  openNetworkSettings(which: 'private-dns' | 'vpn'): boolean;
}

/** Null when the native module is not in this binary (tests, older APKs). */
export const AfribitNetwork = requireOptionalNativeModule<AfribitNetworkNative>('AfribitNetwork');
