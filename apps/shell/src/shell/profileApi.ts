import { createMeshPassClient } from '@afribit/kernel';
import { useEffect, useState } from 'react';
import { loadMeshCredentials } from './meshCredentials';
import { MESH_BASE_URL, countActivePasses } from './meshPasses';
import type { SettingsPatch, ShellSettings } from './settingsCore';
import { useShell } from './ShellProvider';

/**
 * The shell API the Profile screens build on. Screens call
 * these and never touch storage, the keychain or the lock themselves.
 */
export { confirmWithDeviceLock, askDeviceLock, type DeviceLockResult } from './deviceLock';
export type { SettingsPatch, ShellSettings } from './settingsCore';

/** Profile → Settings, Privacy, Notifications, Sounds. `update` merges, so pass only what changed. */
export function useSettings(): { readonly settings: ShellSettings; update(patch: SettingsPatch): Promise<void> } {
  const { settings, updateSettings } = useShell();
  return { settings, update: updateSettings };
}

/** Avatar, the backup flag, and the two reset actions. */
export function useProfileActions(): {
  updateProfile(patch: { readonly avatarId?: string | null; readonly avatarMotion?: boolean }): Promise<void>;
  markIdentityBackedUp(): Promise<void>;
  /** Settings only. Identity, wallet, passes and chats stay. */
  resetSettings(): Promise<void>;
  /** Everything on this phone: identity key, app data, Mesh sign-in, settings. Ask first (device lock + typed word). */
  eraseAccount(): Promise<void>;
} {
  const { updateProfile, markIdentityBackedUp, resetSettings, resetSetup } = useShell();
  return { updateProfile, markIdentityBackedUp, resetSettings, eraseAccount: resetSetup };
}

export interface ResetSummary {
  /** The recovery key was shown and the person said they saved it. */
  readonly identityBackedUp: boolean;
  /** Active Mesh passes on this phone's sign-in: 0 when not joined, null while loading or when the Mesh could not be asked. */
  readonly activePasses: number | null;
  readonly loading: boolean;
}

/** What "Remove everything" would lose, for the reset flow's checklist. */
export function useResetSummary(): ResetSummary {
  const { setup } = useShell();
  const [activePasses, setActivePasses] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    void (async () => {
      let count: number | null = null;
      try {
        const credentials = await loadMeshCredentials();
        if (!credentials) {
          count = 0;
        } else {
          const client = createMeshPassClient({ baseUrl: MESH_BASE_URL, session: credentials.session, deviceKey: credentials.deviceKey, fetch });
          const result = await client.listPasses();
          count = result.ok ? countActivePasses(result.value, Date.now()) : null;
        }
      } catch {
        count = null;
      }
      if (live) {
        setActivePasses(count);
        setLoading(false);
      }
    })();
    return () => { live = false; };
  }, []);

  return { identityBackedUp: setup.identityBackedUp, activePasses, loading };
}
