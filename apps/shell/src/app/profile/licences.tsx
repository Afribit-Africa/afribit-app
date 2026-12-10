import { Text } from '@afribit/design';
import { strings } from '../../i18n';
import { ProfilePage } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';

export default function Licences() {
  const { setup } = useShell();
  const t = strings[setup.locale];
  return (
    <ProfilePage title={t.profileLicences}>
      <Text variant="section">Afribit OS · MIT</Text>
      <Text>{t.profileLicenceCore}</Text>
      <Text>{t.profileLicenceThirdParty}</Text>
    </ProfilePage>
  );
}
