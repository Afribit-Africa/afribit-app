import { useState } from 'react';
import { Alert } from 'react-native';
import { strings } from '../i18n';
import { walletHandoff } from '../wallet/handoff';
import { startWalletSetup } from '../wallet/handoffCore';
import { pendingRoute } from './pendingRoute';
import { useShell } from './ShellProvider';

/**
 * Ends onboarding. With `openWallet`, the built-in Wallet opens on top of Home and creates the wallet
 * there in one step (#150), so "Create my wallet" leads straight into the Wallet instead of through a
 * "You're all set" screen first.
 */
export function useFinishSetup(): { finishing: boolean; finish: (options?: { openWallet?: boolean }) => Promise<void> } {
  const { setup, updateSetup, ensureIdentity } = useShell();
  const [finishing, setFinishing] = useState(false);

  const finish = async (options: { openWallet?: boolean } = {}) => {
    if (finishing) return;
    setFinishing(true);
    try {
      // The device key must exist before setup is marked complete. If it cannot be
      // created, say so and stay here rather than leave without an identity.
      const identity = await ensureIdentity();
      if (!identity.ok) {
        const t = strings[setup.locale];
        Alert.alert(t.identityKey, t.identityError);
        return;
      }
      // It replaces a link kept during onboarding, since the user chose the Wallet last.
      if (options.openWallet) startWalletSetup(walletHandoff, pendingRoute, Date.now());
      // Completing setup turns onboarding into a redirect to Home, which then opens the kept route, if any.
      await updateSetup({ completed: true });
    } finally {
      setFinishing(false);
    }
  };
  return { finishing, finish };
}
