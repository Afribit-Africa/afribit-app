import type { ExpoConfig } from 'expo/config';

/**
 * Variants (see docs/../AFRIBIT_OS_EXPO_BUILD_AND_PUBLISHING_PLAN): separate app ids so a
 * test build can never be mistaken for production. The production id is permanent once on Play.
 */
type Variant = 'development' | 'preview' | 'production';
const variant = (process.env.APP_VARIANT || 'development') as Variant;
const suffix = { development: '.dev', preview: '.preview', production: '' }[variant];
const nameSuffix = { development: ' Dev', preview: ' Preview', production: '' }[variant];

/**
 * Build settings the built-in Wallet reads as `Config.NAME` (its react-native-config stand-in reads
 * `extra.wallet`). Only these names are passed, and only when the build environment sets them;
 * nothing here is committed.
 */
const WALLET_CONFIG_KEYS = [
  'BREEZ_API_KEY',
  'SPARK_TOKEN_IDENTIFIER',
  'SPARK_REGTEST_TOKEN_IDENTIFIER',
  'AFRIBIT_LNURL_DOMAIN',
  'AFRIBIT_LNURL_DOMAIN_REGTEST',
  'AFRIBIT_LNURL_PAY_DOMAIN_REGTEST',
  'AFRIBIT_LNURL_ALIASES',
  'AFRIBIT_MFA_REQUIRED',
  'GEO_IPIFY_API_KEY',
  'IPINFO_API_KEY',
  'PROXYCHECK_API_KEY',
  'IPAPI_API_KEY',
  'IGNORE_LOGS',
] as const;

function walletConfig(): Record<string, string> {
  // MFA is compulsory (W-D11). Only a test build may switch it off; a production build refuses.
  if (variant === 'production' && process.env.AFRIBIT_MFA_REQUIRED !== undefined && process.env.AFRIBIT_MFA_REQUIRED !== '') {
    throw new Error('AFRIBIT_MFA_REQUIRED must not be set for a production build');
  }
  const out: Record<string, string> = {};
  for (const key of WALLET_CONFIG_KEYS) {
    const value = process.env[key];
    if (value !== undefined && value !== '') out[key] = value;
  }
  return out;
}

const WALLET_FONTS = [
  '../../modules/wallet/app/assets/fonts/DMSans-Bold.ttf',
  '../../modules/wallet/app/assets/fonts/Manrope-Medium.ttf',
  '../../modules/wallet/app/assets/fonts/Manrope-Regular.ttf',
  '../../modules/wallet/app/assets/fonts/Manrope-SemiBold.ttf',
  '../../modules/wallet/app/assets/fonts/SourceSansPro-Bold.ttf',
  '../../modules/wallet/app/assets/fonts/SourceSansPro-BoldItalic.ttf',
  '../../modules/wallet/app/assets/fonts/SourceSansPro-Italic.ttf',
  '../../modules/wallet/app/assets/fonts/SourceSansPro-Regular.ttf',
];

/**
 * The Wallet's icon fonts. Android only: on iPhone the RNVectorIcons pod already copies every
 * react-native-vector-icons font into the app, and a second copy fails the Xcode build
 * ("Multiple commands produce ... Ionicons.ttf").
 */
const VECTOR_ICON_FONTS = [
  '../../node_modules/react-native-vector-icons/Fonts/Ionicons.ttf',
  '../../node_modules/react-native-vector-icons/Fonts/MaterialIcons.ttf',
];

const config: ExpoConfig = {
  name: `Afribit${nameSuffix}`,
  slug: 'afribit-os',
  owner: 'afribit-africa',
  version: '1.0.0',
  // `afribit` keeps the shell's own links working; the payment schemes let other apps open a
  // payment link in the built-in Wallet (Android intent filters, iPhone URL types). Listed here,
  // not imported: Expo loads this file on its own and cannot load the app's TypeScript sources.
  // A test keeps the list equal to PAYMENT_SCHEMES in src/wallet/systemLinkCore.ts.
  scheme: ['afribit', 'lightning', 'bitcoin', 'lnurl'],
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'light',
  backgroundColor: '#F7F8F7',
  android: {
    package: `africa.afribit.os${suffix}`,
    versionCode: 10000,
    adaptiveIcon: { foregroundImage: './assets/images/adaptive-foreground.png', backgroundColor: '#FFFFFF' },
    // Keys, identities and per-app data must not leave the phone through Android auto-backup.
    allowBackup: false,
    // Camera: scanning payment QR codes in Wallet and contact QR codes in Chat.
    permissions: ['android.permission.USE_BIOMETRIC', 'android.permission.POST_NOTIFICATIONS', 'android.permission.CAMERA'],
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_CONTACTS',
      // Photos come through the system photo picker, which needs no media permission.
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      // Added by a library; a signature permission an ordinary app is never granted.
      'android.permission.DUMP',
    ],
    predictiveBackGestureEnabled: false,
  },
  ios: {
    bundleIdentifier: `africa.afribit.os${suffix}`,
    supportsTablet: false,
    ...(variant === 'development' ? {} : { associatedDomains: ['webcredentials:fund.afribit.africa'] }),
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSCameraUsageDescription: 'Afribit uses the camera to scan QR codes and take photos you submit for tasks.',
      // The Mesh gateway answers on the local network. Without this, iPhone holds the first
      // beacon check behind its Local Network prompt and the Mesh is only found on a second try.
      NSLocalNetworkUsageDescription: 'Afribit checks the Wi-Fi you are on to recognise the Afribit Mesh.',
    },
  },
  plugins: [
    'expo-router',
    ['expo-splash-screen', { backgroundColor: '#FFFFFF', image: './assets/images/splash-symbol.png', imageWidth: 96 }],
    'expo-secure-store',
    ['expo-local-authentication', { faceIDPermission: 'Afribit uses Face ID to protect your apps.' }],
    'expo-sqlite',
    ['expo-notifications', { color: '#111312' }],
    ['expo-font', { fonts: WALLET_FONTS, android: { fonts: VECTOR_ICON_FONTS } }],
    'expo-web-browser',
    // Chat photos and Wallet QR screenshots come from the system photo picker; MicroTasks takes task
    // photos with the camera. No microphone.
    ['expo-image-picker', { photosPermission: 'Afribit lets you choose photos to send in Chat, or a screenshot of a QR code to pay in Wallet.', cameraPermission: 'Afribit uses the camera to scan QR codes and take photos you submit for tasks.', microphonePermission: false }],
    // Wallet: read NFC payment cards (LNURL-withdraw) to receive. Tag reading only, as in the fork.
    ['react-native-nfc-manager', { nfcPermission: 'Afribit Wallet reads NFC payment cards to receive payments.', includeNdefEntitlement: false }],
    'expo-status-bar',
    './plugins/withReleaseNativeFlags',
    './plugins/withAnimatedWebp',
    './plugins/withMinSdk',
    './plugins/withWalletProguard',
    './plugins/withLibraryCompileSdk',
    './plugins/withModularHeaderPods',
    // Production only: Fund's assetlinks.json names the Afribit OS release key, not the debug key.
    ...(variant === 'production' ? ['./plugins/withReleaseSigning'] : []),
  ],
  experiments: { typedRoutes: false },
  // EAS project afribit-africa/afribit-os (created 2026-11-25; cloud Android and iOS builds).
  extra: { eas: { projectId: '62b5160b-ff37-41ed-b4e7-8be71347e8e0' }, wallet: walletConfig() },
};

export default config;
