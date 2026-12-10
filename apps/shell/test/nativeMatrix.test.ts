import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { describe, expect, it } from 'vitest';
import { applyDiff, createNativeMatrixPort, initialsOf, MatrixAdapterError, PAY_EVENT, PHOTO_PLACEHOLDER_BLURHASH, projectItem, storePath, type NativeMatrixDeps } from '../src/chat/nativeMatrix';
import { STORAGE_KEY_PATTERN } from '@afribit/feature-sdk';

/** The shell's secure storage refuses keys outside STORAGE_KEY_PATTERN; so does this fake. */
function keyOk(name: string): string {
  if (!STORAGE_KEY_PATTERN.test(name)) throw new Error('invalid key');
  return name;
}

const SESSION = { homeserver: 'https://chat.mesh.test', userId: '@a_1:chat.mesh.test', deviceId: 'DEV1', accessToken: 'token' };
const ROOM = '!r:chat.mesh.test';

type Listener = { onUpdate(diffs: unknown[]): void };

/** An own text item, or someone else's, in the SDK's tagged-enum shape. */
function textItem(body: string, opts: { own?: boolean; txn?: string; eventId?: string; send?: 'NotSentYet' | 'Sent' | 'SendingFailed' } = {}) {
  const ref = opts.txn ? { tag: 'TransactionId', inner: { transactionId: opts.txn } } : { tag: 'EventId', inner: { eventId: opts.eventId ?? '$e' } };
  const localSendState = opts.send ? { tag: opts.send, inner: opts.send === 'Sent' ? { eventId: opts.eventId } : {} } : undefined;
  const event = {
    eventOrTransactionId: ref, sender: opts.own ? SESSION.userId : '@b:chat.mesh.test', senderProfile: { tag: 'Ready', inner: { displayName: 'Bee' } },
    isOwn: Boolean(opts.own), timestamp: 1000n, readReceipts: new Map(), localSendState,
    content: { tag: 'MsgLike', inner: { content: { kind: { tag: 'Message', inner: { content: { msgType: { tag: 'Text', inner: { content: { body } } } } } } } } },
  };
  return { asEvent: () => event };
}

/** Someone else's photo in the SDK's tagged-enum shape; the source stands for the encrypted file. */
function imageItem(eventId: string, info: { mimetype?: string; width?: bigint; height?: bigint; size?: bigint }, caption?: string) {
  const image = {
    filename: 'p.jpg', ...(caption ? { caption } : {}), info,
    source: { url: () => `mxc://chat.mesh.test/${eventId}`, toJson: () => '{"file":{"key":"SECRETKEY"}}' },
  };
  const event = {
    eventOrTransactionId: { tag: 'EventId', inner: { eventId } }, sender: '@b:chat.mesh.test', senderProfile: { tag: 'Ready', inner: { displayName: 'Bee' } },
    isOwn: false, timestamp: 2000n, readReceipts: new Map(), localSendState: undefined,
    content: { tag: 'MsgLike', inner: { content: { kind: { tag: 'Message', inner: { content: { msgType: { tag: 'Image', inner: { content: image } } } } } } } },
  };
  return { asEvent: () => event };
}

type Delegate = Record<string, (...args: unknown[]) => void>;

function fakeSdk() {
  const timelineListeners: Listener[] = [];
  const calls: string[] = [];
  const images: unknown[][] = [];
  const media = new Map<string, Uint8Array>();
  const flags = { e2eeWaited: false };
  const identities = new Map<string, { masterKey: string | undefined; verified: boolean; violation?: boolean }>([
    [SESSION.userId, { masterKey: 'OWNMASTERKEY0123456789abcdefghijklmnopqrstu', verified: true }],
    ['@b:chat.mesh.test', { masterKey: 'BEEMASTERKEY0123456789abcdefghijklmnopqrstu', verified: false }],
  ]);
  let delegate: Delegate | undefined;
  let delegateSets = 0;
  const controller = {
    setDelegate: (d: Delegate | undefined) => { delegate = d; delegateSets += 1; },
    requestUserVerification: async (u: string) => { calls.push(`request ${u}`); },
    startSasVerification: async () => { calls.push('sas'); },
    approveVerification: async () => { calls.push('approve'); },
    declineVerification: async () => { calls.push('decline'); },
    cancelVerification: async () => { calls.push('cancel'); },
  };
  const sent: string[] = [];
  const info = { id: ROOM, membership: 1, isDirect: true, heroes: [{ userId: '@b:chat.mesh.test' }], displayName: 'Bee Kay', encryptionState: 0, numUnreadMessages: 2n, joinedMembersCount: 2n };
  const timeline = {
    addListener: async (l: Listener) => { timelineListeners.push(l); return { cancel() {} }; },
    paginateBackwards: async () => true,
    send: async (content: { body: string }) => { sent.push(content.body); return {}; },
    sendReadReceipt: async () => undefined,
    sendImage: (...args: unknown[]) => { images.push(args); return { join: async () => undefined, cancel() {} }; },
  };
  /** Room state by "type|stateKey", as JSON content. */
  const roomState = new Map<string, string>();
  const stateWrites: string[][] = [];
  const room = {
    id: () => ROOM, roomInfo: async () => info, subscribeToRoomInfoUpdates: () => ({ cancel() {} }), timeline: async () => timeline, inviteUserById: async () => undefined, leave: async () => undefined,
    sendStateEventRaw: async (type: string, key: string, content: string) => { stateWrites.push([type, key, content]); roomState.set(`${type}|${key}`, content); return '$state'; },
  };
  const syncService = { start: async () => undefined, stop: async () => undefined, roomListService: () => ({ allRooms: async () => ({ entriesWithDynamicAdapters: () => ({ controller: () => ({ setFilter: () => true }), entriesStream: () => ({ cancel() {} }) }) }) }) };
  const client = {
    restoreSession: async () => undefined, deviceId: () => 'DEV1', userId: () => SESSION.userId, syncService: () => ({ finish: async () => syncService }),
    rooms: () => [room], getRoom: () => room, accountData: async () => undefined, setAccountData: async () => undefined,
    displayName: async () => '', setDisplayName: async () => undefined, ignoreUser: async () => undefined, createRoom: async () => ROOM,
    encryption: () => ({
      recoveryState: () => 2, backupExistsOnServer: async () => false, recover: async () => undefined, enableRecovery: async () => 'k',
      waitForE2eeInitializationTasks: async () => { flags.e2eeWaited = true; },
      userIdentity: async (u: string) => {
        const i = identities.get(u);
        return i ? { masterKey: () => i.masterKey, isVerified: () => i.verified, hasVerificationViolation: () => Boolean(i.violation) } : undefined;
      },
    }),
    getMediaContent: async (source: { url(): string }) => { const bytes = media.get(source.url()); if (!bytes) throw new Error('404'); return bytes.slice().buffer; },
    getSessionVerificationController: async () => controller,
  };
  const builder = (): unknown => { const proxy: unknown = new Proxy({}, { get: (_t, key) => (key === 'build' ? async () => client : key === 'then' ? undefined : () => proxy) }); return proxy; };
  class Builder { constructor() { return builder() as Builder; } }
  const sdk = {
    Membership: { Joined: 1 }, EncryptionState: { Encrypted: 0 }, RecoveryState: { Unknown: 0, Enabled: 1, Disabled: 2, Incomplete: 3 },
    SqliteStoreBuilder: Builder, ClientBuilder: Builder, Session: { create: (s: unknown) => s }, SlidingSyncVersionBuilder: { Native: 1 }, SlidingSyncVersion: { Native: 1 },
    messageEventContentFromMarkdown: (body: string) => ({ body }), RoomListEntriesDynamicFilterKind: { All: { new: (x: unknown) => x } },
    CreateRoomParameters: { create: (x: unknown) => x }, RoomVisibility: { Private: class {} }, RoomPreset: { PrivateChat: 0, TrustedPrivateChat: 2 }, ReceiptType: { Read: 0 },
    UploadSource: { File: { new: (x: { filename: string }) => ({ tag: 'File', inner: x }) } },
  };
  const emit = (name: string, ...args: unknown[]) => delegate?.[name]?.(...args);
  /** The homeserver's GET /rooms/{id}/state/{type}/{key}, over the fake room state. */
  const requests: { url: string; init: { headers: Record<string, string>; redirect: string } }[] = [];
  const fetch: NonNullable<NativeMatrixDeps['fetch']> = async (url, init) => {
    requests.push({ url, init });
    const m = /\/rooms\/([^/]+)\/state\/([^/]+)\/([^/]+)$/.exec(url);
    const content = m && decodeURIComponent(m[1]!) === ROOM ? roomState.get(`${m[2]}|${decodeURIComponent(m[3]!)}`) : undefined;
    return content === undefined ? { status: 404, ok: false, json: async () => ({ errcode: 'M_NOT_FOUND' }) } : { status: 200, ok: true, json: async () => JSON.parse(content) as unknown };
  };
  return { sdk, info, sent, calls, images, identities, media, flags, emit, roomState, stateWrites, fetch, requests, hasDelegate: () => !!delegate, delegateSets: () => delegateSets, push: (diffs: unknown[]) => { for (const l of timelineListeners) l.onUpdate(diffs); } };
}

function deps(sdk: unknown, store = new Map<string, string>(), removed: string[] = []): NativeMatrixDeps {
  let counter = 0;
  return {
    loadSdk: async () => sdk as never,
    secrets: { get: async (n) => store.get(keyOk(n)) ?? null, put: async (n, v) => { store.set(keyOk(n), v); }, remove: async (n) => { store.delete(keyOk(n)); } },
    aead: { seal: (k, n, p, ad) => xchacha20poly1305(k, n, ad).encrypt(p), open: (k, n, s, ad) => xchacha20poly1305(k, n, ad).decrypt(s) },
    randomBytes: (len) => Uint8Array.from({ length: len }, () => (counter++ * 37 + 11) & 0xff),
    removeDir: async (p) => { removed.push(p); },
    sendTimeoutMs: 500,
  };
}

describe('applyDiff', () => {
  it('applies every vector diff the SDK sends', () => {
    let l: string[] = [];
    l = applyDiff(l, { tag: 'Append', inner: { values: ['a', 'b'] } });
    l = applyDiff(l, { tag: 'PushFront', inner: { value: 'z' } });
    l = applyDiff(l, { tag: 'PushBack', inner: { value: 'c' } });
    l = applyDiff(l, { tag: 'Insert', inner: { index: 1, value: 'y' } });
    l = applyDiff(l, { tag: 'Set', inner: { index: 0, value: 'Z' } });
    expect(l).toEqual(['Z', 'y', 'a', 'b', 'c']);
    l = applyDiff(l, { tag: 'Remove', inner: { index: 1 } });
    l = applyDiff(l, { tag: 'PopFront' });
    l = applyDiff(l, { tag: 'PopBack' });
    expect(l).toEqual(['a', 'b']);
    expect(applyDiff(l, { tag: 'Truncate', inner: { length: 1 } })).toEqual(['a']);
    expect(applyDiff(l, { tag: 'Reset', inner: { values: ['q'] } })).toEqual(['q']);
    expect(applyDiff(l, { tag: 'Clear' })).toEqual([]);
  });
});

describe('projectItem', () => {
  it('turns a text event into a message and ignores everything else', () => {
    expect(projectItem(ROOM, textItem('hi', { eventId: '$1' }) as never)?.message).toMatchObject({ id: '$1', text: 'hi', own: false, status: 'delivered', senderName: 'Bee' });
    expect(projectItem(ROOM, { asEvent: () => undefined } as never)).toBeNull();
    const notText = textItem('x') as { asEvent(): { content: unknown } };
    notText.asEvent().content = { tag: 'MsgLike', inner: { content: { kind: { tag: 'UnableToDecrypt' } } } };
    expect(projectItem(ROOM, notText as never)).toBeNull();
  });

  it('turns a photo into a message with its size and caption, and never exposes the encrypted source', () => {
    const p = projectItem(ROOM, imageItem('$p', { mimetype: 'image/jpeg', width: 640n, height: 480n, size: 1234n }, 'At the market') as never);
    expect(p?.message).toMatchObject({ id: '$p', text: 'At the market', image: { mimeType: 'image/jpeg', width: 640, height: 480, bytes: 1234 } });
    expect(JSON.stringify(p?.message)).not.toMatch(/SECRETKEY|mxc:/);
    expect(p?.imageSource?.url()).toBe('mxc://chat.mesh.test/$p');
    expect(projectItem(ROOM, imageItem('$q', {}) as never)?.message).toMatchObject({ text: '', image: { mimeType: '' } });
  });

  it('follows an own message from local echo to sent or failed', () => {
    expect(projectItem(ROOM, textItem('m', { own: true, txn: 't1', send: 'NotSentYet' }) as never)?.message.status).toBe('sending');
    const sent = projectItem(ROOM, textItem('m', { own: true, txn: 't1', send: 'Sent', eventId: '$9' }) as never);
    expect(sent?.sentEventId).toBe('$9');
    expect(projectItem(ROOM, textItem('m', { own: true, txn: 't1', send: 'SendingFailed' }) as never)?.message.status).toBe('failed');
  });
});

describe('storePath', () => {
  it('turns the file:// data directory into the filesystem path the Rust store needs', () => {
    expect(storePath('file:///data/user/0/africa.afribit.os/files/features/chat/')).toBe('/data/user/0/africa.afribit.os/files/features/chat/');
    expect(storePath('file:///data/My%20Files/features/chat')).toBe('/data/My Files/features/chat/');
    expect(storePath('/already/a/path/')).toBe('/already/a/path/');
    expect(() => storePath('relative/dir/')).toThrow(MatrixAdapterError);
  });
});

describe('initialsOf', () => {
  it('uses the first and last word, and never returns an empty string', () => {
    expect(initialsOf('Bee Kay Ell')).toBe('BE');
    expect(initialsOf('otieno')).toBe('O');
    expect(initialsOf('  ')).toBe('?');
  });
});

describe('createNativeMatrixPort', () => {
  it('seals and unseals, and refuses another associated data or a tampered value', async () => {
    const { sdk } = fakeSdk();
    const port = createNativeMatrixPort(deps(sdk));
    await port.open({ dataDir: '/d/features/chat/', owner: 'npub1a', session: SESSION });
    const sealed = await port.seal('secret text', 'outbox:1');
    expect(sealed).not.toContain('secret');
    expect(await port.unseal(sealed, 'outbox:1')).toBe('secret text');
    await expect(port.unseal(sealed, 'outbox:2')).rejects.toBeInstanceOf(MatrixAdapterError);
    await expect(port.unseal(sealed.slice(0, -2) + 'AA', 'outbox:1')).rejects.toBeInstanceOf(MatrixAdapterError);
  });

  it('waits for the SDK to set up this account’s identity before Chat uses it', async () => {
    const fake = fakeSdk();
    await openPort(fake);
    expect(fake.flags.e2eeWaited).toBe(true);
  });

  it('refuses to open a store recorded for another identity', async () => {
    const { sdk } = fakeSdk();
    const store = new Map<string, string>();
    await createNativeMatrixPort(deps(sdk, store)).open({ dataDir: '/d/', owner: 'npub1a', session: SESSION });
    await expect(createNativeMatrixPort(deps(sdk, store)).open({ dataDir: '/d/', owner: 'npub1b', session: SESSION })).rejects.toMatchObject({ reason: 'owner-mismatch' });
  });

  it('projects joined rooms and resolves a send with the server event id from its echo', async () => {
    const fake = fakeSdk();
    const port = createNativeMatrixPort(deps(fake.sdk));
    let latest: readonly { id: string; kind: string; unread: number; encrypted: boolean; peerUserId?: string; messages: readonly unknown[] }[] = [];
    port.subscribe((rooms) => { latest = rooms; });
    await port.open({ dataDir: '/d/', owner: 'npub1a', session: SESSION });
    await port.sync();
    expect(latest).toHaveLength(1);
    expect(latest[0]).toMatchObject({ id: ROOM, kind: 'direct', unread: 2, encrypted: true, peerUserId: '@b:chat.mesh.test' });

    const sending = port.sendEncrypted(ROOM, 'hello', 'our-txn');
    await new Promise((r) => setTimeout(r, 0));
    expect(fake.sent).toEqual(['hello']);
    fake.push([{ tag: 'PushBack', inner: { value: textItem('hello', { own: true, txn: 'sdk-txn', send: 'NotSentYet' }) } }]);
    fake.push([{ tag: 'Set', inner: { index: 0, value: textItem('hello', { own: true, txn: 'sdk-txn', send: 'Sent', eventId: '$sent' }) } }]);
    await expect(sending).resolves.toEqual({ eventId: '$sent' });
  });

  it('resolves a send whose remote echo replaced the local one before it was seen as sent', async () => {
    const fake = fakeSdk();
    const port = createNativeMatrixPort(deps(fake.sdk));
    await port.open({ dataDir: '/d/', owner: 'npub1a', session: SESSION });
    await port.sync();
    fake.push([{ tag: 'PushBack', inner: { value: textItem('again', { own: true, eventId: '$old' }) } }]);
    const sending = port.sendEncrypted(ROOM, 'again', 'our-txn');
    await new Promise((r) => setTimeout(r, 0));
    fake.push([{ tag: 'PushBack', inner: { value: textItem('again', { own: true, txn: 'sdk-txn', send: 'NotSentYet' }) } }]);
    fake.push([{ tag: 'Set', inner: { index: 1, value: textItem('again', { own: true, eventId: '$remote' }) } }]);
    await expect(sending).resolves.toEqual({ eventId: '$remote' });
  });

  it('fails a send whose echo never arrives, and one the SDK marks failed', async () => {
    const fake = fakeSdk();
    const port = createNativeMatrixPort(deps(fake.sdk));
    await port.open({ dataDir: '/d/', owner: 'npub1a', session: SESSION });
    await port.sync();
    await expect(port.sendEncrypted(ROOM, 'lost', 't1')).rejects.toMatchObject({ reason: 'send-timeout' });
    const failing = port.sendEncrypted(ROOM, 'bad', 't2');
    await new Promise((r) => setTimeout(r, 0));
    fake.push([{ tag: 'PushBack', inner: { value: textItem('bad', { own: true, txn: 'x2', send: 'SendingFailed' }) } }]);
    await expect(failing).rejects.toMatchObject({ reason: 'send-failed' });
  });

  it('wipes its secrets and the data directory', async () => {
    const { sdk } = fakeSdk();
    const store = new Map<string, string>();
    const removed: string[] = [];
    const port = createNativeMatrixPort(deps(sdk, store, removed));
    await port.open({ dataDir: '/d/features/chat/', owner: 'npub1a', session: SESSION });
    expect(store.size).toBe(3);
    await port.wipe();
    expect(store.size).toBe(0);
    expect(removed).toEqual(['/d/features/chat/']);
    await expect(port.seal('x', 'y')).rejects.toMatchObject({ reason: 'not-open' });
  });

  it('refuses verification, contact QR and images before it is open', async () => {
    const port = createNativeMatrixPort(deps(fakeSdk().sdk));
    await expect(port.ownContactQr()).rejects.toMatchObject({ reason: 'not-open' });
    await expect(port.verifyContactQr('x')).rejects.toMatchObject({ reason: 'not-open' });
    await expect(port.beginVerification('@b:chat.mesh.test')).rejects.toMatchObject({ reason: 'not-open' });
    await expect(port.sendEncryptedImage(ROOM, { maxDimension: 1, maxBytes: 1, allowedTypes: [] })).rejects.toMatchObject({ reason: 'not-open' });
  });
});

const emojiData = { tag: 'Emojis', inner: { emojis: ['🐶', '🔑', '🌵', '🎸', '🚀', '⚓', '🍎'].map((symbol, i) => ({ symbol: () => symbol, description: () => `e${i}` })), indices: new ArrayBuffer(7) } };
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('a direct room this phone opens', () => {
  it('is direct with its contact straight away, before the SDK flags it from sync', async () => {
    const fake = fakeSdk();
    // The SDK only learns the room is direct when m.direct comes back through sync.
    Object.assign(fake.info, { isDirect: false, heroes: [], displayName: 'Virtual Phone' });
    const port = createNativeMatrixPort(deps(fake.sdk));
    let latest: readonly { id: string; kind: string; peerUserId?: string }[] = [];
    port.subscribe((rooms) => { latest = rooms; });
    await port.open({ dataDir: '/d/', owner: 'npub1a', session: SESSION });
    await port.sync();
    expect(latest[0]).toMatchObject({ id: ROOM, kind: 'group' });

    await port.createEncryptedRoom('', ['@b:chat.mesh.test'], false);
    expect(latest[0]).toMatchObject({ id: ROOM, kind: 'direct', peerUserId: '@b:chat.mesh.test' });
  });

  it('leaves a group as a group', async () => {
    const fake = fakeSdk();
    Object.assign(fake.info, { isDirect: false, heroes: [] });
    const port = createNativeMatrixPort(deps(fake.sdk));
    let latest: readonly { kind: string; peerUserId?: string }[] = [];
    port.subscribe((rooms) => { latest = rooms; });
    await port.open({ dataDir: '/d/', owner: 'npub1a', session: SESSION });
    await port.sync();
    await port.createEncryptedRoom('Market', ['@b:chat.mesh.test', '@c:chat.mesh.test'], true);
    expect(latest[0]).toMatchObject({ kind: 'group' });
    expect(latest[0]?.peerUserId).toBeUndefined();
  });
});

async function openPort(fake: ReturnType<typeof fakeSdk>, extra: Partial<NativeMatrixDeps> = {}) {
  const port = createNativeMatrixPort({ ...deps(fake.sdk), verificationTimeoutMs: 300, ...extra });
  await port.open({ dataDir: 'file:///data/chat/', owner: 'npub1owner', session: SESSION });
  await port.sync();
  return port;
}

describe('emoji verification', () => {
  it('requests, starts SAS once the other phone accepts, shows the emoji, and finishes on a match', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    const started = port.beginVerification('@b:chat.mesh.test');
    await tick();
    expect(fake.calls).toEqual(['request @b:chat.mesh.test']);
    fake.emit('didAcceptVerificationRequest');
    await tick();
    expect(fake.calls).toContain('sas');
    fake.emit('didReceiveVerificationData', emojiData);
    const challenge = await started;
    expect(challenge.emoji).toHaveLength(7);
    expect(challenge.emoji[0]).toEqual({ symbol: '🐶', label: 'e0' });
    const confirmed = port.confirmVerification(challenge.id, true);
    await tick();
    expect(fake.calls).toContain('approve');
    fake.emit('didFinish');
    await confirmed;
    // A late second callback (the SDK reports Done from both the request and the SAS) is ignored.
    fake.emit('didFinish');
    expect(fake.delegateSets()).toBe(1);
  });

  it('never replaces or clears the SDK delegate, which would deadlock with a callback in flight', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    const first = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', emojiData);
    const a = await first;
    await port.confirmVerification(a.id, false);
    const second = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', emojiData);
    const b = await second;
    expect(b.id).not.toBe(a.id);
    expect(fake.delegateSets()).toBe(1);
    expect(fake.hasDelegate()).toBe(true);
  });

  it('a callback after the flow ended reaches nobody', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    const started = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', emojiData);
    const challenge = await started;
    await port.confirmVerification(challenge.id, false);
    expect(() => { fake.emit('didCancel'); fake.emit('didFinish'); fake.emit('didAcceptVerificationRequest'); }).not.toThrow();
    await tick();
    expect(fake.calls.filter((c) => c === 'sas')).toHaveLength(0);
  });

  it('declines on a mismatch and trusts nothing', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    const started = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', emojiData);
    const challenge = await started;
    await port.confirmVerification(challenge.id, false);
    expect(fake.calls).toContain('decline');
    expect(fake.calls).not.toContain('approve');
    await expect(port.confirmVerification(challenge.id, true)).rejects.toMatchObject({ reason: 'no-verification' });
  });

  it('fails when the other phone cancels, fails, or never answers', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    const cancelled = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didCancel');
    await expect(cancelled).rejects.toMatchObject({ reason: 'verification-cancelled' });

    const silent = port.beginVerification('@b:chat.mesh.test');
    await expect(silent).rejects.toMatchObject({ reason: 'verification-timeout' });
    expect(fake.calls.filter((c) => c === 'cancel').length).toBeGreaterThan(0);

    const approved = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', emojiData);
    const challenge = await approved;
    const confirm = port.confirmVerification(challenge.id, true);
    await tick();
    fake.emit('didFail');
    await expect(confirm).rejects.toMatchObject({ reason: 'verification-failed' });
  });

  it('shows the numbers an older client sends instead of emoji', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    const started = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', { tag: 'Decimals', inner: { values: [1234, 5678, 9012] } });
    expect((await started).emoji.map((e) => e.symbol)).toEqual(['1234', '5678', '9012']);
  });

  it('a new verification cancels the one in progress', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    const first = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', emojiData);
    const old = await first;
    const second = port.beginVerification('@b:chat.mesh.test');
    await tick();
    expect(fake.calls).toContain('cancel');
    await expect(port.confirmVerification(old.id, true)).rejects.toMatchObject({ reason: 'no-verification' });
    fake.emit('didCancel');
    await expect(second).rejects.toMatchObject({ reason: 'verification-cancelled' });
  });
});

describe('contact QR', () => {
  it('carries this account and its master key', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    expect(JSON.parse(await port.ownContactQr())).toEqual({ v: 1, type: 'afribit.chat.contact', userId: SESSION.userId, verification: 'OWNMASTERKEY0123456789abcdefghijklmnopqrstu' });
    fake.identities.get(SESSION.userId)!.masterKey = undefined;
    await expect(port.ownContactQr()).rejects.toMatchObject({ reason: 'no-identity' });
  });

  it('checks the scanned key against the server and never verifies by itself', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    const qr = (verification: string, userId = '@b:chat.mesh.test') => JSON.stringify({ v: 1, type: 'afribit.chat.contact', userId, verification });
    expect(await port.verifyContactQr(qr('BEEMASTERKEY0123456789abcdefghijklmnopqrstu'))).toEqual({ userId: '@b:chat.mesh.test', verified: false });
    await expect(port.verifyContactQr(qr('SWAPPEDKEY0123456789abcdefghijklmnopqrstuvw'))).rejects.toMatchObject({ reason: 'contact-key-mismatch' });
    await expect(port.verifyContactQr(qr('ANYKEY0123456789abcdef', '@nobody:chat.mesh.test'))).rejects.toMatchObject({ reason: 'no-identity' });
    await expect(port.verifyContactQr('not json')).rejects.toMatchObject({ reason: 'invalid-contact' });
    fake.identities.get('@b:chat.mesh.test')!.verified = true;
    expect((await port.verifyContactQr(qr('BEEMASTERKEY0123456789abcdefghijklmnopqrstu'))).verified).toBe(true);
  });
});

describe('encrypted images', () => {
  const limits = { maxDimension: 1600, maxBytes: 1_000_000, allowedTypes: ['image/jpeg'] };

  it('sends the picked, resized file through the SDK, which encrypts it', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake, { pickImage: async () => ({ path: 'file:///cache/My%20Pic.jpg', mimeType: 'image/jpeg', width: 1600, height: 900, bytes: 200_000 }) });
    await port.sendEncryptedImage(ROOM, limits);
    expect(fake.images).toHaveLength(1);
    const [params, thumb, info] = fake.images[0] as [{ source: { inner: { filename: string } } }, unknown, Record<string, unknown>];
    expect(params.source.inner.filename).toBe('/cache/My Pic.jpg');
    expect(thumb).toBeUndefined();
    expect(info).toMatchObject({ width: 1600n, height: 900n, mimetype: 'image/jpeg', size: 200_000n });
    // The SDK rejects an image with no blurhash (InvalidAttachmentData on the phone).
    expect(info.blurhash).toBe(PHOTO_PLACEHOLDER_BLURHASH);
  });

  it('sends a well-formed placeholder blurhash', () => {
    const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
    const flag = digits.indexOf(PHOTO_PLACEHOLDER_BLURHASH[0]!);
    const components = ((flag % 9) + 1) * (Math.floor(flag / 9) + 1);
    expect([...PHOTO_PLACEHOLDER_BLURHASH].every((ch) => digits.includes(ch))).toBe(true);
    expect(PHOTO_PLACEHOLDER_BLURHASH).toHaveLength(4 + 2 * components);
  });

  it('does nothing when the user cancels, and refuses anything over the limits', async () => {
    const fake = fakeSdk();
    let next: unknown = null;
    const port = await openPort(fake, { pickImage: async () => next as never });
    await port.sendEncryptedImage(ROOM, limits);
    for (const bad of [
      { path: '/c/a.png', mimeType: 'image/png', width: 10, height: 10, bytes: 10 },
      { path: '/c/a.jpg', mimeType: 'image/jpeg', width: 1601, height: 10, bytes: 10 },
      { path: '/c/a.jpg', mimeType: 'image/jpeg', width: 10, height: 10, bytes: 1_000_001 },
    ]) {
      next = bad;
      await expect(port.sendEncryptedImage(ROOM, limits)).rejects.toMatchObject({ reason: 'media-rejected' });
    }
    expect(fake.images).toHaveLength(0);
  });

  it('is unavailable without a picker', async () => {
    const port = await openPort(fakeSdk());
    await expect(port.sendEncryptedImage(ROOM, limits)).rejects.toMatchObject({ reason: 'no-media' });
  });
});

describe('contact verification status', () => {
  type View = readonly { id: string; verification: string; messages: readonly { id: string; image?: unknown }[] }[];
  async function watch(fake: ReturnType<typeof fakeSdk>, store = new Map<string, string>()) {
    const port = createNativeMatrixPort({ ...deps(fake.sdk, store), verificationTimeoutMs: 300, trustSettleMs: 5 });
    const seen: { latest: View } = { latest: [] };
    port.subscribe((rooms) => { seen.latest = rooms as View; });
    await port.open({ dataDir: '/d/', owner: 'npub1a', session: SESSION });
    await port.sync();
    return { port, seen };
  }

  it('shows a direct contact as unverified, verified, or changed, from the SDK identity', async () => {
    const fake = fakeSdk();
    const { seen } = await watch(fake);
    expect(seen.latest[0]?.verification).toBe('unverified');

    fake.identities.get('@b:chat.mesh.test')!.verified = true;
    const fresh = await watch(fake);
    expect(fresh.seen.latest[0]?.verification).toBe('verified');

    fake.identities.get('@b:chat.mesh.test')!.verified = false;
    fake.identities.get('@b:chat.mesh.test')!.violation = true;
    const changed = await watch(fake);
    expect(changed.seen.latest[0]?.verification).toBe('changed');
  });

  it('refreshes the status after a matching emoji check', async () => {
    const fake = fakeSdk();
    const { port, seen } = await watch(fake);
    const started = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', { tag: 'Emojis', inner: { emojis: Array.from({ length: 7 }, (_, i) => ({ symbol: () => 'x', description: () => `e${i}` })) } });
    const challenge = await started;
    const confirmed = port.confirmVerification(challenge.id, true);
    await tick();
    fake.identities.get('@b:chat.mesh.test')!.verified = true;
    fake.emit('didFinish');
    await confirmed;
    await tick();
    expect(seen.latest[0]?.verification).toBe('verified');
  });

  it('shows verified after a finished check even while the SDK has not re-read the key (RC9)', async () => {
    const fake = fakeSdk();
    const store = new Map<string, string>();
    const { port, seen } = await watch(fake, store);
    const started = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', { tag: 'Emojis', inner: { emojis: Array.from({ length: 7 }, (_, i) => ({ symbol: () => 'x', description: () => `e${i}` })) } });
    const challenge = await started;
    const confirmed = port.confirmVerification(challenge.id, true);
    await tick();
    fake.emit('didFinish');
    await confirmed;
    await new Promise((resolve) => setTimeout(resolve, 30));
    // The SDK still says unverified, as it did on the phone, but the check proved this key.
    expect(fake.identities.get('@b:chat.mesh.test')!.verified).toBe(false);
    expect(seen.latest[0]?.verification).toBe('verified');

    // It survives a restart of Chat.
    await port.stop();
    expect((await watch(fake, store)).seen.latest[0]?.verification).toBe('verified');
  });

  it('shows changed when a checked contact later presents a different key', async () => {
    const fake = fakeSdk();
    const store = new Map<string, string>();
    const { port } = await watch(fake, store);
    const started = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', { tag: 'Emojis', inner: { emojis: Array.from({ length: 7 }, (_, i) => ({ symbol: () => 'x', description: () => `e${i}` })) } });
    const confirmed = port.confirmVerification((await started).id, true);
    await tick();
    fake.emit('didFinish');
    await confirmed;
    await port.stop();

    fake.identities.get('@b:chat.mesh.test')!.masterKey = 'NEWMASTERKEY0123456789abcdefghijklmnopqrstu';
    expect((await watch(fake, store)).seen.latest[0]?.verification).toBe('changed');
  });

  it('does not remember a key when the check is declined or wiped', async () => {
    const fake = fakeSdk();
    const store = new Map<string, string>();
    const { port } = await watch(fake, store);
    const started = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', { tag: 'Emojis', inner: { emojis: Array.from({ length: 7 }, (_, i) => ({ symbol: () => 'x', description: () => `e${i}` })) } });
    await port.confirmVerification((await started).id, false);
    expect([...store.keys()].some((k) => k.includes('checked'))).toBe(false);

    const again = port.beginVerification('@b:chat.mesh.test');
    await tick();
    fake.emit('didReceiveVerificationData', { tag: 'Emojis', inner: { emojis: Array.from({ length: 7 }, (_, i) => ({ symbol: () => 'x', description: () => `e${i}` })) } });
    const confirmed = port.confirmVerification((await again).id, true);
    await tick();
    fake.emit('didFinish');
    await confirmed;
    expect([...store.keys()].some((k) => k.includes('checked'))).toBe(true);
    await port.wipe();
    expect(store.size).toBe(0);
  });

  it('names the missing identity instead of starting a check that cannot work', async () => {
    const fake = fakeSdk();
    const { port } = await watch(fake);
    fake.identities.get('@b:chat.mesh.test')!.masterKey = undefined;
    await expect(port.beginVerification('@b:chat.mesh.test')).rejects.toMatchObject({ reason: 'contact-no-identity' });
    fake.identities.get(SESSION.userId)!.masterKey = undefined;
    await expect(port.beginVerification('@b:chat.mesh.test')).rejects.toMatchObject({ reason: 'no-identity' });
    expect(fake.calls.filter((c) => c.startsWith('request'))).toEqual([]);
  });
});

describe('received photos', () => {
  const limits = { maxBytes: 1000, allowedTypes: ['image/jpeg', 'image/png'] };

  it('decrypts a photo through the SDK into a data URI, within the limits', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    fake.media.set('mxc://chat.mesh.test/$p', Uint8Array.from([0xff, 0xd8, 0xff, 0x00]));
    fake.push([{ tag: 'PushBack', inner: { value: imageItem('$p', { mimetype: 'image/jpeg', size: 4n }) } }]);
    expect(await port.loadImage(ROOM, '$p', limits)).toBe('data:image/jpeg;base64,/9j/AA==');
  });

  it('refuses a type or size outside the limits, before and after download', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake);
    fake.media.set('mxc://chat.mesh.test/$big', new Uint8Array(1001));
    fake.media.set('mxc://chat.mesh.test/$lied', new Uint8Array(1001));
    fake.push([{ tag: 'Append', inner: { values: [
      imageItem('$gif', { mimetype: 'image/gif', size: 10n }),
      imageItem('$big', { mimetype: 'image/png', size: 1001n }),
      imageItem('$lied', { mimetype: 'image/png', size: 10n }),
    ] } }]);
    for (const id of ['$gif', '$big', '$lied']) await expect(port.loadImage(ROOM, id, limits)).rejects.toMatchObject({ reason: 'media-rejected' });
    await expect(port.loadImage(ROOM, '$nothing', limits)).rejects.toMatchObject({ reason: 'no-image' });
  });
});

describe('payment addresses in direct rooms (#148)', () => {
  it('puts the own address into the direct room once, and again only when it changes', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake, { fetch: fake.fetch });
    await port.publishPayAddress('me@pay.afribit.africa');
    await port.publishPayAddress('me@pay.afribit.africa');
    expect(fake.stateWrites).toEqual([[PAY_EVENT, SESSION.userId, JSON.stringify({ v: 1, address: 'me@pay.afribit.africa' })]]);
    await port.publishPayAddress('new@pay.afribit.africa');
    await port.publishPayAddress(null);
    expect(fake.stateWrites.map((w) => JSON.parse(w[2]!))).toEqual([{ v: 1, address: 'me@pay.afribit.africa' }, { v: 1, address: 'new@pay.afribit.africa' }, { v: 1 }]);
  });

  it('does not write when the room already holds the value (a restart)', async () => {
    const fake = fakeSdk();
    fake.roomState.set(`${PAY_EVENT}|${SESSION.userId}`, JSON.stringify({ v: 1, address: 'me@pay.afribit.africa' }));
    const port = await openPort(fake, { fetch: fake.fetch });
    await port.publishPayAddress('me@pay.afribit.africa');
    expect(fake.stateWrites).toEqual([]);
    expect(fake.requests[0]!.init.headers.Authorization).toBe(`Bearer ${SESSION.accessToken}`);
    expect(fake.requests[0]!.init.redirect).toBe('error');
  });

  it('refuses to publish an invoice or junk', async () => {
    const fake = fakeSdk();
    const port = await openPort(fake, { fetch: fake.fetch });
    await expect(port.publishPayAddress('lnbc1qqqqqqqqqqqqqqqqqqqqqqqqqq')).rejects.toMatchObject({ reason: 'invalid-address' });
    expect(fake.stateWrites).toEqual([]);
  });

  it("reads the contact's own entry, and gives null when it is missing or invalid", async () => {
    const fake = fakeSdk();
    const port = await openPort(fake, { fetch: fake.fetch });
    expect(await port.contactAddress('@b:chat.mesh.test')).toBeNull();
    fake.roomState.set(`${PAY_EVENT}|@b:chat.mesh.test`, JSON.stringify({ v: 1, address: 'settings/card' }));
    expect(await port.contactAddress('@b:chat.mesh.test')).toBeNull();
    fake.roomState.set(`${PAY_EVENT}|@b:chat.mesh.test`, JSON.stringify({ v: 1, address: 'bee@pay.afribit.africa' }));
    expect(await port.contactAddress('@b:chat.mesh.test')).toBe('bee@pay.afribit.africa');
    // Someone else's room entry is never read as this contact's.
    expect(await port.contactAddress('@c:chat.mesh.test')).toBeNull();
  });

  it('gives no address for a contact whose keys changed', async () => {
    const fake = fakeSdk();
    fake.identities.get('@b:chat.mesh.test')!.violation = true;
    fake.roomState.set(`${PAY_EVENT}|@b:chat.mesh.test`, JSON.stringify({ v: 1, address: 'bee@pay.afribit.africa' }));
    const port = await openPort(fake, { fetch: fake.fetch });
    const seen: unknown[] = [];
    port.subscribe((rooms) => { seen.push(rooms); });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await port.contactAddress('@b:chat.mesh.test')).toBeNull();
  });
});

