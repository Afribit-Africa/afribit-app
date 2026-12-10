/**
 * MatrixPort over the reviewed native engine: matrix-rust-sdk through
 * `@unomed/react-native-matrix-sdk` (ADR-001, proven on Hermes by C-0). Chat's runtime
 * owns policy; this file only translates. It never logs tokens, keys or message text.
 *
 * Open, sync, rooms and timelines, encrypted send, room membership, read receipts,
 * block, recovery, the directory preference, the outbox seal, stop and wipe; then
 * emoji (SAS) verification, the contact QR, and encrypted images.
 *
 * The SDK's bindings have no QR cross-signing for users, so a contact QR never
 * verifies anyone by itself: scanning checks the contact's master key against the
 * server (a swapped key is refused) and reports whether the SDK already trusts it.
 * Trust only ever comes from a completed emoji comparison.
 *
 * Payment addresses (#148): each person puts their own receive address in every direct room
 * as an `africa.afribit.pay` state event keyed by their user id. Matrix refuses a state key
 * that starts with "@" unless it is the sender's own id, so only the contact can set their
 * entry. The SDK writes it; it has no call to read custom state, so the entry is read with
 * the spec's room state endpoint on the same homeserver and session.
 */
import { reusableReceiveAddress } from '@afribit/feature-sdk';
import type * as Sdk from '@unomed/react-native-matrix-sdk';
import type { ChatImage, ChatMessage, ChatRoom, MatrixPort, MessageStatus, Session, Verification, VerificationChallenge } from '@afribit/feature-chat/src/core/types';

type SdkModule = typeof Sdk;
type Client = Sdk.ClientLike;
type Room = Sdk.RoomLike;
type Timeline = Sdk.TimelineLike;
type Item = Sdk.TimelineItemLike;

/** Secrets live in the shell's secure store under the feature's namespace. */
export interface NativeMatrixSecrets {
  get(name: string): Promise<string | null>;
  put(name: string, value: string): Promise<void>;
  remove(name: string): Promise<void>;
}

/** XChaCha20-Poly1305 or equivalent AEAD with a 24-byte nonce. */
export interface Aead {
  seal(key: Uint8Array, nonce: Uint8Array, plaintext: Uint8Array, associatedData: Uint8Array): Uint8Array;
  open(key: Uint8Array, nonce: Uint8Array, sealed: Uint8Array, associatedData: Uint8Array): Uint8Array;
}

export interface NativeMatrixDeps {
  loadSdk(): Promise<SdkModule>;
  secrets: NativeMatrixSecrets;
  aead: Aead;
  randomBytes(length: number): Uint8Array;
  /** Removes the directory and everything under it; resolves when it is gone or never existed. */
  removeDir(path: string): Promise<void>;
  userAgent?: string;
  /** How long a send waits for the server's echo before failing. */
  sendTimeoutMs?: number;
  /** HTTP for reading room state the SDK cannot read (payment addresses); defaults to fetch. */
  fetch?: (url: string, init: { headers: Record<string, string>; redirect: 'error'; signal: AbortSignal }) => Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>;
  /** How long each verification step waits for the other phone. */
  verificationTimeoutMs?: number;
  /** Gap between checks for the contact's new trust after a matching emoji check (15 checks). */
  trustSettleMs?: number;
  /**
   * Lets the user pick a photo and returns a local file already resized and
   * re-encoded within the limits (which also drops its location data), or null if
   * they cancelled. Without it, sending images is unavailable.
   */
  pickImage?(limits: { maxDimension: number; maxBytes: number; allowedTypes: readonly string[] }): Promise<PickedImage | null>;
}

export interface PickedImage {
  /** Absolute filesystem path or file:// URI. */
  readonly path: string;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
}

/**
 * The Rust SDK in @unomed/react-native-matrix-sdk 0.10.2 refuses an image whose info has no
 * blurhash (RoomError.InvalidAttachmentData, seen on the phone 2026-12-07). We send a fixed
 * plain-grey 1x1 hash rather than one computed from the photo: it satisfies the SDK, and the
 * receiver's placeholder says nothing about the picture.
 */
export const PHOTO_PLACEHOLDER_BLURHASH = '00P%O.';

export class MatrixAdapterError extends Error {
  constructor(readonly reason: 'not-open' | 'owner-mismatch' | 'send-failed' | 'send-timeout' | 'no-room' | 'sealed-invalid' | 'bad-data-dir'
    | 'no-identity' | 'contact-key-mismatch' | 'invalid-contact' | 'no-verification' | 'verification-cancelled' | 'verification-failed' | 'verification-timeout'
    | 'no-media' | 'media-rejected' | 'no-image' | 'contact-no-identity' | 'invalid-address' | 'pay-address-unavailable') {
    super(reason);
  }
}

// Secure storage keys follow STORAGE_KEY_PATTERN: no dots.
const STORE_PASS = 'matrix_store_v1';
const SEAL_KEY = 'matrix_seal_v1';
const OWNER = 'matrix_owner_v1';
/** JSON map of contact user id to the master key this phone confirmed with an emoji check. */
const CHECKED_KEYS = 'matrix_checked_keys_v1';
const DIRECTORY_EVENT = 'africa.afribit.chat.directory';
/** Room state holding one person's receive address, keyed by their own user id (#148). */
export const PAY_EVENT = 'africa.afribit.pay';
const PAY_READ_TIMEOUT_MS = 10_000;
const TIMELINE_PAGE = 30;
const NONCE_BYTES = 24;

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return globalThis.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new MatrixAdapterError('sealed-invalid');
  const s = globalThis.atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** FeatureHost hands out a `file://` URI (CR-2b); the Rust SQLite store needs a filesystem path. */
export function storePath(dir: string): string {
  const path = dir.startsWith('file://') ? decodeURIComponent(dir.slice('file://'.length)) : dir;
  if (!path.startsWith('/')) throw new MatrixAdapterError('bad-data-dir');
  return path.endsWith('/') ? path : path + '/';
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => Array.from(w ?? '')[0] ?? '').join('').toUpperCase() || '?';
}

/** Applies one vector diff (TimelineDiff and RoomListEntriesUpdate share the shape). */
export function applyDiff<T>(list: T[], diff: { tag: string; inner?: unknown }): T[] {
  const d = (diff.inner ?? {}) as { values?: T[]; value?: T; index?: number; length?: number };
  switch (diff.tag) {
    case 'Append': return [...list, ...(d.values ?? [])];
    case 'Clear': return [];
    case 'PushFront': return d.value === undefined ? list : [d.value, ...list];
    case 'PushBack': return d.value === undefined ? list : [...list, d.value];
    case 'PopFront': return list.slice(1);
    case 'PopBack': return list.slice(0, -1);
    case 'Insert': return d.value === undefined || d.index === undefined ? list : [...list.slice(0, d.index), d.value, ...list.slice(d.index)];
    case 'Set': return d.value === undefined || d.index === undefined ? list : list.map((x, i) => (i === d.index ? (d.value as T) : x));
    case 'Remove': return d.index === undefined ? list : list.filter((_, i) => i !== d.index);
    case 'Truncate': return d.length === undefined ? list : list.slice(0, d.length);
    case 'Reset': return [...(d.values ?? [])];
    default: return list;
  }
}

type Projected = { message: ChatMessage; localTxn?: string; sentEventId?: string; failed: boolean; imageSource?: Sdk.MediaSourceLike };

type MessageContent = {
  body?: string; caption?: string; source?: Sdk.MediaSourceLike;
  info?: { width?: bigint; height?: bigint; mimetype?: string; size?: bigint };
};

/** What the UI may know about a photo: type and size, never the source (it carries the key). */
function imageOf(content: MessageContent): ChatImage {
  const info = content.info;
  return {
    mimeType: info?.mimetype ?? '',
    ...(info?.width ? { width: Number(info.width) } : {}),
    ...(info?.height ? { height: Number(info.height) } : {}),
    ...(info?.size ? { bytes: Number(info.size) } : {}),
  };
}

/** One timeline item as a Chat message, or null for anything that isn't a text or image message. */
export function projectItem(roomId: string, item: Item): Projected | null {
  const event = item.asEvent();
  if (!event) return null;
  const content = event.content as { tag: string; inner?: { content?: { kind?: { tag: string; inner?: { content?: { msgType?: { tag: string; inner?: { content?: MessageContent } } } } } } } };
  if (content.tag !== 'MsgLike') return null;
  const kind = content.inner?.content?.kind;
  if (kind?.tag !== 'Message') return null;
  const msgType = kind.inner?.content?.msgType;
  const inner = msgType?.inner?.content;
  let body: string;
  let image: ChatImage | undefined;
  if (msgType?.tag === 'Text' && typeof inner?.body === 'string') body = inner.body;
  else if (msgType?.tag === 'Image' && inner?.source) { body = typeof inner.caption === 'string' ? inner.caption : ''; image = imageOf(inner); }
  else return null;

  const ref = event.eventOrTransactionId as { tag: string; inner: { eventId?: string; transactionId?: string } };
  const send = event.localSendState as { tag: string; inner?: { eventId?: string } } | undefined;
  const localTxn = ref.tag === 'TransactionId' ? ref.inner.transactionId : undefined;
  const sentEventId = send?.tag === 'Sent' ? send.inner?.eventId : undefined;
  const failed = send?.tag === 'SendingFailed';
  const id = ref.tag === 'EventId' ? (ref.inner.eventId ?? '') : (sentEventId ?? localTxn ?? '');
  const status: MessageStatus = !event.isOwn ? 'delivered'
    : failed ? 'failed'
      : send?.tag === 'NotSentYet' ? 'sending'
        : event.readReceipts.size > 1 ? 'read' : 'sent';
  const profile = event.senderProfile as { tag: string; inner?: { displayName?: string } };
  return {
    message: {
      id, roomId, senderId: event.sender, text: body, timestamp: Number(event.timestamp), own: event.isOwn, status,
      ...(profile.tag === 'Ready' && profile.inner?.displayName ? { senderName: profile.inner.displayName } : {}),
      ...(localTxn ? { transactionId: localTxn } : {}),
      ...(image ? { image } : {}),
    },
    ...(image ? { imageSource: inner!.source } : {}),
    ...(localTxn ? { localTxn } : {}),
    ...(sentEventId ? { sentEventId } : {}),
    failed,
  };
}

/** The seven emoji (or, from an older client, the three numbers) both phones show. */
interface VerificationHandlers {
  accepted(): void;
  data(data: Sdk.SessionVerificationData): void;
  failed(): void;
  cancelled(): void;
  finished(): void;
}

export function verificationEmoji(data: Sdk.SessionVerificationData): VerificationChallenge['emoji'] {
  const d = data as unknown as { tag: string; inner: { emojis?: readonly { symbol(): string; description(): string }[]; values?: readonly number[] } };
  if (d.tag === 'Emojis' && d.inner.emojis?.length) return d.inner.emojis.map((e) => ({ symbol: e.symbol(), label: e.description() }));
  if (d.tag === 'Decimals' && d.inner.values?.length) return d.inner.values.map((n) => ({ symbol: String(n), label: String(n) }));
  throw new MatrixAdapterError('verification-failed');
}

/** The contact QR's fields; the runtime has already checked the user id against the server name. */
function readContact(payload: string): { userId: string; verification: string } {
  let value: unknown;
  try { value = JSON.parse(payload); } catch { throw new MatrixAdapterError('invalid-contact'); }
  const q = value as Record<string, unknown> | null;
  if (!q || q.v !== 1 || q.type !== 'afribit.chat.contact' || typeof q.userId !== 'string' || typeof q.verification !== 'string') throw new MatrixAdapterError('invalid-contact');
  return { userId: q.userId, verification: q.verification };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new MatrixAdapterError('verification-timeout')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * `startedWith` is the contact a direct room was opened with on this device. The SDK only flags a
 * room it created as direct once the `m.direct` account data comes back through sync, and until
 * then (seen on the phone 2026-12-07: until the app restarted) the room showed as a group.
 */
type RoomState = { room: Room; timeline?: Timeline; items: Item[]; handle?: { cancel(): void }; info?: Sdk.RoomInfo; peer?: Verification; startedWith?: string };

/** The other person in a direct room, or undefined for a group. */
function directPeer(state: RoomState): string | undefined {
  if (state.info?.isDirect) return state.info.heroes[0]?.userId ?? state.startedWith;
  return state.startedWith;
}

export function createNativeMatrixPort(deps: NativeMatrixDeps): MatrixPort {
  let sdk: SdkModule | undefined;
  let client: Client | undefined;
  let sync: Sdk.SyncServiceLike | undefined;
  let syncing = false;
  let dataDir: string | undefined;
  let sealKey: Uint8Array | undefined;
  let entriesHandle: { cancel(): void } | undefined;
  let entriesResult: Sdk.RoomListEntriesWithDynamicAdaptersResultLike | undefined;
  const rooms = new Map<string, RoomState>();
  const listeners = new Set<(rooms: readonly ChatRoom[]) => void>();
  /** Sends wait here for their local echo to turn into a server event id. */
  const pending = new Map<string, { roomId: string; text: string; resolve(eventId: string): void; reject(e: Error): void; txn?: string; before: Set<string> }>();
  const sendTimeoutMs = deps.sendTimeoutMs ?? 60_000;
  /** One send at a time per room, so a local echo can be matched to its send. */
  const roomQueues = new Map<string, Promise<unknown>>();

  const verificationTimeoutMs = deps.verificationTimeoutMs ?? 120_000;
  /** One emoji comparison at a time. */
  let verification: { id: string; userId: string; controller: Sdk.SessionVerificationControllerLike; ended: Promise<'done' | 'cancelled' | 'failed'>; on: VerificationHandlers } | undefined;
  const trustSettleMs = deps.trustSettleMs ?? 1_000;

  /** The open session, for the state reads the SDK has no call for. */
  let openSession: Session | undefined;
  /** Rooms whose own payment entry already holds this value, this session. */
  const payShared = new Map<string, string | null>();

  /** A person's payment entry in a room: its content, null when there is none. Throws when unknown. */
  async function readPayEntry(roomId: string, userId: string): Promise<Record<string, unknown> | null> {
    const s = openSession;
    if (!s) throw new MatrixAdapterError('not-open');
    const url = `${s.homeserver}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${PAY_EVENT}/${encodeURIComponent(userId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PAY_READ_TIMEOUT_MS);
    try {
      const get = deps.fetch ?? ((u, init) => globalThis.fetch(u, init));
      const response = await get(url, { headers: { Authorization: `Bearer ${s.accessToken}` }, redirect: 'error', signal: controller.signal });
      if (response.status === 404) return null;
      if (!response.ok) throw new MatrixAdapterError('pay-address-unavailable');
      const body = await response.json();
      return body !== null && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
    } finally {
      clearTimeout(timer);
    }
  }
  const payAddressIn = (entry: Record<string, unknown> | null) => (entry?.v === 1 ? reusableReceiveAddress(entry.address) : null);

  /**
   * Master keys this phone has confirmed with an emoji check. The SDK reports a contact verified
   * only once its cached copy of their key carries our new signature, and it re-reads that key only
   * when sync says it changed. Tuwunel does not reliably send that change to the signer, so on
   * RC9 a finished check stayed "not yet verified" indefinitely. The check itself proved this
   * key belongs to the person, so we remember it: the same key reads verified, a different key
   * reads changed.
   */
  let checkedKeys: Record<string, string> | undefined;
  async function loadCheckedKeys(): Promise<Record<string, string>> {
    if (checkedKeys) return checkedKeys;
    let parsed: unknown;
    try { parsed = JSON.parse((await deps.secrets.get(CHECKED_KEYS)) ?? '{}'); } catch { parsed = {}; }
    const keys: Record<string, string> = {};
    if (parsed && typeof parsed === 'object') {
      for (const [userId, key] of Object.entries(parsed)) if (typeof key === 'string') keys[userId] = key;
    }
    checkedKeys = keys;
    return keys;
  }
  async function rememberCheckedKey(userId: string, masterKey: string) {
    const keys = { ...(await loadCheckedKeys()), [userId]: masterKey };
    await deps.secrets.put(CHECKED_KEYS, JSON.stringify(keys));
    checkedKeys = keys;
  }
  /**
   * The verification controller of the open client, with one routing delegate installed once.
   * The SDK calls the delegate from its own thread while holding the delegate lock and waits for
   * the JS thread to run it; a synchronous setDelegate from JS at that moment (to clear or replace
   * the delegate) waits for the same lock, and both threads hang. On RC5 that froze the whole app
   * right after "They match". So the delegate is never replaced: it forwards to the current flow,
   * and ending a flow only drops the JS handlers.
   */
  let verifier: { client: Client; controller: Sdk.SessionVerificationControllerLike } | undefined;
  async function verificationController(c: Client): Promise<Sdk.SessionVerificationControllerLike> {
    if (verifier?.client === c) return verifier.controller;
    const controller = await c.getSessionVerificationController();
    const route = (): VerificationHandlers | undefined => (verification?.controller === controller ? verification.on : undefined);
    controller.setDelegate({
      // Requests from other people are answered in a later pass; this flow is the one we started.
      didReceiveVerificationRequest() {},
      didAcceptVerificationRequest() { route()?.accepted(); },
      didStartSasVerification() {},
      didReceiveVerificationData(data: Sdk.SessionVerificationData) { route()?.data(data); },
      didFail() { route()?.failed(); },
      didCancel() { route()?.cancelled(); },
      didFinish() { route()?.finished(); },
    });
    verifier = { client: c, controller };
    return controller;
  }

  const need = (): { sdk: SdkModule; client: Client } => {
    if (!sdk || !client) throw new MatrixAdapterError('not-open');
    return { sdk, client };
  };

  async function secret(name: string, bytes: number): Promise<string> {
    const existing = await deps.secrets.get(name);
    if (existing) return existing;
    const created = b64url(deps.randomBytes(bytes));
    await deps.secrets.put(name, created);
    return created;
  }

  function snapshot(): readonly ChatRoom[] {
    const out: ChatRoom[] = [];
    for (const [id, state] of rooms) {
      const info = state.info;
      if (!info || info.membership !== need().sdk.Membership.Joined) continue;
      const peer = directPeer(state);
      const direct = info.isDirect || peer !== undefined;
      const name = info.displayName ?? info.rawName ?? peer ?? id;
      const messages = state.items.map((item) => projectItem(id, item)?.message).filter((m): m is ChatMessage => Boolean(m));
      out.push({
        id, name, initials: initialsOf(name), kind: direct ? 'direct' : 'group',
        unread: Number(info.numUnreadMessages), verification: direct ? state.peer ?? 'unverified' : 'unverified',
        encrypted: info.encryptionState === need().sdk.EncryptionState.Encrypted,
        members: Number(info.joinedMembersCount), messages,
        ...(peer ? { peerUserId: peer } : {}),
      });
    }
    return out;
  }

  function emit() {
    const view = snapshot();
    for (const l of listeners) l(view);
  }

  const ownEventIds = (roomId: string, state: RoomState): Set<string> => new Set(state.items
    .map((item) => projectItem(roomId, item))
    .filter((p): p is Projected => Boolean(p?.message.own && !p.localTxn))
    .map((p) => p.message.id));

  function settlePending(roomId: string, state: RoomState) {
    const projected = state.items.map((item) => projectItem(roomId, item)).filter((p): p is Projected => Boolean(p?.message.own));
    for (const [ours, wait] of pending) {
      if (wait.roomId !== roomId) continue;
      for (const p of projected) {
        if (!p.localTxn) continue;
        // The first unclaimed own local echo with our text, after our send began, is ours.
        if (!wait.txn && p.message.text === wait.text && ![...pending.values()].some((w) => w.txn === p.localTxn)) wait.txn = p.localTxn;
        if (wait.txn !== p.localTxn) continue;
        if (p.sentEventId) { pending.delete(ours); wait.resolve(p.sentEventId); }
        else if (p.failed) { pending.delete(ours); wait.reject(new MatrixAdapterError('send-failed')); }
      }
      // The remote echo can replace the local echo before it is seen as sent: the new own
      // event with our text, which was not in the timeline when the send began, is ours.
      if (pending.has(ours) && wait.txn && !projected.some((p) => p.localTxn === wait.txn)) {
        const remote = projected.find((p) => !p.localTxn && p.message.text === wait.text && !wait.before.has(p.message.id));
        if (remote) { pending.delete(ours); wait.resolve(remote.message.id); }
      }
    }
  }

  async function track(room: Room) {
    const id = room.id();
    if (rooms.has(id)) return;
    const state: RoomState = { room, items: [] };
    rooms.set(id, state);
    state.info = await room.roomInfo();
    room.subscribeToRoomInfoUpdates({ call(info: Sdk.RoomInfo) { state.info = info; emit(); void refreshPeer(state); } });
    await refreshPeer(state);
    if (state.info.membership !== need().sdk.Membership.Joined) { emit(); return; }
    await openTimeline(id, state);
  }

  async function openTimeline(id: string, state: RoomState) {
    if (state.timeline) return;
    const timeline = await state.room.timeline();
    state.timeline = timeline;
    state.handle = await timeline.addListener({
      onUpdate(diffs: Sdk.TimelineDiff[]) {
        for (const d of diffs) state.items = applyDiff(state.items, d as unknown as { tag: string; inner?: unknown });
        settlePending(id, state);
        emit();
      },
    });
    await timeline.paginateBackwards(TIMELINE_PAGE).catch(() => false);
  }

  /**
   * The contact's verification in a direct room, from the SDK's cross-signing state: verified
   * after a matching emoji check, and 'changed' when a verified contact's identity changed.
   */
  async function refreshPeer(state: RoomState) {
    const peer = directPeer(state);
    if (!peer || !client) return;
    // Local store only: the SDK keeps room members' identities current through sync, and a
    // server lookup here would stall Chat's start when the mesh is out of reach.
    const identity = await client.encryption().userIdentity(peer, false).catch(() => undefined);
    const checked = (await loadCheckedKeys())[peer];
    const key = identity?.masterKey();
    const next: Verification = !identity ? 'unverified'
      : identity.hasVerificationViolation() || (checked !== undefined && key !== checked) ? 'changed'
        : identity.isVerified() || (checked !== undefined && key === checked) ? 'verified' : 'unverified';
    if (next !== state.peer) { state.peer = next; emit(); }
  }

  async function settleTrust(userId: string) {
    const owner = client;
    for (let attempt = 0; attempt < 15 && client === owner; attempt += 1) {
      const peers = [...rooms.values()].filter((state) => directPeer(state) === userId);
      for (const state of peers) await refreshPeer(state);
      if (peers.length === 0 || peers.some((state) => state.peer === 'verified')) return;
      await new Promise((resolve) => setTimeout(resolve, trustSettleMs));
    }
  }

  function room(id: string): RoomState {
    const state = rooms.get(id);
    if (!state) throw new MatrixAdapterError('no-room');
    return state;
  }

  async function refreshRooms() {
    const { client: c } = need();
    for (const r of c.rooms()) await track(r);
    emit();
  }

  async function endVerification() {
    const current = verification;
    verification = undefined;
    if (!current) return;
    await current.controller.cancelVerification().catch(() => undefined);
  }

  const port: MatrixPort = {
    randomId: () => b64url(deps.randomBytes(16)),

    async open({ dataDir: dir, owner, session }: { dataDir: string; owner: string; session: Session }) {
      // A store opened for one identity is never reused by another (CR-7).
      const recorded = await deps.secrets.get(OWNER);
      if (recorded && recorded !== owner) throw new MatrixAdapterError('owner-mismatch');
      if (!recorded) await deps.secrets.put(OWNER, owner);
      sdk = await deps.loadSdk();
      const pass = await secret(STORE_PASS, 32);
      sealKey = unb64url(await secret(SEAL_KEY, 32));
      dataDir = dir;
      openSession = session;
      const root = storePath(dir);
      const store = new sdk.SqliteStoreBuilder(root + 'data', root + 'cache').passphrase(pass);
      client = await new sdk.ClientBuilder()
        .homeserverUrl(session.homeserver)
        .sqliteStore(store)
        .slidingSyncVersionBuilder(sdk.SlidingSyncVersionBuilder.Native)
        .userAgent(deps.userAgent ?? 'Afribit')
        // Creates this account's cross-signing identity on first sign-in. Without it the phone
        // has no master key: no contact QR, and no emoji verification either way.
        .autoEnableCrossSigning(true)
        .build();
      await client.restoreSession(sdk.Session.create({
        accessToken: session.accessToken, userId: session.userId, deviceId: session.deviceId,
        homeserverUrl: session.homeserver, slidingSyncVersion: sdk.SlidingSyncVersion.Native,
      }));
      if (client.deviceId() !== session.deviceId) throw new MatrixAdapterError('owner-mismatch');
      // Recovery and verification need the identity the SDK sets up in the background.
      await client.encryption().waitForE2eeInitializationTasks();
      sync = await client.syncService().finish();
    },

    async security() {
      need();
      // The store is always opened with a passphrase, and matrix-rust-sdk always does E2EE.
      return { encryptedStore: true, e2ee: true };
    },

    async preferences() {
      const { client: c } = need();
      const raw = await c.accountData(DIRECTORY_EVENT).catch(() => undefined);
      try { return { directoryOptIn: Boolean(raw && (JSON.parse(raw) as { optIn?: unknown }).optIn === true) }; }
      catch { return { directoryOptIn: false }; }
    },

    async setDirectoryOptIn(enabled: boolean) {
      const { client: c } = need();
      await c.setAccountData(DIRECTORY_EVENT, JSON.stringify({ optIn: enabled }));
    },

    async recovery() {
      const { sdk: s, client: c } = need();
      const state = c.encryption().recoveryState();
      if (state === s.RecoveryState.Unknown) {
        // Unknown until the first sync settles; ask the server whether a backup exists.
        return { exists: await c.encryption().backupExistsOnServer() };
      }
      return { exists: state === s.RecoveryState.Enabled || state === s.RecoveryState.Incomplete };
    },

    /** The recovery secret is a passphrase the SDK stretches; the vault keeps it (CR-6). */
    async newRecoveryKey() { return b64url(deps.randomBytes(32)); },

    async enableRecovery(key: string) {
      const { sdk: s, client: c } = need();
      const e = c.encryption();
      const state = e.recoveryState();
      if (state === s.RecoveryState.Enabled || state === s.RecoveryState.Incomplete || (state === s.RecoveryState.Unknown && await e.backupExistsOnServer())) {
        await e.recover(key);
        return;
      }
      await e.enableRecovery(false, key, { onUpdate() {} });
    },

    async setInitialDisplayName(nickname: string) {
      const { client: c } = need();
      const current = await c.displayName().catch(() => '');
      const localpart = c.userId().slice(1).split(':')[0] ?? '';
      if (!current || current === localpart) await c.setDisplayName(nickname);
    },

    subscribe(listener) {
      listeners.add(listener);
      if (client) listener(snapshot());
      return () => { listeners.delete(listener); };
    },

    async sync() {
      const { client: c } = need();
      if (!sync) sync = await c.syncService().finish();
      if (!syncing) {
        await sync.start();
        syncing = true;
        const list = await sync.roomListService().allRooms();
        entriesResult = list.entriesWithDynamicAdapters(50, {
          onUpdate() { void refreshRooms(); },
        });
        entriesResult.controller().setFilter(need().sdk.RoomListEntriesDynamicFilterKind.All.new({ filters: [] }));
        entriesHandle = entriesResult.entriesStream();
      }
      await refreshRooms();
    },

    async seal(value: string, associatedData: string) {
      if (!sealKey) throw new MatrixAdapterError('not-open');
      const nonce = deps.randomBytes(NONCE_BYTES);
      const sealed = deps.aead.seal(sealKey, nonce, enc.encode(value), enc.encode(associatedData));
      const out = new Uint8Array(nonce.length + sealed.length);
      out.set(nonce); out.set(sealed, nonce.length);
      return b64url(out);
    },

    async unseal(value: string, associatedData: string) {
      if (!sealKey) throw new MatrixAdapterError('not-open');
      const bytes = unb64url(value);
      if (bytes.length <= NONCE_BYTES) throw new MatrixAdapterError('sealed-invalid');
      try { return dec.decode(deps.aead.open(sealKey, bytes.slice(0, NONCE_BYTES), bytes.slice(NONCE_BYTES), enc.encode(associatedData))); }
      catch { throw new MatrixAdapterError('sealed-invalid'); }
    },

    async sendEncrypted(roomId: string, text: string, transactionId: string) {
      const { sdk: s } = need();
      const state = room(roomId);
      if (state.info?.encryptionState !== s.EncryptionState.Encrypted) throw new MatrixAdapterError('send-failed');
      const previous = roomQueues.get(roomId) ?? Promise.resolve();
      const run = previous.catch(() => undefined).then(async () => {
        await openTimeline(roomId, state);
        const echo = new Promise<string>((resolve, reject) => {
          pending.set(transactionId, { roomId, text, resolve, reject, before: ownEventIds(roomId, state) });
          setTimeout(() => { if (pending.delete(transactionId)) reject(new MatrixAdapterError('send-timeout')); }, sendTimeoutMs);
        });
        await state.timeline!.send(s.messageEventContentFromMarkdown(text));
        settlePending(roomId, state);
        return { eventId: await echo };
      });
      roomQueues.set(roomId, run);
      return run;
    },

    async createEncryptedRoom(name: string, users: readonly string[], group: boolean) {
      const { sdk: s, client: c } = need();
      const id = await c.createRoom(s.CreateRoomParameters.create({
        ...(group ? { name } : {}),
        isEncrypted: true, isDirect: !group, isSpace: false,
        visibility: new s.RoomVisibility.Private(),
        preset: group ? s.RoomPreset.PrivateChat : s.RoomPreset.TrustedPrivateChat,
        invite: [...users],
      }));
      const created = c.getRoom(id);
      if (created) await track(created);
      const state = rooms.get(id);
      if (state && !group && users.length === 1) { state.startedWith = users[0]; void refreshPeer(state); }
      emit();
      return id;
    },

    async invite(roomId: string, userId: string) { await room(roomId).room.inviteUserById(userId); },
    async leave(roomId: string) { await room(roomId).room.leave(); },

    async markRead(roomId: string, eventId: string) {
      const { sdk: s } = need();
      const state = room(roomId);
      await openTimeline(roomId, state);
      await state.timeline!.sendReadReceipt(s.ReceiptType.Read, eventId);
    },

    async block(userId: string) { await need().client.ignoreUser(userId); },

    async beginVerification(userId: string): Promise<VerificationChallenge> {
      const { client: c } = need();
      await endVerification();
      // Name the missing side instead of letting the SDK fail with a generic error.
      if (!(await c.encryption().userIdentity(c.userId(), true))?.masterKey()) throw new MatrixAdapterError('no-identity');
      if (!(await c.encryption().userIdentity(userId, true))?.masterKey()) throw new MatrixAdapterError('contact-no-identity');
      const controller = await verificationController(c);
      const id = port.randomId();
      let challenge!: (value: VerificationChallenge) => void;
      let refuse!: (e: Error) => void;
      let finish!: (outcome: 'done' | 'cancelled' | 'failed') => void;
      const shown = new Promise<VerificationChallenge>((resolve, reject) => { challenge = resolve; refuse = reject; });
      const ended = new Promise<'done' | 'cancelled' | 'failed'>((resolve) => { finish = resolve; });
      shown.catch(() => undefined); // a cancel after the user has already left is not an error
      const stop = (outcome: 'cancelled' | 'failed') => { refuse(new MatrixAdapterError(outcome === 'cancelled' ? 'verification-cancelled' : 'verification-failed')); finish(outcome); };
      // Handlers never call back into the SDK synchronously (see verificationController).
      const on: VerificationHandlers = {
        accepted() { controller.startSasVerification().catch(() => stop('failed')); },
        data(data) { challenge({ id, emoji: verificationEmoji(data) }); },
        failed() { stop('failed'); },
        cancelled() { stop('cancelled'); },
        finished() { finish('done'); },
      };
      verification = { id, userId, controller, ended, on };
      try {
        await controller.requestUserVerification(userId);
        return await withTimeout(shown, verificationTimeoutMs);
      } catch (e) {
        await endVerification();
        throw e;
      }
    },

    async confirmVerification(id: string, matches: boolean) {
      const current = verification;
      if (!current || current.id !== id) throw new MatrixAdapterError('no-verification');
      if (!matches) {
        // Different emoji mean someone is in the middle: tell the other phone and trust nothing.
        await current.controller.declineVerification().catch(() => undefined);
        await endVerification();
        return;
      }
      try {
        await current.controller.approveVerification();
        const outcome = await withTimeout(current.ended, verificationTimeoutMs);
        if (outcome !== 'done') throw new MatrixAdapterError(outcome === 'cancelled' ? 'verification-cancelled' : 'verification-failed');
      } finally {
        if (verification === current) verification = undefined;
      }
      // The check ran against the key in the local store, so that is the key it proved.
      const proved = (await client?.encryption().userIdentity(current.userId, false).catch(() => undefined))?.masterKey();
      if (proved) await rememberCheckedKey(current.userId, proved);
      // Also keep reading the SDK's own trust, which follows once it re-reads the contact's key.
      void settleTrust(current.userId);
    },

    async ownContactQr(): Promise<string> {
      const { client: c } = need();
      const userId = c.userId();
      const masterKey = (await c.encryption().userIdentity(userId, true))?.masterKey();
      if (!masterKey) throw new MatrixAdapterError('no-identity');
      return JSON.stringify({ v: 1, type: 'afribit.chat.contact', userId, verification: masterKey });
    },

    async verifyContactQr(payload: string): Promise<{ userId: string; verified: boolean }> {
      const { client: c } = need();
      const contact = readContact(payload);
      const identity = await c.encryption().userIdentity(contact.userId, true);
      const masterKey = identity?.masterKey();
      if (!identity || !masterKey) throw new MatrixAdapterError('no-identity');
      if (masterKey !== contact.verification) throw new MatrixAdapterError('contact-key-mismatch');
      return { userId: contact.userId, verified: identity.isVerified() || (await loadCheckedKeys())[contact.userId] === masterKey };
    },

    async loadImage(roomId: string, messageId: string, limits: { maxBytes: number; allowedTypes: readonly string[] }): Promise<string> {
      const { client: c } = need();
      const state = room(roomId);
      const found = state.items.map((item) => projectItem(roomId, item)).find((p) => p?.message.id === messageId && p.imageSource);
      if (!found?.imageSource || !found.message.image) throw new MatrixAdapterError('no-image');
      const { mimeType, bytes } = found.message.image;
      if (!limits.allowedTypes.includes(mimeType) || (bytes !== undefined && bytes > limits.maxBytes)) throw new MatrixAdapterError('media-rejected');
      // The SDK downloads the ciphertext and decrypts it with the key from the encrypted event.
      const plain = new Uint8Array(await c.getMediaContent(found.imageSource));
      if (plain.byteLength === 0 || plain.byteLength > limits.maxBytes) throw new MatrixAdapterError('media-rejected');
      let s = '';
      for (let i = 0; i < plain.length; i += 0x8000) s += String.fromCharCode(...plain.subarray(i, i + 0x8000));
      return `data:${mimeType};base64,${globalThis.btoa(s)}`;
    },

    async sendEncryptedImage(roomId: string, limits: { maxDimension: number; maxBytes: number; allowedTypes: readonly string[] }) {
      const { sdk: s } = need();
      const state = room(roomId);
      if (state.info?.encryptionState !== s.EncryptionState.Encrypted) throw new MatrixAdapterError('send-failed');
      if (!deps.pickImage) throw new MatrixAdapterError('no-media');
      const picked = await deps.pickImage(limits);
      if (!picked) return;
      if (!limits.allowedTypes.includes(picked.mimeType) || picked.bytes <= 0 || picked.bytes > limits.maxBytes
        || picked.width <= 0 || picked.height <= 0 || Math.max(picked.width, picked.height) > limits.maxDimension) {
        throw new MatrixAdapterError('media-rejected');
      }
      await openTimeline(roomId, state);
      // The SDK encrypts the file before upload in an encrypted room; the server only sees ciphertext.
      const handle = state.timeline!.sendImage(
        { source: s.UploadSource.File.new({ filename: storePath(picked.path).replace(/\/$/, '') }) },
        undefined,
        { width: BigInt(picked.width), height: BigInt(picked.height), mimetype: picked.mimeType, size: BigInt(picked.bytes), blurhash: PHOTO_PLACEHOLDER_BLURHASH, isAnimated: false },
      );
      await handle.join();
    },

    async publishPayAddress(address: string | null) {
      const { sdk: s, client: c } = need();
      const value = address === null ? null : reusableReceiveAddress(address);
      if (address !== null && value === null) throw new MatrixAdapterError('invalid-address');
      const me = c.userId();
      for (const [id, state] of [...rooms]) {
        if (!directPeer(state) || state.info?.membership !== s.Membership.Joined || state.info.encryptionState !== s.EncryptionState.Encrypted) continue;
        if (payShared.has(id) && payShared.get(id) === value) continue;
        try {
          if (payAddressIn(await readPayEntry(id, me)) !== value) {
            await state.room.sendStateEventRaw(PAY_EVENT, me, JSON.stringify(value ? { v: 1, address: value } : { v: 1 }));
          }
          payShared.set(id, value);
        } catch {
          // Off the mesh or refused: the next call tries this room again.
        }
      }
    },

    async contactAddress(userId: string) {
      const { sdk: s } = need();
      for (const [id, state] of [...rooms]) {
        if (directPeer(state) !== userId || state.info?.membership !== s.Membership.Joined) continue;
        // A contact whose keys changed gets no address until they are checked again.
        if (state.peer === 'changed') return null;
        const address = payAddressIn(await readPayEntry(id, userId).catch(() => null));
        if (address) return address;
      }
      return null;
    },

    async stop() {
      await endVerification();
      entriesHandle?.cancel(); entriesHandle = undefined; entriesResult = undefined;
      for (const state of rooms.values()) state.handle?.cancel();
      rooms.clear();
      for (const [id, wait] of pending) { pending.delete(id); wait.reject(new MatrixAdapterError('not-open')); }
      if (sync && syncing) await sync.stop().catch(() => undefined);
      syncing = false; sync = undefined; client = undefined; verifier = undefined;
      openSession = undefined; payShared.clear();
    },

    async wipe() {
      await port.stop();
      const dir = dataDir;
      sealKey = undefined; dataDir = undefined; checkedKeys = undefined;
      await Promise.all([deps.secrets.remove(STORE_PASS), deps.secrets.remove(SEAL_KEY), deps.secrets.remove(OWNER), deps.secrets.remove(CHECKED_KEYS)]);
      if (dir) await deps.removeDir(dir);
    },
  };
  return port;
}
