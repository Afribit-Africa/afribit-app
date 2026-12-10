import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { bytesToHex, hexToBytes } from '@noble/ciphers/utils.js';
import { getRandomBytes, randomUUID } from 'expo-crypto';
import { deleteAsync, EncodingType, readAsStringAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchCameraAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import type { CapabilityIntent, CapabilityOutcome } from '@afribit/feature-sdk';
import { ensureFeatureDataDir } from './featureData';
import { featureVault } from './vault';

const vault = featureVault('tasks');
let key: Promise<string> | undefined;

async function loadPhotoKey(create: boolean): Promise<string> {
  if (key) return key;
  const stored = await vault.get('photo-key');
  if (stored) return stored;
  if (!create) throw new Error('Photo key unavailable');
  key ??= (async () => {
    const fresh = bytesToHex(getRandomBytes(32));
    await vault.put('photo-key', fresh);
    return fresh;
  })();
  try {
    return await key;
  } finally {
    key = undefined;
  }
}

export async function taskPhoto(intent: Extract<CapabilityIntent, { kind: 'media.taskPhoto' }>, requestId: string): Promise<CapabilityOutcome> {
  const dir = await ensureFeatureDataDir('tasks');
  if (intent.action === 'capture') {
    if (!(await requestCameraPermissionsAsync()).granted) return { requestId, status: 'unavailable', reason: 'camera-permission' };
    const result = await launchCameraAsync({ mediaTypes: ['images'], exif: false });
    if (result.canceled) return { requestId, status: 'cancelled' };
    const asset = result.assets[0];
    if (!asset) return { requestId, status: 'failed', code: 'camera-file' };
    let processed: string | undefined;
    try {
      const manipulator = ImageManipulator.manipulate(asset.uri);
      if (Math.max(asset.width, asset.height) > 1280) {
        manipulator.resize(asset.width >= asset.height ? { width: 1280 } : { height: 1280 });
      }
      const rendered = await manipulator.renderAsync();
      const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
      processed = saved.uri;
      const photo = await readAsStringAsync(saved.uri, { encoding: EncodingType.Base64 });
      if (photo.length > 1_400_000) return { requestId, status: 'failed', code: 'photo-too-large' };
      const id = randomUUID();
      const nonce = getRandomBytes(24);
      const cipher = xchacha20poly1305(hexToBytes(await loadPhotoKey(true)), nonce, new TextEncoder().encode(id));
      await writeAsStringAsync(dir + id + '.photo', bytesToHex(nonce) + bytesToHex(cipher.encrypt(new TextEncoder().encode(photo))));
      return { requestId, status: 'completed', data: { kind: 'media.photo', id } };
    } finally {
      await deleteAsync(asset.uri, { idempotent: true });
      if (processed) await deleteAsync(processed, { idempotent: true });
    }
  }
  const path = dir + intent.id + '.photo';
  if (intent.action === 'remove') {
    await deleteAsync(path, { idempotent: true });
    return { requestId, status: 'completed' };
  }
  const sealed = await readAsStringAsync(path);
  const cipher = xchacha20poly1305(hexToBytes(await loadPhotoKey(false)), hexToBytes(sealed.slice(0, 48)), new TextEncoder().encode(intent.id));
  const base64 = new TextDecoder().decode(cipher.decrypt(hexToBytes(sealed.slice(48))));
  return { requestId, status: 'completed', data: { kind: 'media.photoData', base64 } };
}
