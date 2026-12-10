import { Button, Icon, Screen, Text, color, space } from '@afribit/design';
import { Redirect, router } from 'expo-router';
import { strings } from '../../i18n';
import { resetNotice } from '../../shell/resetNotice';

export default function ResetDone() {
  const locale = resetNotice.current();
  if (!locale) return <Redirect href="/onboarding" />;
  const t = strings[locale];
  return (
    <Screen footer={<Button testID="profile-reset-done" label={t.continue} onPress={() => {
      resetNotice.clear();
      router.replace('/onboarding');
    }} />}>
      <Icon name="checkmark-circle-outline" size={space.x3} tint={color.success} />
      <Text accessibilityRole="header" variant="screen">{t.profileRemoveDone}</Text>
      <Text>{t.profileRemoveDoneBody}</Text>
    </Screen>
  );
}
