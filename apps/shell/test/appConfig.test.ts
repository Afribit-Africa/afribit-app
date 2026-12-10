/// <reference types="node" />
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExpoConfig } from 'expo/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

const SHELL = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WALLET_KEYS = ['BREEZ_API_KEY', 'SPARK_TOKEN_IDENTIFIER', 'SPARK_REGTEST_TOKEN_IDENTIFIER', 'AFRIBIT_LNURL_DOMAIN',
  'AFRIBIT_LNURL_DOMAIN_REGTEST', 'AFRIBIT_LNURL_PAY_DOMAIN_REGTEST', 'AFRIBIT_LNURL_ALIASES', 'AFRIBIT_MFA_REQUIRED',
  'GEO_IPIFY_API_KEY', 'IPINFO_API_KEY', 'PROXYCHECK_API_KEY', 'IPAPI_API_KEY', 'IGNORE_LOGS'];
const WALLET_FONTS = join(SHELL, '../../modules/wallet/app/assets/fonts');

async function loadConfig(env: Record<string, string | undefined>): Promise<ExpoConfig> {
  vi.resetModules();
  // Start from a clean build environment: the config treats an empty value as unset.
  for (const key of WALLET_KEYS) vi.stubEnv(key, '');
  vi.stubEnv('APP_VARIANT', '');
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value as string);
  return (await import('../app.config')).default;
}

type FontProps = { fonts?: string[]; android?: { fonts?: string[] }; ios?: { fonts?: string[] } };

function fontProps(config: ExpoConfig): FontProps {
  const entry = config.plugins?.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-font');
  return (entry as [string, FontProps] | undefined)?.[1] ?? {};
}

/** The fonts expo-font links on one platform: the shared list plus that platform's own. */
function fontsFor(config: ExpoConfig, platform: 'android' | 'ios'): string[] {
  const props = fontProps(config);
  return [...(props.fonts ?? []), ...(props[platform]?.fonts ?? [])];
}

afterEach(() => vi.unstubAllEnvs());

describe('app config: built-in Wallet (W1-2c)', () => {
  it('bundles every wallet font on both platforms, and every bundled font exists', async () => {
    const config = await loadConfig({});
    const shipped = readdirSync(WALLET_FONTS).filter((name) => name.endsWith('.ttf'));
    for (const platform of ['android', 'ios'] as const) {
      const fonts = fontsFor(config, platform);
      for (const file of fonts) expect(existsSync(join(SHELL, file)), file).toBe(true);
      const listed = fonts.map((file) => file.split('/').pop());
      for (const name of shipped) expect(listed, platform).toContain(name);
    }
  });

  it('links the icon fonts on Android only; on iPhone the RNVectorIcons pod already copies them', async () => {
    const config = await loadConfig({});
    const names = (platform: 'android' | 'ios') => fontsFor(config, platform).map((file) => file.split('/').pop());
    expect(names('android')).toEqual(expect.arrayContaining(['Ionicons.ttf', 'MaterialIcons.ttf']));
    expect(names('ios')).not.toContain('Ionicons.ttf');
    expect(names('ios')).not.toContain('MaterialIcons.ttf');
  });

  it('passes only the allow-listed wallet settings that are set', async () => {
    const config = await loadConfig({ BREEZ_API_KEY: 'test-key', IPINFO_API_KEY: '', NOT_A_WALLET_KEY: 'x' });
    expect(config.extra?.wallet).toEqual({ BREEZ_API_KEY: 'test-key' });
  });

  it('refuses a production build that switches MFA off', async () => {
    await expect(loadConfig({ APP_VARIANT: 'production', AFRIBIT_MFA_REQUIRED: 'false' })).rejects.toThrow(
      /AFRIBIT_MFA_REQUIRED/,
    );
  });

  it('lets a test build switch MFA off', async () => {
    const config = await loadConfig({ APP_VARIANT: 'preview', AFRIBIT_MFA_REQUIRED: 'false' });
    expect(config.extra?.wallet).toEqual({ AFRIBIT_MFA_REQUIRED: 'false' });
  });
});

describe('app config: payment link schemes (W1 follow-up)', () => {
  it('registers afribit first, then the payment schemes', async () => {
    const { scheme } = await loadConfig({});
    expect(scheme).toEqual(['afribit', 'lightning', 'bitcoin', 'lnurl']);
  });

  it('registers exactly the schemes the shell turns into Wallet hand-offs', async () => {
    const { scheme } = await loadConfig({});
    const { PAYMENT_SCHEMES } = await import('../src/wallet/systemLinkCore');
    expect(scheme).toEqual(['afribit', ...PAYMENT_SCHEMES]);
  });
});

describe('app config: loadable by Expo', () => {
  it('imports nothing from the app sources, which Expo cannot load at build time', () => {
    const source = readFileSync(join(SHELL, 'app.config.ts'), 'utf8');
    const relative = [...source.matchAll(/from\s+'(\.[^']*)'/g)].map((m) => m[1]);
    expect(relative.filter((path) => path?.startsWith('./src') || path?.startsWith('../'))).toEqual([]);
  });
});

describe('app config: Android floor', () => {
  it('raises minSdk to 26, which the Wallet native modules need for the manifest merge', async () => {
    const config = await loadConfig({});
    expect(config.plugins).toContain('./plugins/withMinSdk');
    const { MIN_SDK } = await import('../plugins/withMinSdk');
    expect(Number(MIN_SDK)).toBeGreaterThanOrEqual(26);
  });
});

describe('app config: Wallet R8 rules', () => {
  it('ports the fork rules that stop R8 failing on the fingerprint library and stripping Room', async () => {
    const config = await loadConfig({});
    expect(config.plugins).toContain('./plugins/withWalletProguard');
    const { RULES } = await import('../plugins/withWalletProguard');
    for (const rule of ['-dontwarn android.hardware.fingerprint.**', '-dontwarn com.samsung.**', '-keep class com.geetest.sdk.** { *; }', '-keep class androidx.work.impl.WorkDatabase_Impl']) {
      expect(RULES).toContain(rule);
    }
  });
});

describe('app config: library compileSdk', () => {
  it('raises a library that pins an old compileSdk to the app SDK', async () => {
    const config = await loadConfig({});
    expect(config.plugins).toContain('./plugins/withLibraryCompileSdk');
    const { BLOCK } = await import('../plugins/withLibraryCompileSdk');
    expect(BLOCK).toContain('rootProject.ext.compileSdkVersion');
    expect(BLOCK).toContain('current < target');
  });
});

describe('app config: Android permissions', () => {
  it('asks for the camera, for QR scanning, and blocks media reads the photo picker does not need', async () => {
    const { android } = await loadConfig({});
    expect(android?.permissions).toContain('android.permission.CAMERA');
    for (const blocked of ['android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.RECORD_AUDIO']) {
      expect(android?.blockedPermissions).toContain(blocked);
    }
  });
});

describe('app config: iPhone local network', () => {
  it('explains the Local Network prompt, which the Mesh beacon check needs on iPhone', async () => {
    const { ios } = await loadConfig({});
    expect(ios?.infoPlist?.NSLocalNetworkUsageDescription).toMatch(/Mesh/);
  });
});

describe('app config: production release signing (Fund passkeys)', () => {
  const hasSigning = (config: ExpoConfig) => config.plugins?.includes('./plugins/withReleaseSigning') ?? false;

  it('signs production builds with the Afribit OS key, and leaves preview and development alone', async () => {
    expect(hasSigning(await loadConfig({ APP_VARIANT: 'production' }))).toBe(true);
    expect(hasSigning(await loadConfig({ APP_VARIANT: 'preview' }))).toBe(false);
    expect(hasSigning(await loadConfig({}))).toBe(false);
  });

  it('adds the signing block to the app Gradle file once, and refuses a release build without the key', async () => {
    const plugin = (await import('../plugins/withReleaseSigning')) as unknown as {
      default: (config: object) => { mods: { android: { appBuildGradle: (mod: object) => Promise<{ modResults: { contents: string } }> } } };
      MARKER: string;
    };
    const withSigning = plugin.default;
    const config = withSigning({ name: 'test', slug: 'test' });
    const run = (contents: string) =>
      config.mods.android.appBuildGradle({ modResults: { language: 'groovy', contents }, modRequest: {} });
    const once = (await run('android {}\n')).modResults.contents;
    const twice = (await run(once)).modResults.contents;
    expect(once.split(plugin.MARKER)).toHaveLength(2);
    expect(twice).toBe(once);
    expect(once).toContain("System.getenv('AFRIBIT_OS_SIGNING_PROPERTIES')");
    expect(once).toContain('throw new GradleException');
    expect(once).toContain("System.getenv('EAS_BUILD')");
  });
});
