import { Card, Divider, Text } from '@afribit/design';
import { strings } from '../../i18n';
import { ProfilePage, ProfileSwitch } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';
import { useProfileSettings } from '../../shell/useProfileSettings';

export default function Sounds() {
  const { setup } = useShell();
  const t = strings[setup.locale];
  const { settings, save, busy, failed } = useProfileSettings();
  // TODO(claude): wire haptics before exposing a switch.
  return (
    <ProfilePage title={t.profileSounds}>
      <Card>
        <ProfileSwitch testID="profile-sound-payment" label={t.profileSoundPayment} value={settings.sounds.payment}
          disabled={busy} onChange={(payment) => void save({ sounds: { payment } })} />
        <Divider />
        <ProfileSwitch testID="profile-sound-message" label={t.profileSoundMessage} value={settings.sounds.message}
          disabled={busy} onChange={(message) => void save({ sounds: { message } })} />
      </Card>
      {failed ? <Text tone="error" accessibilityRole="alert">{t.profileSaveFailed}</Text> : null}
    </ProfilePage>
  );
}
