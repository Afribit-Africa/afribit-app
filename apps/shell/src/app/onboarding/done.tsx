import { Button, Icon, Screen, Text, color, space } from '@afribit/design';
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { strings } from '../../i18n';
import { useShell } from '../../shell/ShellProvider';
import { StepDots } from '../../shell/StepDots';
import { useFinishSetup } from '../../shell/useFinishSetup';

/** The last step after "Skip" on the Wallet step. "Create my wallet" no longer passes through here. */
export default function Done() {
  // Kept so an old link with next=wallet still opens the Wallet after setup.
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { setup } = useShell();
  const t = strings[setup.locale];
  const { finishing, finish } = useFinishSetup();
  return (
    <Screen footer={<Button testID="done-home" label={t.goHome} busy={finishing} onPress={() => void finish({ openWallet: next === 'wallet' })} />}>
      <StepDots step={8} />
      <View style={styles.hero}>
        <Icon name="checkmark" size={44} tint={color.forest} />
      </View>
      <Text variant="welcome">{t.doneTitle(setup.nickname)}</Text>
      <Text variant="body" tone="muted">{t.doneBody}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { width: 80, height: 80, borderRadius: 40, backgroundColor: color.forestTint, alignItems: 'center', justifyContent: 'center', marginTop: space.xl },
});
