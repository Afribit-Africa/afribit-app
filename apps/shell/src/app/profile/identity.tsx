import { Button, Card, Divider, ListRow, StatusPill, Text } from '@afribit/design';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Clipboard } from 'react-native';
import { strings } from '../../i18n';
import { ProfilePage } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';

export default function Identity() {
  const { setup, npub, identityError } = useShell();
  const t = strings[setup.locale];
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <ProfilePage title={t.profileIdentity}>
      <Text>{t.profileKeyExplainer}</Text>
      {npub ? (
        <Card>
          <Text variant="supporting" selectable>{npub}</Text>
          <Button testID="profile-copy-npub" label={copied ? t.copied : t.copy} icon="copy-outline" kind="secondary" onPress={() => {
            Clipboard.setString(npub);
            setCopied(true);
          }} />
          <Button testID="profile-npub-qr" label={t.profileQr} icon="qr-code-outline" kind="secondary"
            onPress={() => router.push({ pathname: '/qr', params: { data: npub, caption: t.identityKey } })} />
          <Divider />
          <ListRow testID="profile-recovery-key" title={t.backupTitle} icon="key-outline"
            onPress={() => router.push('/profile/identity-backup')}
            trailing={<StatusPill label={setup.identityBackedUp ? t.backedUp : t.notBackedUp} tone={setup.identityBackedUp ? 'positive' : 'warning'} />} />
        </Card>
      ) : (
        <Text testID="profile-identity-error" tone="muted">{identityError ? t.identityError : t.unavailable}</Text>
      )}
    </ProfilePage>
  );
}
