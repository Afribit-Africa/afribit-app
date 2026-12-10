import { Button, Card, Icon, Text, color, space } from '@afribit/design';
import type { Locale } from '@afribit/feature-sdk';
import { StyleSheet, View } from 'react-native';
import { strings } from '../i18n';
import { openMeshDnsSettings } from './connectivity';
import { settingsPathFor, type MeshDnsFix } from './meshDns';

/**
 * Shown on Afribit Mesh Wi-Fi when a phone setting (Private DNS hostname or a VPN) stops the
 * phone from finding the mesh. Android does not let apps change these, so the card says what
 * to switch, where it is on this phone, and opens Settings in one tap. The shell checks
 * again when the person comes back to the app.
 */
export function MeshDnsCard({ fix, locale }: { fix: MeshDnsFix | null; locale: Locale }) {
  if (fix === null) return null;
  const t = strings[locale];
  const vpn = fix.kind === 'vpn';
  const path = settingsPathFor(fix.manufacturer);
  const where = path === 'xiaomi' ? t.meshDnsPathXiaomi : path === 'samsung' ? t.meshDnsPathSamsung : t.meshDnsPathGeneric;
  return (
    <Card style={{ backgroundColor: color.warningTint, borderColor: color.warning }}>
      <View testID={`mesh-dns-${fix.kind}`} accessibilityRole="alert" style={styles.row}>
        <Icon name={vpn ? 'lock-closed-outline' : 'settings-outline'} size={24} tint={color.warning} />
        <View style={styles.flex}>
          <Text variant="section" tone="warning">{vpn ? t.meshVpnTitle : t.meshDnsTitle}</Text>
          <Text variant="supporting">{vpn ? t.meshVpnBody : t.meshDnsBody}</Text>
          {vpn ? null : <Text variant="supporting" tone="muted">{where}</Text>}
        </View>
      </View>
      <Button testID="mesh-dns-open-settings" label={t.openSettings} icon="open-outline" onPress={() => void openMeshDnsSettings(fix.kind)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.m, alignItems: 'flex-start', marginBottom: space.m },
  flex: { flex: 1, gap: space.xs },
});
