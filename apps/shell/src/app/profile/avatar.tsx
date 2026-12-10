import { Button, Text, avatarCharacter, defaultAvatarId } from '@afribit/design';
import { router } from 'expo-router';
import { useState } from 'react';
import { strings } from '../../i18n';
import { CharacterPicker } from '../../shell/CharacterPicker';
import { ProfilePage } from '../../shell/ProfilePage';
import { useProfileActions } from '../../shell/profileApi';
import { useAvatarVisibility } from '../../shell/useAvatarVisibility';
import { useShell } from '../../shell/ShellProvider';

export default function EditAvatar() {
  const { setup } = useShell();
  const { updateProfile } = useProfileActions();
  const t = strings[setup.locale];
  const avatar = useAvatarVisibility();
  const [id, setId] = useState(avatarCharacter(setup.avatarId)?.id ?? defaultAvatarId);
  const [motion, setMotion] = useState(setup.avatarMotion);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await updateProfile({ avatarId: id, avatarMotion: motion });
      router.back();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <ProfilePage title={t.profilePickCharacter} onScroll={avatar.onScroll} footer={<Button testID="profile-avatar-save" label={t.profileSave} busy={saving} onPress={() => void save()} />}>
      <CharacterPicker id={id} motion={motion} name={setup.nickname} locale={setup.locale} onSelect={setId} onMotion={setMotion}
        visible={avatar.visible} onLayout={avatar.onLayout} />
      {failed ? <Text tone="error" accessibilityRole="alert">{t.profileSaveFailed}</Text> : null}
    </ProfilePage>
  );
}
