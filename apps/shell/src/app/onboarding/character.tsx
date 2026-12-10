import { Button, Screen, Text, avatarCharacter, defaultAvatarId } from '@afribit/design';
import { router } from 'expo-router';
import { useState } from 'react';
import { strings } from '../../i18n';
import { CharacterPicker } from '../../shell/CharacterPicker';
import { useProfileActions } from '../../shell/profileApi';
import { useAvatarVisibility } from '../../shell/useAvatarVisibility';
import { useShell } from '../../shell/ShellProvider';
import { StepDots } from '../../shell/StepDots';

export default function OnboardingCharacter() {
  const { setup } = useShell();
  const { updateProfile } = useProfileActions();
  const t = strings[setup.locale];
  const avatar = useAvatarVisibility();
  const [id, setId] = useState(avatarCharacter(setup.avatarId)?.id ?? defaultAvatarId);
  const [motion, setMotion] = useState(setup.avatarMotion);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async (skip: boolean) => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await updateProfile(skip ? { avatarId: defaultAvatarId, avatarMotion: false } : { avatarId: id, avatarMotion: motion });
      router.push('/onboarding/mesh');
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Screen onScroll={avatar.onScroll} footer={<>
      <Button testID="avatar-onboarding-continue" label={t.continue} busy={saving} onPress={() => void save(false)} />
      <Button testID="avatar-onboarding-skip" label={t.skip} disabled={saving} kind="quiet" onPress={() => void save(true)} />
    </>}>
      <StepDots step={3} />
      <Text accessibilityRole="header" variant="screen">{t.profilePickCharacter}</Text>
      <CharacterPicker id={id} motion={motion} name={setup.nickname} locale={setup.locale} onSelect={setId} onMotion={setMotion}
        visible={avatar.visible} onLayout={avatar.onLayout} />
      {failed ? <Text tone="error" accessibilityRole="alert">{t.profileSaveFailed}</Text> : null}
    </Screen>
  );
}
