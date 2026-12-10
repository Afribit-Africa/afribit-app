import { Button, Screen, Text, space } from '@afribit/design';
import * as LocalAuthentication from 'expo-local-authentication';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Image, Modal, StyleSheet, View } from 'react-native';
import { strings } from '../i18n';
import { createRelockTracker } from './relock';
import { useShell } from './ShellProvider';

/** Device-authentication gate. App unlock is NOT authorization to sign or pay (Product Flow §6). */
export function AppLock({ children, required = false }: { children: ReactNode; required?: boolean }) {
  const { setup } = useShell();
  const t = strings[setup.locale];
  const enabled = setup.completed && (setup.protection || required);
  const [locked, setLocked] = useState(enabled);
  const [failed, setFailed] = useState(false);
  /** After the first unlock the app stays mounted, so a relock never loses what the person was doing. */
  const [unlockedOnce, setUnlockedOnce] = useState(!enabled);

  const unlock = useCallback(async () => {
    setFailed(false);
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: t.protectPrompt, disableDeviceFallback: false });
    if (r.success) { setLocked(false); setUnlockedOnce(true); return; }
    // The reason code only (for example lockout or system_cancel), never anything secret.
    console.warn(`[lock] unlock failed: ${r.error}`);
    setFailed(true);
  }, [t.protectPrompt]);

  useEffect(() => {
    if (!enabled) { setLocked(false); return; }
    // A fresh tracker for each subscription: a trip that started before this one cannot lock.
    const tracker = createRelockTracker();
    const sub = AppState.addEventListener('change', (s) => {
      if (tracker.onAppStateChange(s, Date.now())) setLocked(true);
    });
    return () => sub.remove();
  }, [enabled]);

  useEffect(() => {
    if (enabled && locked) void unlock();
  }, [enabled, locked, unlock]);

  const showLock = enabled && locked;
  const lockScreen = (
    <Screen scroll={false} footer={<Button testID="unlock" label={t.unlock} onPress={() => void unlock()} />}>
      <View style={styles.center}>
        <Image source={require('../../assets/images/afribit-symbol.png')} style={styles.logo} accessibilityIgnoresInvertColors />
        <Text variant="section">{t.locked}</Text>
        {failed ? <Text variant="supporting" tone="error">{t.protectFailed}</Text> : null}
      </View>
    </Screen>
  );
  // Before the first unlock nothing behind the lock is mounted.
  if (showLock && !unlockedOnce) return lockScreen;
  // A relock covers the app instead of replacing it: an open chat, a photo being picked or a
  // half-filled form survive. A Modal window sits above any sheet the app itself has open, and
  // the back button cannot dismiss it.
  return (
    <>
      <View style={styles.fill} importantForAccessibility={showLock ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={showLock}>{children}</View>
      <Modal visible={showLock} animationType="none" statusBarTranslucent onRequestClose={() => undefined}>{lockScreen}</Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.m },
  logo: { width: 72, height: 72 },
});
