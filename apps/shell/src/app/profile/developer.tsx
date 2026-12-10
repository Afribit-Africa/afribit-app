import { Card } from '@afribit/design';
import { Redirect } from 'expo-router';
import { strings } from '../../i18n';
import { DIAGNOSTICS_BUILD } from '../../release-policy';
import { ProfilePage, ProfileSwitch } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';

export default function Developer() {
  const shell = useShell();
  const t = strings[shell.setup.locale];
  if (!DIAGNOSTICS_BUILD) return <Redirect href="/(tabs)/profile" />;
  return (
    <ProfilePage title={t.profileDeveloper}>
      <Card>
        <ProfileSwitch testID="simulate-mesh" label={t.simulateMesh} value={shell.simulatedMesh} onChange={shell.setSimulatedMesh} />
      </Card>
    </ProfilePage>
  );
}
