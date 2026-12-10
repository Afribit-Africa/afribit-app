import { Card, ListRow } from '@afribit/design';
import { router } from 'expo-router';
import { strings } from '../../i18n';
import { ProfilePage } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';

export default function Privacy() {
  const { setup } = useShell();
  const t = strings[setup.locale];
  // TODO(claude): wire hideBalances and crashReports before adding their switches.
  return (
    <ProfilePage title={t.profilePrivacy}>
      <Card>
        <ListRow testID="profile-visibility" icon="information-circle-outline" title={t.profileVisibility}
          onPress={() => router.push('/profile/visibility')} />
      </Card>
    </ProfilePage>
  );
}
