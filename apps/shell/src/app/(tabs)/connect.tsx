import { AppIcon, Button, Card, Divider, ListRow, MeshMark, Screen, StatusPill, Text, color, space } from '@afribit/design';
import * as IntentLauncher from 'expo-intent-launcher';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Fragment, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { availabilityLabel, pick, strings, type Strings } from '../../i18n';
import { FEATURE_LOOK } from '../../release-policy';
import { MeshAlertCard } from '../../shell/MeshAlertCard';
import { MeshDnsCard } from '../../shell/MeshDnsCard';
import { MESH_PASS_URL } from '../../shell/meshBuy';
import { loadMeshCredentials, type MeshCredentials } from '../../shell/meshCredentials';
import { networkServices, type NetworkNeed } from '../../shell/networkServicesCore';
import { useResetSummary } from '../../shell/profileApi';
import { useShell } from '../../shell/ShellProvider';
import { useScreenFocus } from '../../shell/useScreenFocus';


const NEED_TEXT: Record<NetworkNeed, 'networkWorksOffline' | 'networkNeedsInternet' | 'networkWorksOnMesh' | 'networkNeedsInternetOrMesh'> = {
  offline: 'networkWorksOffline',
  internet: 'networkNeedsInternet',
  mesh: 'networkWorksOnMesh',
  'internet-or-mesh': 'networkNeedsInternetOrMesh',
};

function OfflinePassStatus({ t }: { t: Strings }) {
  const { activePasses, loading } = useResetSummary();
  const status = loading ? t.connectPassCheck
    : activePasses === null ? t.connectPassUnknown
    : activePasses === 0 ? t.connectPassNone : t.connectActivePasses(activePasses);
  return <Text testID="connect-offline-pass-status" variant="supporting" tone="muted">{status}</Text>;
}

/** Connect: honest network state + Afribit Mesh trust (PRD M01). */
export default function Connect() {
  const shell = useShell();
  const { setup, connectivity, probing, registry, availabilityOf } = shell;
  const t = strings[setup.locale];
  const focused = useScreenFocus();
  const [expanded, setExpanded] = useState<'impersonation' | 'clock' | null>(null);
  const onMesh = connectivity.meshTrust !== 'none';
  const hasInternet = connectivity.state === 'INTERNET' || connectivity.state === 'DEGRADED';
  const meshOffline = onMesh && !hasInternet && !shell.meshAlert && !shell.meshDnsFix;
  const { services, paymentNotice } = networkServices(registry.features, availabilityOf, connectivity);
  const checked = connectivity.checkedAt > 0
    ? new Date(connectivity.checkedAt).toLocaleTimeString(setup.locale === 'sw' ? 'sw-KE' : 'en-KE', { hour: '2-digit', minute: '2-digit' })
    : t.connectNotChecked;
  const stateText = onMesh
    ? hasInternet ? [t.connectMeshVerified, t.connectMeshVerifiedBody] : [t.connectMeshOffline, t.connectMeshOfflineBody]
    : hasInternet ? [t.connectOther, t.connectOtherBody]
    : connectivity.checkedAt <= 0 ? [t.connectChecking, t.connectCheckingBody]
    : [t.connectUnverified, t.connectUnverifiedBody];

  const openDateSettings = async () => {
    if (Platform.OS === 'android') {
      try {
        await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.DATE_SETTINGS);
        return;
      } catch {
        // Some Android forks do not expose the direct link.
      }
    }
    setExpanded('clock');
  };
  const openWifiSettings = async () => {
    try {
      await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.WIFI_SETTINGS);
    } catch {
      // The manual instructions remain available.
    }
  };

  // Buy in the app when the Mesh has joined this phone; otherwise keep the portal for the not-joined case.
  const onBuy = async () => {
    let credentials: MeshCredentials | null;
    try {
      credentials = await loadMeshCredentials();
    } catch {
      // A locked or broken keychain is a real failure, not "not joined": tell the user instead of opening the portal.
      Alert.alert(t.passesReadFailed);
      return;
    }
    if (credentials) router.push('/connect/buy');
    else await WebBrowser.openBrowserAsync(MESH_PASS_URL);
  };

  return (
    <Screen edges={['top']}>
      <Text accessibilityRole="header" variant="screen">{t.connectTitle}</Text>
      {shell.meshAlert ? (
        <MeshAlertCard alert={shell.meshAlert} locale={setup.locale}>
          {shell.meshAlert === 'impersonation' ? (
            <>
              <ListRow testID="connect-disconnect" icon="help-circle-outline" title={t.connectDisconnect}
                onPress={() => setExpanded(expanded === 'impersonation' ? null : 'impersonation')} />
              {expanded === 'impersonation' ? (
                <>
                  <Text variant="supporting">{t.connectDisconnectBody}</Text>
                  {Platform.OS === 'android' ? <Button label={t.connectWifiSettings} kind="quiet" onPress={() => void openWifiSettings()} /> : null}
                </>
              ) : null}
            </>
          ) : (
            <>
              <ListRow testID="connect-clock-settings" icon="settings-outline" title={t.connectDateHelp}
                onPress={() => void openDateSettings()} />
              {expanded === 'clock' ? <Text variant="supporting">
                {Platform.OS === 'android' ? t.connectDateHelpAndroid : t.connectDateHelpBody}
              </Text> : null}
            </>
          )}
        </MeshAlertCard>
      ) : shell.meshDnsFix ? (
        <MeshDnsCard fix={shell.meshDnsFix} locale={setup.locale} />
      ) : (
        <Card>
          <View testID="connect-hero" style={styles.hero}>
            <MeshMark tint={onMesh ? color.success : color.textMuted} size={space.x4} />
            <View style={styles.flex}>
              <Text variant="section">{stateText[0]}</Text>
              <Text variant="supporting" tone="muted" testID={meshOffline ? 'connect-mesh-no-internet' : undefined}>{stateText[1]}</Text>
            </View>
          </View>
        </Card>
      )}
      {shell.simulatedMesh ? <StatusPill label={t.simulated} tone="warning" /> : null}
      <Card>
        <Text variant="section">{t.connectHow}</Text>
        <Text variant="supporting" tone="muted">{t.connectHowBody}</Text>
      </Card>
      <Card>
        <ListRow
          testID="connect-my-passes"
          icon="ticket-outline"
          title={t.passesTitle}
          detail={t.passesConnectNote}
          onPress={() => router.push('/connect/passes')}
        />
        {meshOffline && focused ? <OfflinePassStatus key={connectivity.checkedAt} t={t} /> : null}
      </Card>
      <Card>
        <Button testID="connect-buy" label={t.buyPass} icon="ticket-outline" disabled={shell.meshAlert === 'impersonation'} onPress={() => void onBuy()} />
        <Text variant="supporting" tone="muted">{t.buyPassNote}</Text>
      </Card>
      <Card>
        <ListRow icon="time-outline" title={t.lastChecked} detail={checked} />
        <Button testID="connect-recheck" label={t.checkAgain} kind="secondary" busy={probing} onPress={() => void shell.refreshConnectivity()} />
      </Card>
      <Text variant="section">{t.connectWhatWorks}</Text>
      <Card>
        {services.map((s, i) => {
          const feature = registry.get(s.id);
          if (!feature) return null;
          const status = availabilityLabel(availabilityOf(s.id), setup.locale);
          return (
            <Fragment key={s.id}>
              {i > 0 ? <Divider /> : null}
              <ListRow
                testID={`connect-works-${s.id}`}
                leading={<AppIcon id={FEATURE_LOOK[s.id]?.icon ?? s.id} />}
                title={pick(feature.manifest.displayName, setup.locale)}
                detail={t[NEED_TEXT[s.need]]}
                trailing={status ? <StatusPill label={status.label} tone={status.tone} /> : undefined}
                onPress={s.usable ? () => router.push({ pathname: '/service/[id]', params: { id: s.id } }) : undefined}
              />
            </Fragment>
          );
        })}
        {paymentNotice ? <Text variant="supporting" tone="muted">{t.networkNoInternet}</Text> : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', gap: space.m, alignItems: 'center' },
  flex: { flex: 1 },
});
