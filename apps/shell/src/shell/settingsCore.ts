/**
 * Shell settings (Profile → Settings, Privacy, Notifications, Sounds). Pure so Node tests cover
 * parsing and merging. Stored as one JSON value under the shell's `settings` key.
 *
 * Wired today: `notify.*` (feature notifications and pass reminders), `sounds.*` (the sound of
 * those notifications). Stored for the screens but not yet read by anything: `hideBalances`
 * (the Wallet keeps its own eye toggle), `crashReports` (nothing is reported off the phone),
 * `haptics`.
 */
export interface ShellSettings {
  readonly version: 1;
  readonly hideBalances: boolean;
  readonly crashReports: boolean;
  readonly notify: { readonly payments: boolean; readonly chat: boolean; readonly passes: boolean };
  readonly sounds: { readonly payment: boolean; readonly message: boolean };
  readonly haptics: boolean;
}

/** A change from a settings screen: any top-level field, and any part of `notify` or `sounds`. */
export type SettingsPatch = Partial<Omit<ShellSettings, 'version' | 'notify' | 'sounds'>> & {
  readonly notify?: Partial<ShellSettings['notify']>;
  readonly sounds?: Partial<ShellSettings['sounds']>;
};

export const DEFAULT_SETTINGS: ShellSettings = {
  version: 1,
  hideBalances: false,
  crashReports: false,
  notify: { payments: true, chat: true, passes: true },
  sounds: { payment: true, message: true },
  haptics: true,
};

const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

/** Reads stored settings. Anything missing, of the wrong type or unparseable falls back to the default. */
export function parseSettings(json: string | null): ShellSettings {
  if (!json) return DEFAULT_SETTINGS;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS;
  const v = raw as Record<string, unknown>;
  const notify = (typeof v.notify === 'object' && v.notify !== null ? v.notify : {}) as Record<string, unknown>;
  const sounds = (typeof v.sounds === 'object' && v.sounds !== null ? v.sounds : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    version: 1,
    hideBalances: bool(v.hideBalances, d.hideBalances),
    crashReports: bool(v.crashReports, d.crashReports),
    notify: {
      payments: bool(notify.payments, d.notify.payments),
      chat: bool(notify.chat, d.notify.chat),
      passes: bool(notify.passes, d.notify.passes),
    },
    sounds: { payment: bool(sounds.payment, d.sounds.payment), message: bool(sounds.message, d.sounds.message) },
    haptics: bool(v.haptics, d.haptics),
  };
}

/** Applies a patch. Unknown keys and non-boolean values are ignored, so a screen cannot store junk. */
export function mergeSettings(current: ShellSettings, patch: SettingsPatch): ShellSettings {
  return parseSettings(JSON.stringify({
    ...current,
    ...patch,
    version: 1,
    notify: { ...current.notify, ...patch.notify },
    sounds: { ...current.sounds, ...patch.sounds },
  }));
}

/** Which notification switch governs a feature's notifications, and which sound switch. */
export function notificationPolicy(settings: ShellSettings, featureId: string): { readonly show: boolean; readonly sound: boolean } {
  if (featureId === 'chat') return { show: settings.notify.chat, sound: settings.sounds.message };
  if (featureId === 'wallet') return { show: settings.notify.payments, sound: settings.sounds.payment };
  // Other apps have no switch of their own yet; they follow the onboarding choice only, silently.
  return { show: true, sound: false };
}

let current: ShellSettings = DEFAULT_SETTINGS;

/** The settings now in force, for modules outside React (pass reminders). Set by the ShellProvider. */
export const settingsSnapshot = {
  get: (): ShellSettings => current,
  set: (next: ShellSettings): void => { current = next; },
};
