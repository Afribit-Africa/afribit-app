import { Button, Card, Icon, Screen, Stack, Text, color, radius, space, touchTarget } from '@afribit/design';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import { strings } from '../../i18n';
import { askDeviceLock } from '../../shell/deviceLock';
import { revealIdentityBackup } from '../../shell/identity';
import { useShell } from '../../shell/ShellProvider';
import { screenSecurity } from '../../shell/screenSecurity';

/** Groups of four, so the key can be copied onto paper and checked back a block at a time. */
const groupKey = (key: string): readonly string[] => key.match(/.{1,4}/g) ?? [];

const OWNER = 'identity-backup';

/**
 * Profile → Recovery key.
 * The key is read only after the device lock, shown with screen capture blocked, and dropped as
 * soon as the app leaves the foreground or the screen loses focus. It is never copied to the clipboard.
 */
export default function IdentityBackup() {
  const { setup, markIdentityBackedUp } = useShell();
  const t = strings[setup.locale];
  const [key, setKey] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    void screenSecurity(OWNER, true);
    return () => {
      setKey(null);
      void screenSecurity(OWNER, false);
    };
  }, []));

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') setKey(null); });
    return () => sub.remove();
  }, []);

  const show = async () => {
    setBusy(true);
    setNote(null);
    try {
      const lock = await askDeviceLock(t.backupLockReason);
      if (lock === 'cancelled') { setNote(t.backupCancelled); return; }
      if (lock === 'no-lock') setNote(t.backupNoLock);
      setKey(await revealIdentityBackup());
    } catch {
      setNote(t.backupError);
    } finally {
      setBusy(false);
    }
  };

  const saved = async () => {
    setKey(null);
    await markIdentityBackedUp();
    router.back();
  };

  return (
    <Screen
      footer={key
        ? <Button testID="backup-saved" label={t.backupSaved} onPress={() => void saved()} />
        : <Button testID="backup-show" label={t.backupShow} busy={busy} icon="key-outline" onPress={() => void show()} />}
    >
      <Stack gap={space.l}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={() => router.back()} style={styles.back} hitSlop={8}>
          <Icon name="chevron-back" size={20} />
          <Text variant="button">{t.back}</Text>
        </Pressable>
        <Text variant="screen" accessibilityRole="header">{t.backupTitle}</Text>
        <Text variant="body" tone="muted">{t.backupIntro}</Text>
        <Text variant="supporting" tone={setup.identityBackedUp ? 'muted' : 'error'}>{setup.identityBackedUp ? t.backedUp : t.notBackedUp}</Text>
        {note ? <Text testID="backup-note" variant="supporting" tone="error">{note}</Text> : null}
        {key ? (
          <Card>
            <View testID="backup-key" style={styles.grid} accessibilityLabel={key.split('').join(' ')}>
              {groupKey(key).map((block, i) => (
                <Text key={`${i}-${block}`} variant="body" style={styles.block} selectable={false}>{block}</Text>
              ))}
            </View>
          </Card>
        ) : null}
      </Stack>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: touchTarget, alignSelf: 'flex-start' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  block: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    paddingHorizontal: space.xs,
    backgroundColor: color.paper,
    borderRadius: radius.control,
  },
});
