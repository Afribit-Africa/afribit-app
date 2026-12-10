import * as LocalAuthentication from 'expo-local-authentication';

export type DeviceLockResult = 'confirmed' | 'no-lock' | 'cancelled';

/**
 * Asks for the phone's own lock (fingerprint, face, PIN or pattern) before something that cannot
 * be undone or that shows a secret: erasing the account, showing the recovery key.
 *
 * A phone with no screen lock at all has nothing to ask, so it returns `no-lock` and the caller
 * relies on its own typed confirmation; the screen should say that setting a screen lock keeps
 * the key safer. Any failure to ask counts as `cancelled`, never as consent.
 */
export async function askDeviceLock(reason: string): Promise<DeviceLockResult> {
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    if (level === LocalAuthentication.SecurityLevel.NONE) return 'no-lock';
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason, disableDeviceFallback: false });
    return result.success ? 'confirmed' : 'cancelled';
  } catch {
    return 'cancelled';
  }
}

/** `true` when the person passed the phone's lock, or the phone has no lock to pass. */
export async function confirmWithDeviceLock(reason: string): Promise<boolean> {
  return (await askDeviceLock(reason)) !== 'cancelled';
}
