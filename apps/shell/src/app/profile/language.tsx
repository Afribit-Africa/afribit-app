import { Choice, Stack, Text, space } from '@afribit/design';
import { useState } from 'react';
import { strings } from '../../i18n';
import { ProfilePage } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';

export default function Language() {
  const { setup, updateSetup } = useShell();
  const t = strings[setup.locale];
  const [failed, setFailed] = useState(false);
  return (
    <ProfilePage title={t.language}>
      <Stack gap={space.s}>
        {(['en', 'sw'] as const).map((locale) => (
          <Choice key={locale} testID={`profile-lang-${locale}`} label={t.langNames[locale]} selected={setup.locale === locale}
            onPress={() => {
              setFailed(false);
              void updateSetup({ locale }).catch(() => setFailed(true));
            }} />
        ))}
      </Stack>
      {failed ? <Text tone="error" accessibilityRole="alert">{t.profileSaveFailed}</Text> : null}
    </ProfilePage>
  );
}
