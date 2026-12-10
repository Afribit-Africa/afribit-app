import type { FeatureProps } from '@afribit/feature-sdk';
import WalletRoot from '@afribit/wallet-app';
import { walletContactAddress } from './contactAddress';
import { walletHandoff } from './handoff';
import { walletRamp } from './ramp';

/**
 * Mounts the built-in Wallet (S-17, ONE_APP_PLAN W1). It is first-party class A code in the
 * shell's process for now; W2 moves it to its own Android process. The Wallet keeps its own
 * storage, PIN and keys, and money moves only through its own confirmation screens (S-12),
 * so the shell gives it nothing beyond the screen, the pending hand-off, a place to report
 * the user's own receive address (#148), and a Buy-with-M-Pesa client the shell signs for.
 */
export default function WalletMount(_props: FeatureProps) {
  return <WalletRoot handoff={walletHandoff} contactAddress={walletContactAddress} ramp={walletRamp} />;
}
