import { Button, Card, Icon, Text, color, space } from '@afribit/design';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { strings } from '../i18n';
import { joinMesh } from './meshJoin';
import { useShell } from './ShellProvider';

/**
 * Shown where passes need this phone to be joined to the Mesh. "Join Mesh" asks the mesh
 * controller for a ticket over the Wi-Fi and redeems it, so no browser or captive page is needed.
 */
export function MeshJoinCard({ unauthorized, onJoined }: { readonly unauthorized: boolean; readonly onJoined: () => void }) {
  const shell = useShell();
  const t = strings[shell.setup.locale];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const join = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await joinMesh();
      if (result.kind === 'joined' || result.kind === 'restored') {
        shell.markMeshAttested();
        onJoined();
        return;
      }
      setMessage(result.kind === 'denied' ? (result.error ?? t.joinDenied) : result.kind === 'not-on-mesh' ? t.joinMeshOffMesh : t.joinMeshNotReady);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={styles.stateIcon}><Icon name="wifi-outline" size={26} tint={color.muted} /></View>
      <Text variant="section">{unauthorized ? t.passesUnauthorized : t.passesNotJoined}</Text>
      {unauthorized ? null : <Text variant="supporting" tone="muted">{t.passesNotJoinedBody}</Text>}
      {message ? <Text testID="mesh-join-message" variant="supporting" tone="error">{message}</Text> : null}
      <Button testID="mesh-join" label={busy ? t.joinMeshBusy : t.joinMesh} busy={busy} icon="wifi-outline" onPress={() => void join()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  stateIcon: { width: 56, height: 56, borderRadius: 16, backgroundColor: color.paper, alignItems: 'center', justifyContent: 'center', marginBottom: space.s },
});
