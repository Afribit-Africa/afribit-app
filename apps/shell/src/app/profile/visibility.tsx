import { Text } from '@afribit/design';
import { strings } from '../../i18n';
import { ProfilePage } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';

export default function Visibility() {
  const { setup } = useShell();
  const t = strings[setup.locale];
  return (
    <ProfilePage title={t.profileVisibility}>
      <Text>{t.profileVisibilityIdentity}</Text>
      <Text>{t.profileVisibilityServices}</Text>
      <Text>{t.profileVisibilityReports}</Text>
    </ProfilePage>
  );
}
