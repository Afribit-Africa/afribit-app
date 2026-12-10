import { Button, Screen, Text, color, radius, space, touchTarget, type as typo } from '@afribit/design';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { strings } from '../../i18n';
import { useShell } from '../../shell/ShellProvider';

/**
 * Onboarding → "I already have an identity".
 * The typed key goes straight to the keychain; it is never kept anywhere else, and the field is
 * cleared once it is saved. Then setup carries on with the language step as usual.
 */
export default function Restore() {
  const { setup, restoreIdentity } = useShell();
  const t = strings[setup.locale];
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const restore = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await restoreIdentity(value);
      if (result.ok) {
        setValue('');
        router.replace('/onboarding/language');
        return;
      }
      setError(result.reason === 'invalid' ? t.restoreInvalid : t.restoreFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button testID="restore-submit" label={t.restoreButton} busy={busy} disabled={value.trim().length === 0} onPress={() => void restore()} />}>
      <Text variant="screen" accessibilityRole="header">{t.restoreTitle}</Text>
      <Text variant="body" tone="muted">{t.restoreBody}</Text>
      <TextInput
        testID="restore-input"
        value={value}
        onChangeText={(next) => { setValue(next); setError(null); }}
        accessibilityLabel={t.restoreField}
        placeholder="nsec1…"
        placeholderTextColor={color.inputBoundary}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        importantForAutofill="no"
        // Android keyboards do not learn from a visible-password field.
        keyboardType="visible-password"
        spellCheck={false}
        multiline
        style={[styles.input, typo.body]}
      />
      {error ? <Text testID="restore-error" variant="supporting" tone="error">{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: touchTarget * 2,
    borderWidth: 1,
    borderColor: color.inputBoundary,
    borderRadius: radius.control,
    padding: space.l,
    backgroundColor: color.white,
    color: color.ink,
    textAlignVertical: 'top',
  },
});
