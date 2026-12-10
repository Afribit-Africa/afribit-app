/**
 * Release policy: compiled into the signed app and authoritative over manifests.
 * Pure data (no React Native) so the admission check can import it.
 *
 * Adding a feature = new package under features/, its manifest here, a policy
 * entry, and passing `npm run check`. Remote config may hide a feature later;
 * it can never grant one more power than this file allows.
 */
// The tokens file alone: the package index pulls in React Native, and this file stays pure data.
import type { AppIconId } from '@afribit/design/src/tokens';
import type { ReleasePolicy } from '@afribit/kernel';
import ai from '@afribit/feature-ai/manifest.json';
import chat from '@afribit/feature-chat/manifest.json';
import diagnostics from '@afribit/feature-diagnostics/manifest.json';
import wallet from '@afribit/feature-wallet/manifest.json';
import tasks from '@afribit/feature-tasks/manifest.json';
import fund from '@afribit/feature-fund/manifest.json';

export const DIAGNOSTICS_BUILD = process.env.EXPO_PUBLIC_DIAGNOSTICS === '1';

/** Display order on Home. Wallet and Chat are the foundation apps. */
// Fund leads Home: it is the first service most members come to Afribit for (1.1.0).
export const FEATURE_MANIFESTS: readonly unknown[] = [fund, wallet, chat, tasks, ai, diagnostics];

export const RELEASE_POLICY: ReleasePolicy = {
  // Wallet is built into the app (S-17, W1): first-party class A code in the shell's process
  // until W2 gives it its own. Only this compiled policy can build an app in.
  wallet: {
    classification: 'A',
    allowedCapabilities: ['app.openService'],
    enabled: true,
    builtIn: true,
  },
  // profile.read gives Chat the device npub and nickname for gate sign-in; notify.local shows message alerts;
  // wallet.contactAddress lets Chat offer the user's own receive address to contacts (#148).
  chat: {
    classification: 'B',
    allowedCapabilities: ['app.openService', 'wallet.preparePayment', 'wallet.payContact', 'wallet.createRequest', 'wallet.contactAddress', 'profile.read', 'notify.local'],
    enabled: true,
  },
  tasks: {
    classification: 'B',
    allowedCapabilities: ['app.openService', 'identity.authorizeRequest', 'wallet.contactAddress', 'media.taskPhoto'],
    enabled: true,
  },
  fund: {
    classification: 'B',
    allowedCapabilities: ['identity.authorizeRequest', 'profile.read', 'fund.passkey', 'fund.openWebsite', 'wallet.preparePayment'],
    enabled: true,
  },
  ai: { classification: 'B', allowedCapabilities: ['app.openService'], enabled: true },
  // Deliberately NOT granted wallet.preparePayment, so its broker check shows a denial.
  diagnostics: { classification: 'B', allowedCapabilities: ['app.openService'], enabled: DIAGNOSTICS_BUILD },
};

/** Per-app identity on the shared frame (Product Flow v0.1: apps keep their own identity). */
export const FEATURE_LOOK: Readonly<Partial<Record<string, { icon: AppIconId }>>> = {
  wallet: { icon: 'wallet' },
  chat: { icon: 'chat' },
  tasks: { icon: 'tasks' },
  fund: { icon: 'fund' },
  ai: { icon: 'ai' },
  diagnostics: { icon: 'diagnostics' },
};
