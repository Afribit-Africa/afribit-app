import { createElement, type ReactNode } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  shell: {
    setup: { locale: 'en', nickname: 'Amani', protection: true, identityBackedUp: false, notifications: 'declined', avatarId: null, avatarMotion: false },
    updateSetup: vi.fn(async () => undefined),
    markIdentityBackedUp: vi.fn(async () => undefined),
    restoreIdentity: vi.fn(async () => ({ ok: true })),
    npub: 'npub1fixture',
    identityError: null,
    connectivity: { state: 'INTERNET', meshTrust: 'none', uplink: 'none', checkedAt: 100 },
    crashes: { quarantined: [] },
    registry: { get: vi.fn(), features: [] },
    meshAlert: null as 'clock' | 'impersonation' | null,
    meshDnsFix: null as { kind: 'vpn'; manufacturer: string } | null,
    probing: false,
    refreshConnectivity: vi.fn(async () => undefined),
    simulatedMesh: false,
    setSimulatedMesh: vi.fn(),
  },
  updateProfile: vi.fn(async () => undefined),
  update: vi.fn(async () => undefined),
  push: vi.fn(),
  back: vi.fn(),
  replace: vi.fn(),
  diagnostics: true,
  revealBackup: vi.fn(async () => 'fixture-only'),
  setScreenSecurity: vi.fn(async () => undefined),
  askBackupLock: vi.fn(async () => 'confirmed'),
  copy: vi.fn(),
  openSettings: vi.fn(async () => undefined),
  ask: vi.fn(async () => 'confirmed'),
  erase: vi.fn(async () => undefined),
  resetSettings: vi.fn(async () => undefined),
  summary: { identityBackedUp: false, activePasses: null as number | null, loading: false },
}));
vi.mock('../src/shell/ShellProvider', () => ({ useShell: () => mocked.shell }));
vi.mock('../src/shell/identity', () => ({ shortNpub: (key: string) => key, revealIdentityBackup: mocked.revealBackup }));
vi.mock('../src/shell/deviceLock', () => ({ askDeviceLock: mocked.askBackupLock }));
vi.mock('../src/shell/screenSecurity', () => ({ screenSecurity: mocked.setScreenSecurity }));
vi.mock('../src/shell/profileApi', () => ({
  askDeviceLock: mocked.ask,
  useProfileActions: () => ({ updateProfile: mocked.updateProfile, eraseAccount: mocked.erase, resetSettings: mocked.resetSettings }),
  useResetSummary: () => mocked.summary,
  useSettings: () => ({
    settings: { notify: { payments: true, chat: true, passes: true }, sounds: { payment: true, message: true } },
    update: mocked.update,
  }),
}));
vi.mock('../src/release-policy', () => ({ FEATURE_LOOK: {}, get DIAGNOSTICS_BUILD() { return mocked.diagnostics; } }));
vi.mock('../modules/afribit-crash-recorder', () => ({ lastCrash: () => null, clearLastCrash: vi.fn() }));
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    router: { push: mocked.push, back: mocked.back, replace: mocked.replace, canGoBack: () => true },
    Redirect: ({ href }: { href: string }) => createElement('ui-redirect', { 'data-href': href }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '0.test' } } }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn(async () => undefined) }));
vi.mock('expo-intent-launcher', () => ({ ActivityAction: { SECURITY_SETTINGS: 'security', WIFI_SETTINGS: 'wifi', DATE_SETTINGS: 'date' }, startActivityAsync: mocked.openSettings }));
vi.mock('../src/shell/meshCredentials', () => ({ loadMeshCredentials: vi.fn(async () => null) }));
vi.mock('../src/shell/MeshDnsCard', () => ({ MeshDnsCard: ({ fix }: { fix: { kind: string } | null }) => {
  return fix ? createElement('ui-card', { testID: `mesh-dns-${fix.kind}` }) : null;
} }));
vi.mock('expo-notifications', () => ({
  getPermissionsAsync: vi.fn(async () => ({ granted: false, canAskAgain: true })),
  requestPermissionsAsync: vi.fn(async () => ({ granted: true, canAskAgain: true })),
}));
vi.mock('react-native', () => ({
  useWindowDimensions: () => ({ width: 360, fontScale: 1 }),
  View: 'rn-view', Pressable: 'rn-pressable', Switch: 'rn-switch', TextInput: 'rn-input',
  Clipboard: { setString: mocked.copy }, StyleSheet: { create: (styles: object) => styles },
  AppState: { addEventListener: () => ({ remove() {} }) },
  BackHandler: { addEventListener: () => ({ remove() {} }) },
  ToastAndroid: { show: vi.fn(), SHORT: 0 },
  Alert: { alert: vi.fn() }, Linking: { openURL: vi.fn(async () => undefined), openSettings: vi.fn(async () => undefined) },
  Platform: { OS: 'android', Version: 35, select: (options: { default?: string }) => options.default }, Share: { share: vi.fn() },
}));
vi.mock('@afribit/design', async () => {
  const { createElement: h } = await import('react');
  const tokens = await import('../../../packages/design/src/tokens');
  const wrap = (element: string) => ({ children, footer, ...props }: { children?: ReactNode; footer?: ReactNode; [prop: string]: unknown }) => footer === undefined ? h(element, props, children) : h(element, props, children, footer);
  return {
    ...tokens,
    AppIcon: wrap('ui-app-icon'), MeshMark: wrap('ui-mesh-mark'),
    Avatar: wrap('ui-avatar'), defaultAvatarId: 'mtindo',
    avatarCharacters: [{ id: 'mtindo', label: { en: 'Style', sw: 'Mtindo' } }, { id: 'boda', label: { en: 'Boda', sw: 'Boda' } }],
    avatarCharacter: () => undefined,
    Button: wrap('ui-button'), Screen: wrap('ui-screen'), Text: wrap('ui-text'), Card: wrap('ui-card'),
    Stack: wrap('ui-stack'), Divider: wrap('ui-divider'), ListRow: wrap('ui-row'),
    StatusPill: wrap('ui-status'), Icon: wrap('ui-icon'), Choice: wrap('ui-choice'),
  };
});
vi.mock('../src/app/onboarding/nickname', () => ({ cleanNickname: (raw: string) => raw.trim().replace(/\s+/g, ' ') }));

import AvatarSettings from '../src/app/profile/avatar';
import OnboardingCharacter from '../src/app/onboarding/character';
import Connect from '../src/app/(tabs)/connect';
import Profile from '../src/app/(tabs)/profile';
import About from '../src/app/profile/about';
import Developer from '../src/app/profile/developer';
import Edit from '../src/app/profile/edit';
import Help from '../src/app/profile/help';
import Identity from '../src/app/profile/identity';
import IdentityBackup from '../src/app/profile/identity-backup';
import RestoreIdentity from '../src/app/onboarding/restore';
import Language from '../src/app/profile/language';
import Licences from '../src/app/profile/licences';
import Notifications from '../src/app/profile/notifications';
import Privacy from '../src/app/profile/privacy';
import Security from '../src/app/profile/security';
import Sounds from '../src/app/profile/sounds';
import Visibility from '../src/app/profile/visibility';
import Reset from '../src/app/profile/reset';
import ResetDone from '../src/app/onboarding/reset-done';
import Welcome from '../src/app/onboarding';
import { resetNotice } from '../src/shell/resetNotice';

let tree: ReactTestRenderer | undefined;
const actFlags = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean };
beforeEach(() => { actFlags.IS_REACT_ACT_ENVIRONMENT = true; vi.clearAllMocks(); mocked.diagnostics = true; });
afterEach(async () => { if (tree) await act(async () => { tree?.unmount(); }); tree = undefined; });

async function open(Screen: () => React.ReactNode) {
  await act(async () => { tree = create(createElement(Screen)); });
  return tree!.root;
}

function node(root: Awaited<ReturnType<typeof open>>, id: string) {
  return root.find((item) => typeof item.type === 'string' && item.props.testID === id);
}

describe('Connect', () => {
  beforeEach(() => {
    mocked.shell.connectivity = { state: 'INTERNET', meshTrust: 'none', uplink: 'none', checkedAt: 100 };
    mocked.shell.meshAlert = null;
    mocked.shell.meshDnsFix = null;
  });

  const headings = (root: Awaited<ReturnType<typeof open>>) => root.findAll((item) => String(item.type) === 'ui-text').map(({ props }) => props.children);

  it('explains the verification and always offers a recheck', async () => {
    mocked.shell.connectivity.meshTrust = 'local-verified';
    const root = await open(Connect);
    expect(headings(root)).toContain('On Afribit Mesh');
    expect(headings(root)).toContain('How we know');
    await act(async () => { node(root, 'connect-recheck').props.onPress(); });
    expect(mocked.shell.refreshConnectivity).toHaveBeenCalledOnce();
  });
  it('shows when a verified Mesh is offline and the pass status could not be checked', async () => {
    mocked.shell.connectivity = { state: 'LOCAL_ONLY', meshTrust: 'local-verified', uplink: 'none', checkedAt: 100 };
    const root = await open(Connect);
    expect(headings(root)).toContain('On Afribit Mesh, offline');
    expect(node(root, 'connect-offline-pass-status').props.children).toBe('Could not check pass status');
  });
  it('shows other Wi-Fi and unverified offline connections', async () => {
    const root = await open(Connect);
    expect(headings(root)).toContain('Not on Afribit Mesh');
    mocked.shell.connectivity.state = 'OFFLINE';
    await act(async () => { tree!.update(createElement(Connect)); });
    expect(headings(root)).toContain('No verified connection');
  });
  it('prioritizes an impersonation warning and provides disconnect help', async () => {
    mocked.shell.meshAlert = 'impersonation';
    mocked.shell.connectivity.meshTrust = 'local-verified';
    const root = await open(Connect);
    expect(node(root, 'mesh-alert-impersonation').props.accessibilityRole).toBe('alert');
    expect(headings(root)).not.toContain('On Afribit Mesh');
    expect(node(root, 'connect-buy').props.disabled).toBe(true);
    await act(async () => { node(root, 'connect-disconnect').props.onPress(); });
    expect(headings(root).some((item) => String(item).includes('choose Forget'))).toBe(true);
  });
  it('links the clock warning to Android date settings', async () => {
    mocked.shell.meshAlert = 'clock';
    const root = await open(Connect);
    await act(async () => { node(root, 'connect-clock-settings').props.onPress(); });
    expect(mocked.openSettings).toHaveBeenCalledWith('date');
  });
  it('keeps the existing DNS or VPN fix as the hero when present', async () => {
    mocked.shell.meshDnsFix = { kind: 'vpn', manufacturer: 'fixture' };
    const root = await open(Connect);
    expect(node(root, 'mesh-dns-vpn')).toBeDefined();
    expect(headings(root)).not.toContain('Not on Afribit Mesh');
  });
});

describe('Profile characters', () => {
  it('saves a selected character and motion preference', async () => {
    const root = await open(AvatarSettings);
    await act(async () => { node(root, 'avatar-boda').props.onPress(); });
    await act(async () => { node(root, 'avatar-moving').props.onPress(); });
    await act(async () => { node(root, 'profile-avatar-save').props.onPress(); });
    expect(mocked.updateProfile).toHaveBeenCalledWith({ avatarId: 'boda', avatarMotion: true });
    expect(mocked.back).toHaveBeenCalledOnce();
  });
  it('continues onboarding with a still default when skipped', async () => {
    const root = await open(OnboardingCharacter);
    await act(async () => { node(root, 'avatar-onboarding-skip').props.onPress(); });
    expect(mocked.updateProfile).toHaveBeenCalledWith({ avatarId: 'mtindo', avatarMotion: false });
    expect(mocked.push).toHaveBeenCalledWith('/onboarding/mesh');
  });
});

describe('Profile reset', () => {
  async function toConfirmation() {
    const root = await open(Reset);
    await act(async () => { node(root, 'profile-remove-review').props.onPress(); });
    await act(async () => { node(root, 'profile-remove-confirm').props.onPress(); });
    return root;
  }

  it('keeps resetting preferences separate from account removal', async () => {
    const root = await open(Reset);
    await act(async () => { node(root, 'profile-reset-settings').props.onPress(); });
    expect(mocked.resetSettings).toHaveBeenCalledOnce();
    expect(mocked.erase).not.toHaveBeenCalled();
  });
  it('warns if active passes are unknown and provides recovery first', async () => {
    const root = await open(Reset);
    await act(async () => { node(root, 'profile-remove-review').props.onPress(); });
    expect(root.findAll((item) => String(item.type) === 'ui-text').some(({ props }) => String(props.children).includes('Mesh passes on this phone may be lost'))).toBe(true);
    expect(root.findAll((item) => String(item.type) === 'ui-button').some(({ props }) => props.label === 'Back up first')).toBe(true);
    expect(mocked.erase).not.toHaveBeenCalled();
  });
  it('requires the typed word before the device lock and honors cancellation', async () => {
    mocked.ask.mockResolvedValueOnce('cancelled');
    const root = await toConfirmation();
    expect(node(root, 'profile-remove-submit').props.disabled).toBe(true);
    await act(async () => { node(root, 'profile-remove-word').props.onChangeText('REMOVE'); });
    await act(async () => { node(root, 'profile-remove-submit').props.onPress(); });
    expect(mocked.ask).toHaveBeenCalledOnce();
    expect(mocked.erase).not.toHaveBeenCalled();
  });
  it('warns on a phone without a screen lock before accepting a second confirmation', async () => {
    mocked.ask.mockResolvedValueOnce('no-lock');
    const root = await toConfirmation();
    await act(async () => { node(root, 'profile-remove-word').props.onChangeText('REMOVE'); });
    await act(async () => { node(root, 'profile-remove-submit').props.onPress(); });
    expect(mocked.erase).not.toHaveBeenCalled();
    expect(root.findAll((item) => String(item.type) === 'ui-text').some(({ props }) => String(props.children).includes('no screen lock'))).toBe(true);
    await act(async () => { node(root, 'profile-remove-submit').props.onPress(); });
    expect(mocked.erase).toHaveBeenCalledOnce();
    expect(resetNotice.current()).toBe('en');
    resetNotice.clear();
  });
  it('opens the completion page when the protected stack returns to Welcome', async () => {
    resetNotice.show('en');
    const root = await open(Welcome);
    expect(root.find((item) => String(item.type) === 'ui-redirect').props['data-href']).toBe('/onboarding/reset-done');
    await act(async () => { tree?.unmount(); });
    tree = undefined;
    resetNotice.clear();
  });
  it('only shows completion after the reset flow', async () => {
    resetNotice.show('en');
    const root = await open(ResetDone);
    node(root, 'profile-reset-done').props.onPress();
    expect(mocked.replace).toHaveBeenCalledWith('/onboarding');
    expect(resetNotice.current()).toBeUndefined();
  });
});

describe('Profile screens', () => {
  it('opens Edit profile and the Identity page from the compact Profile', async () => {
    const root = await open(Profile);
    node(root, 'profile-edit').props.onPress();
    node(root, 'profile-identity').props.onPress();
    expect(mocked.push.mock.calls).toEqual([['/profile/edit'], ['/profile/identity']]);
  });
  it('does not show Developer settings in production', async () => {
    mocked.diagnostics = false;
    const root = await open(Profile);
    expect(root.findAll((item) => item.props.testID === 'profile-developer')).toEqual([]);
  });
  it('stores the cleaned new nickname', async () => {
    const root = await open(Edit);
    await act(async () => { node(root, 'profile-nickname').props.onChangeText('  New  name  '); });
    await act(async () => { node(root, 'profile-save').props.onPress(); });
    expect(mocked.shell.updateSetup).toHaveBeenCalledWith({ nickname: 'New name' });
  });
  it('copies only the public key and opens the existing recovery route', async () => {
    const root = await open(Identity);
    await act(async () => { node(root, 'profile-copy-npub').props.onPress(); });
    node(root, 'profile-recovery-key').props.onPress();
    expect(mocked.copy).toHaveBeenCalledWith('npub1fixture');
    expect(mocked.push).toHaveBeenCalledWith('/profile/identity-backup');
  });
  it('keeps the recovery key behind the device lock and blocks screen capture', async () => {
    mocked.askBackupLock.mockResolvedValueOnce('cancelled');
    const root = await open(IdentityBackup);
    expect(mocked.setScreenSecurity).toHaveBeenCalledWith('identity-backup', true);
    await act(async () => { node(root, 'backup-show').props.onPress(); });
    expect(mocked.revealBackup).not.toHaveBeenCalled();
    await act(async () => { node(root, 'backup-show').props.onPress(); });
    expect(mocked.revealBackup).toHaveBeenCalledOnce();
    expect(node(root, 'backup-key')).toBeDefined();
    await act(async () => { node(root, 'backup-saved').props.onPress(); });
    expect(mocked.shell.markIdentityBackedUp).toHaveBeenCalledOnce();
    expect(mocked.copy).not.toHaveBeenCalled();
  });
  it('keeps the restore field private and continues to Language', async () => {
    const root = await open(RestoreIdentity);
    const input = node(root, 'restore-input');
    expect(input.props).toMatchObject({ autoCorrect: false, autoComplete: 'off', importantForAutofill: 'no', keyboardType: 'visible-password' });
    await act(async () => { input.props.onChangeText('fixture-only'); });
    await act(async () => { node(root, 'restore-submit').props.onPress(); });
    expect(mocked.shell.restoreIdentity).toHaveBeenCalledWith('fixture-only');
    expect(mocked.replace).toHaveBeenCalledWith('/onboarding/language');
  });
  it('explains the phone lock and protected screens', async () => {
    const root = await open(Security);
    expect(root.findAll((item) => String(item.type) === 'ui-text').some((item) => item.props.children === 'Screen protection')).toBe(true);
  });
  it('links Privacy to the visibility disclosure without unwired switches', async () => {
    const root = await open(Privacy);
    node(root, 'profile-visibility').props.onPress();
    expect(mocked.push).toHaveBeenCalledWith('/profile/visibility');
    expect(root.findAll((item) => String(item.type) === 'rn-switch')).toHaveLength(0);
  });
  it('explains device keys, services and crash reports in the visibility page', async () => {
    const root = await open(Visibility);
    expect(root.findAll((item) => String(item.type) === 'ui-text').some((item) => String(item.props.children).includes('Crash reports stay'))).toBe(true);
  });
  it('patches only the notification switch that changed', async () => {
    const root = await open(Notifications);
    await act(async () => { node(root, 'profile-notify-passes').props.onValueChange(false); });
    expect(mocked.update).toHaveBeenCalledWith({ notify: { passes: false } });
    expect(root.findAll((item) => String(item.type) === 'rn-switch')).toHaveLength(3);
  });
  it('patches the chosen sound without an unwired haptics switch', async () => {
    const root = await open(Sounds);
    await act(async () => { node(root, 'profile-sound-message').props.onValueChange(false); });
    expect(mocked.update).toHaveBeenCalledWith({ sounds: { message: false } });
    expect(root.findAll((item) => String(item.type) === 'rn-switch')).toHaveLength(2);
  });
  it('lets the user choose Kiswahili', async () => {
    const root = await open(Language);
    node(root, 'profile-lang-sw').props.onPress();
    expect(mocked.shell.updateSetup).toHaveBeenCalledWith({ locale: 'sw' });
  });
  it('keeps alerts accessible from Help', async () => {
    const root = await open(Help);
    node(root, 'profile-alerts').props.onPress();
    expect(mocked.push).toHaveBeenCalledWith('/alerts');
  });
  it('opens licence notices from About', async () => {
    const root = await open(About);
    node(root, 'profile-licences').props.onPress();
    expect(mocked.push).toHaveBeenCalledWith('/profile/licences');
  });
  it('shows the Afribit licence', async () => {
    const root = await open(Licences);
    expect(root.findAll((item) => String(item.type) === 'ui-text').some((item) => item.props.children === 'Afribit OS · MIT')).toBe(true);
  });
  it('places the simulated Mesh control in a diagnostics-only page', async () => {
    const root = await open(Developer);
    node(root, 'simulate-mesh').props.onValueChange(true);
    expect(mocked.shell.setSimulatedMesh).toHaveBeenCalledWith(true);
  });
});
