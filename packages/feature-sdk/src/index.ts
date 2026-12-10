/**
 * @afribit/feature-sdk: the only contract a feature app is given.
 *
 * A feature app receives a FeatureContext from the shell. It must not import
 * the shell, the kernel, another feature, or storage/native modules directly;
 * the admission check enforces this. Everything a feature may do outside its
 * own screens goes through this context.
 */

export type Locale = 'en' | 'sw';

export type LocalizedText = Readonly<Record<Locale, string>>;

export type ConnectivityState =
  | 'INTERNET'
  | 'DEGRADED'
  | 'LOCAL_ONLY'
  | 'OFFLINE'
  | 'UNTRUSTED_PORTAL';

/** How strongly the shell trusts that the phone is on the Afribit Mesh. */
export type MeshTrust = 'attested' | 'local-verified' | 'none';

/**
 * How payments can reach the internet. `'mesh'` is the mesh router's shared
 * uplink, `'mobile-opt-in'` is the user-enabled mobile data for this feature,
 * `'none'` when neither is available. Only this coarse state is exposed: never
 * SSIDs, IP addresses or the carrier.
 */
export type Uplink = 'mesh' | 'mobile-opt-in' | 'none';

export interface ConnectivitySnapshot {
  readonly state: ConnectivityState;
  readonly meshTrust: MeshTrust;
  readonly uplink: Uplink;
  readonly checkedAt: number;
}

/**
 * Intents a feature may ask the shell to route. Typed, allow-listed, no raw calls.
 * A feature can *ask* the Wallet to move money (`wallet.payContact`) or to produce a
 * request (`wallet.createRequest`). It can never approve: payment only completes
 * through the Wallet's own confirmation (S-12).
 */
export type CapabilityIntent =
  | { readonly kind: 'app.openService'; readonly serviceId: string }
  | { readonly kind: 'wallet.showReceive' }
  | {
      readonly kind: 'wallet.preparePayment';
      readonly paymentRequest: string;
      readonly purpose: 'merchant' | 'manual' | 'mesh_pass';
    }
  | {
      readonly kind: 'wallet.payContact';
      /**
       * `displayName` is untrusted text supplied by the calling feature. The Wallet
       * labels it "as named in Chat" and never treats it as an identity. The Wallet
       * pays only to `paymentAddress`.
       */
      readonly contact: {
        readonly displayName: string;
        readonly paymentAddress: string;
        readonly verification: 'verified' | 'unverified' | 'changed-device';
      };
      readonly amount?: { readonly currency: 'KES' | 'BTC'; readonly value: number };
      readonly note?: string;
    }
  | {
      readonly kind: 'wallet.createRequest';
      readonly amount: { readonly currency: 'KES' | 'BTC'; readonly value: number };
      readonly note?: string;
    }
  | { readonly kind: 'shell.openMesh'; readonly section?: 'settings' | 'identity' | 'packages' }
  | { readonly kind: 'profile.read' }
  /**
   * The user's own reusable receive address from the Wallet (a Lightning address or an
   * LNURL-pay), so a contact can pay them without a fresh invoice. It reads one public
   * identifier and moves no money. Answered with status `address`, or `unavailable` with
   * reason `no-address` until the Wallet has one.
   */
  | { readonly kind: 'wallet.contactAddress' }
  | { readonly kind: 'identity.authorizeRequest'; readonly url: string; readonly method: 'POST'; readonly body: string }
  | { readonly kind: 'media.taskPhoto'; readonly action: 'capture' }
  | { readonly kind: 'media.taskPhoto'; readonly action: 'read' | 'remove'; readonly id: string }
  | { readonly kind: 'fund.passkey'; readonly challenge: string }
  | { readonly kind: 'fund.openWebsite'; readonly page?: 'link' }
  | { readonly kind: 'notify.local'; readonly title: string; readonly body: string };

export type CapabilityOutcome =
  | { readonly requestId: string; readonly status: 'opened' }
  | { readonly requestId: string; readonly status: 'cancelled' }
  | { readonly requestId: string; readonly status: 'pending'; readonly correlationId: string }
  | {
      readonly requestId: string;
      readonly status: 'completed';
      readonly receiptReference?: string;
      /** The payment request a `wallet.createRequest` produced, when the Wallet returns one. */
      readonly request?: string;
      readonly data?: CapabilityData;
    }
  | {
      readonly requestId: string;
      readonly status: 'profile';
      readonly profile: { readonly nickname: string; readonly npub: string | null };
    }
  | {
      readonly requestId: string;
      readonly status: 'address';
      /** Always passes `reusableReceiveAddress`: a Lightning address or an LNURL, no scheme. */
      readonly address: string;
    }
  | { readonly requestId: string; readonly status: 'unavailable'; readonly reason: string }
  | { readonly requestId: string; readonly status: 'denied'; readonly reason: string }
  | { readonly requestId: string; readonly status: 'failed'; readonly code: string };

/*
 * Payment destination shapes, shared by the shell, the kernel and features so that every
 * layer accepts exactly the same forms (one check, never a copy).
 */

/** BOLT11 invoice. */
export const BOLT11 = /^ln(?:bc|tb|bcrt|tbs)[0-9a-z]{10,2040}$/i;
/** LNURL (bech32). */
export const LNURL = /^lnurl1[0-9a-z]{10,2040}$/i;
/** Lightning address. */
export const LIGHTNING_ADDRESS = /^[a-z0-9._-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})+$/i;
/** Segwit on-chain address. */
export const SEGWIT_ADDRESS = /^(?:bc1|tb1|bcrt1)[0-9a-z]{8,87}$/i;
/** Base58 on-chain address. */
export const BASE58_ADDRESS = /^[123mn][1-9A-HJ-NP-Za-km-z]{25,39}$/;
/** The Lightning destinations a `lightning:` or `lnurl:` link may carry. */
export const LIGHTNING_FORMS: readonly RegExp[] = [BOLT11, LNURL, LIGHTNING_ADDRESS];
/** Everything the Wallet may be asked to pay. */
export const PAYMENT_FORMS: readonly RegExp[] = [...LIGHTNING_FORMS, SEGWIT_ADDRESS, BASE58_ADDRESS];
/** A `lightning:`, `bitcoin:` or `lnurl:` prefix, which a destination may carry. */
export const PAYMENT_SCHEME_PREFIX = /^(?:lightning|bitcoin|lnurl):/i;

/**
 * A reusable receive address (a Lightning address or an LNURL-pay) without its scheme, or null.
 * One-time invoices and on-chain addresses are refused: an address a contact keeps and pays
 * again must stay valid, and a reused on-chain address would link every payment.
 */
export function reusableReceiveAddress(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return null;
  const address = raw.trim().replace(PAYMENT_SCHEME_PREFIX, '');
  return LIGHTNING_ADDRESS.test(address) || LNURL.test(address) ? address : null;
}

export type CapabilityData =
  | { readonly kind: 'identity.authorization'; readonly authorization: string }
  | { readonly kind: 'media.photo'; readonly id: string }
  | { readonly kind: 'media.photoData'; readonly base64: string }
  | {
      readonly kind: 'fund.assertion';
      readonly assertion: {
        readonly id: string;
        readonly rawId: string;
        readonly type: 'public-key';
        readonly response: {
          readonly authenticatorData: string;
          readonly clientDataJSON: string;
          readonly signature: string;
          readonly userHandle: string | null;
        };
      };
    };

/**
 * Keys a feature may use with ScopedStorage: letters, digits, `_` and `-`, 1 to 64 long.
 * No `.` or `/`, so a key can never reach another feature's prefix or a path. The shell
 * refuses anything else with `invalid key`.
 */
export const STORAGE_KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Key/value storage the shell scopes to one feature. Another feature cannot read it. Keys follow STORAGE_KEY_PATTERN. */
export interface ScopedStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface FeatureContext {
  /** The feature's own registered id, supplied by the shell, never by the feature. */
  readonly featureId: string;
  readonly locale: Locale;
  readonly connectivity: ConnectivitySnapshot;
  /** Non-secret local state. */
  readonly storage: ScopedStorage;
  /** OS-protected storage (Keychain/Keystore) under a keychain service unique to this feature. */
  readonly secureStorage: ScopedStorage;
  /**
   * A directory only this feature is given; the shell wipes it when the identity ends.
   * Store only encrypted data here.
   */
  readonly paths: { readonly dataDir: string };
  /** Ask the shell to route an intent. The shell identifies the caller itself. */
  request(intent: CapabilityIntent): Promise<CapabilityOutcome>;
  /** Leave the feature and return to the shell. */
  exit(): void;
}

export interface FeatureProps {
  readonly ctx: FeatureContext;
}
