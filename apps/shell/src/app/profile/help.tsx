import { Button, Card, Divider, ListRow, Text } from '@afribit/design';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { Alert, Linking, Platform, Share } from 'react-native';
import { clearLastCrash, lastCrash } from '../../../modules/afribit-crash-recorder';
import { connectivityLabel, meshTrustLabel, pick, strings } from '../../i18n';
import { ProfilePage } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';
import { SUPPORT_EMAIL, supportMailto, supportReportBody } from '../../shell/supportCore';

export default function Help() {
  const shell = useShell();
  const { locale } = shell.setup;
  const t = strings[locale];
  const [crash, setCrash] = useState<string | null>(() => lastCrash());
  const paused = shell.crashes.quarantined.map((id) => shell.registry.get(id)).filter((feature) => feature !== undefined);
  const version = Constants.expoConfig?.version ?? '';

  const report = () => {
    const body = supportReportBody({ appVersion: version, os: Platform.OS, osVersion: String(Platform.Version), locale,
      connectivity: connectivityLabel(shell.connectivity.state, locale), meshTrust: meshTrustLabel(shell.connectivity.meshTrust, locale) });
    void Linking.openURL(supportMailto(t.reportProblem, body)).catch(() => Alert.alert(t.reportProblem, SUPPORT_EMAIL));
  };

  const shareCrash = (entry: string) => {
    void Share.share({ title: t.crashReport, message: `Afribit OS ${version} (${Platform.OS} ${String(Platform.Version)})\n${entry}` });
  };
  return (
    <ProfilePage title={t.help}>
      <Card>
        {crash ? (
          <>
            <ListRow testID="profile-crash-report" icon="bug-outline" title={t.crashReport} detail={t.crashReportDetail}
              onPress={() => shareCrash(crash)} />
            <Button testID="profile-crash-clear" label={t.crashReportClear} kind="quiet" onPress={() => {
              clearLastCrash();
              setCrash(null);
            }} />
            <Divider />
          </>
        ) : null}
        <ListRow testID="profile-report" icon="help-circle-outline" title={t.reportProblem} onPress={report} />
        <Divider />
        <ListRow testID="profile-email" icon="mail-outline" title={t.emailAfribit} onPress={() => {
          void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => Alert.alert(t.emailAfribit, SUPPORT_EMAIL));
        }} />
        <Divider />
        <ListRow testID="profile-alerts" icon="notifications-outline" title={t.alertsTitle} onPress={() => router.push('/alerts')} />
      </Card>
      {paused.length > 0 ? (
        <Card>
          <Text variant="section">{t.pausedApps}</Text>
          {paused.map((feature, index) => (
            <Fragment key={feature.manifest.id}>
              {index ? <Divider /> : null}
              <ListRow title={pick(feature.manifest.displayName, locale)}
                trailing={<Button testID={`release-${feature.manifest.id}`} label={t.tryAgain} kind="secondary" onPress={() => void shell.releaseApp(feature.manifest.id)} />} />
            </Fragment>
          ))}
        </Card>
      ) : null}
    </ProfilePage>
  );
}
