import { Button, Card, ListRow, Text, avatarCharacter } from '@afribit/design';
import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput } from 'react-native';
import { strings } from '../../i18n';
import { ProfilePage, profileInput } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';
import { cleanNickname } from '../onboarding/nickname';

export default function EditProfile() {
  const { setup, updateSetup } = useShell();
  const t = strings[setup.locale];
  const [nickname, setNickname] = useState(setup.nickname);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const clean = cleanNickname(nickname);
  const valid = clean.length >= 2;

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(false);
    try {
      await updateSetup({ nickname: clean });
      router.back();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <ProfilePage title={t.profileEdit} footer={<Button testID="profile-save" label={t.profileSave} disabled={!valid} busy={busy} onPress={() => void save()} />}>
      <Text variant="section">{t.nickname}</Text>
      <TextInput testID="profile-nickname" accessibilityLabel={t.nickname} value={nickname} onChangeText={setNickname}
        autoCapitalize="words" autoCorrect={false} autoComplete="off" maxLength={32} returnKeyType="done"
        style={profileInput} onSubmitEditing={() => void save()} />
      <Text tone="muted" variant="supporting">{t.nicknameHint}</Text>
      <Card>
        <ListRow testID="profile-edit-character" icon="person-circle-outline" title={t.profileCharacter}
          detail={avatarCharacter(setup.avatarId)?.label[setup.locale]} onPress={() => router.push('/profile/avatar')} />
      </Card>
      {error ? <Text tone="error" accessibilityRole="alert">{t.profileSaveFailed}</Text> : null}
    </ProfilePage>
  );
}
