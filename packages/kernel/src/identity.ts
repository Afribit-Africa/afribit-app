/**
 * Nostr identity encoding (NIP-19).
 *
 * The shell owns the device keypair (S-09); features only ever see the public
 * npub, never the secret. `nsec` is handled only for the shell's own backup and
 * restore screens. Bech32 is implemented inline so the kernel needs no extra dependency.
 */
import { hexToBytes } from './mesh';

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
const KEY_PAYLOAD = 52; // 32 bytes as 5-bit groups, padded
const HEX32 = /^[0-9a-f]{64}$/;

function polymod(values: readonly number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < GENERATOR.length; i++) {
      const g = GENERATOR[i];
      if (g !== undefined && ((top >>> i) & 1) === 1) chk ^= g;
    }
  }
  return chk;
}

/** bech32 expands the human-readable part: high bits, separator, low bits. */
function expandHrp(hrp: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) >>> 5);
  out.push(0);
  for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) & 31);
  return out;
}

function convertBits(data: readonly number[], from: number, to: number, pad: boolean): number[] | null {
  let acc = 0;
  let bits = 0;
  const maxv = (1 << to) - 1;
  const out: number[] = [];
  for (const value of data) {
    if (value < 0 || value >>> from !== 0) return null;
    acc = (acc << from) | value;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >>> bits) & maxv);
    }
  }
  if (pad) {
    if (bits > 0) out.push((acc << (to - bits)) & maxv);
  } else if (bits >= from || ((acc << (to - bits)) & maxv) !== 0) {
    return null;
  }
  return out;
}

function createChecksum(hrp: string, data: readonly number[]): number[] {
  const mod = polymod([...expandHrp(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  const out: number[] = [];
  for (let i = 0; i < 6; i++) out.push((mod >>> (5 * (5 - i))) & 31);
  return out;
}

function verifyChecksum(hrp: string, data: readonly number[]): boolean {
  return polymod([...expandHrp(hrp), ...data]) === 1;
}

function encodeKey(hrp: 'npub' | 'nsec', hex32: string, what: string): string {
  if (!HEX32.test(hex32)) throw new Error(`invalid ${what}`);
  const data = convertBits([...hexToBytes(hex32)], 8, 5, true);
  if (!data) throw new Error(`invalid ${what}`);
  return `${hrp}1` + [...data, ...createChecksum(hrp, data)].map((d) => CHARSET.charAt(d)).join('');
}

function decodeKey(hrp: 'npub' | 'nsec', encodedKey: string): string | null {
  if (!encodedKey.startsWith(`${hrp}1`)) return null;
  const encoded = encodedKey.slice(hrp.length + 1);
  if (encoded.length !== KEY_PAYLOAD + 6) return null;
  const values: number[] = [];
  for (const c of encoded) {
    const d = CHARSET.indexOf(c);
    if (d < 0) return null;
    values.push(d);
  }
  if (!verifyChecksum(hrp, values)) return null;
  const bytes = convertBits(values.slice(0, KEY_PAYLOAD), 5, 8, false);
  if (!bytes || bytes.length !== 32) return null;
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Encodes a 32-byte public key (lowercase hex) as its NIP-19 `npub`. Throws on anything else. */
export function npubFromPublicKey(hex32: string): string {
  return encodeKey('npub', hex32, 'public key');
}

/** Decodes a NIP-19 `npub` back to lowercase hex, or null if the prefix, length, alphabet or checksum is wrong. */
export function publicKeyFromNpub(npub: string): string | null {
  return decodeKey('npub', npub);
}

/**
 * Encodes a 32-byte secret key (lowercase hex) as its NIP-19 `nsec`, for the shell's backup
 * screen only. Throws on anything else. It does not check that the key is a valid scalar.
 */
export function nsecFromSecretKey(hex32: string): string {
  return encodeKey('nsec', hex32, 'secret key');
}

/**
 * Decodes a NIP-19 `nsec` to lowercase hex, or null if it is not one. Surrounding and inner
 * whitespace is ignored, and an all-uppercase key is accepted (bech32 allows either case, never mixed).
 */
export function secretKeyFromNsec(input: string): string | null {
  const compact = input.replace(/\s+/g, '');
  const lower = compact.toLowerCase();
  if (compact !== lower && compact !== compact.toUpperCase()) return null;
  return decodeKey('nsec', lower);
}
