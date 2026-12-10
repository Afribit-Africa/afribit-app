import { Button, Card, ListRow, StatusPill, Text } from '@afribit/design';
import * as IntentLauncher from 'expo-intent-launcher';
import { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { strings } from '../../i18n';
import { askDeviceLock } from '../../shell/profileApi';
import { ProfilePage } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';

export default function Security() {
  const { setup, updateSetup } = useShell();
  const t = strings[setup.locale];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enable = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const lock = await askDeviceLock(t.protectPrompt);
      if (lock !== 'confirmed') {
        setError(lock === 'no-lock' ? t.protectNoLockBody : t.protectFailed);
        return;
      }
      await updateSetup({ protection: true });
    } catch {
      setError(t.profileSaveFailed);
    } finally {
      setBusy(false);
    }
  };

  const openPhoneSettings = async () => {
    try {
      if (Platform.OS === 'android') await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.SECURITY_SETTINGS);
      else await Linking.openSettings();
    } catch {
      setError(t.profileSaveFailed);
    }
  };

  return (
    <ProfilePage title={t.profileSecurity}>
      <Card>
        <ListRow icon="lock-closed-outline" title={t.profileAppLock} detail={t.profileLockOn}
          trailing={<StatusPill label={setup.protection ? t.on : t.off} tone={setup.protection ? 'positive' : 'warning'} />} />
        {!setup.protection ? <Button label={t.protectEnable} busy={busy} onPress={() => void enable()} /> : null}
        <Button label={t.protectOpenSettings} kind="secondary" onPress={() => void openPhoneSettings()} />
      </Card>
      <Card>
        <Text variant="section">{t.profileScreenSecurity}</Text>
        <Text>{t.profileScreenSecurityBody}</Text>
      </Card>
      {error ? <Text tone="error" accessibilityRole="alert">{error}</Text> : null}
    </ProfilePage>
  );
}
