import { Button, Card, Divider, ListRow, StatusPill, Text } from '@afribit/design';
import * as Notifications from 'expo-notifications';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { strings } from '../../i18n';
import { ProfilePage, ProfileSwitch } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';
import { useProfileSettings } from '../../shell/useProfileSettings';

type Permission = Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>;

export default function NotificationSettings() {
  const { setup, updateSetup } = useShell();
  const t = strings[setup.locale];
  const { settings, save, busy, failed } = useProfileSettings();
  const [permission, setPermission] = useState<Permission>();
  const [requesting, setRequesting] = useState(false);
  const [permissionError, setPermissionError] = useState(false);
  const currentChoice = setup.notifications;

  useFocusEffect(useCallback(() => {
    let active = true;
    const check = async () => {
      try {
        const result = await Notifications.getPermissionsAsync();
        if (!active) return;
        setPermission(result);
        const choice = result.granted ? 'allowed' : 'declined';
        // Settings changes made outside Afribit must take effect when the app resumes.
        if (choice !== currentChoice && (result.granted || currentChoice === 'allowed')) {
          await updateSetup({ notifications: choice });
        }
      } catch {
        if (active) setPermissionError(true);
      }
    };
    void check();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void check(); });
    return () => { active = false; sub.remove(); };
  }, [currentChoice, updateSetup]));

  const ask = async () => {
    if (requesting) return;
    setPermissionError(false);
    setRequesting(true);
    try {
      if (!permission?.canAskAgain || permission.granted) {
        await Linking.openSettings();
        return;
      }
      const result = await Notifications.requestPermissionsAsync();
      setPermission(result);
      await updateSetup({ notifications: result.granted ? 'allowed' : 'declined' });
    } catch {
      setPermissionError(true);
    } finally {
      setRequesting(false);
    }
  };

  const switches = [
    ['payments', t.profileNotifPayments],
    ['chat', t.profileNotifChat],
    ['passes', t.profileNotifPasses],
  ] as const;
  const canAsk = permission?.canAskAgain && !permission.granted;
  return (
    <ProfilePage title={t.profileNotifications}>
      <Card>
        <ListRow title={t.profileNotifPhone} icon="notifications-outline" trailing={permission
          ? <StatusPill label={permission.granted ? t.on : t.off} tone={permission.granted ? 'positive' : 'warning'} />
          : undefined} />
        <Button testID="profile-notification-permission" label={canAsk ? t.notifAllow : t.profileNotifManage}
          kind="secondary" busy={requesting} onPress={() => void ask()} />
      </Card>
      <Card>
        {switches.map(([id, label], index) => (
          <NotificationSwitch key={id} label={label} divider={index > 0} testID={`profile-notify-${id}`}
            value={settings.notify[id]} disabled={busy} onChange={(value) => void save({ notify: { [id]: value } })} />
        ))}
      </Card>
      {failed || permissionError ? <Text tone="error" accessibilityRole="alert">{t.profileSaveFailed}</Text> : null}
    </ProfilePage>
  );
}

function NotificationSwitch({ divider, ...props }: Parameters<typeof ProfileSwitch>[0] & { divider: boolean }) {
  return <>{divider ? <Divider /> : null}<ProfileSwitch {...props} /></>;
}
