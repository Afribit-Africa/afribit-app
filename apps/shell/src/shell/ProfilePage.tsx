import { Icon, Screen, Text, color, radius, space, touchTarget, type as typography } from '@afribit/design';
import { router } from 'expo-router';
import { type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { strings } from '../i18n';
import { useShell } from './ShellProvider';

export function ProfilePage({ title, children, footer, onBack, backDisabled, onScroll }: {
  title: string; children: ReactNode; footer?: ReactNode; onBack?: () => void; backDisabled?: boolean;
  onScroll?: ComponentProps<typeof Screen>['onScroll'];
}) {
  const { setup } = useShell();
  const t = strings[setup.locale];
  const back = () => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile');
  return (
    <Screen footer={footer} onScroll={onScroll}>
      <Pressable testID="profile-back" accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack ?? back} disabled={backDisabled} accessibilityState={{ disabled: backDisabled }} style={styles.back}>
        <Icon name="chevron-back" size={space.l} />
        <Text variant="button">{t.back}</Text>
      </Pressable>
      <Text accessibilityRole="header" variant="screen">{title}</Text>
      {children}
    </Screen>
  );
}

export function ProfileSwitch({ label, value, onChange, testID, disabled }: {
  label: string; value: boolean; onChange(value: boolean): void; testID: string; disabled?: boolean;
}) {
  return (
    <View style={styles.switchRow}>
      <Text variant="body" style={styles.switchLabel}>{label}</Text>
      <Switch testID={testID} accessibilityLabel={label} accessibilityRole="switch" value={value}
        disabled={disabled} onValueChange={onChange} trackColor={{ false: color.inputBoundary, true: color.accent }} />
    </View>
  );
}

export const profileInput = StyleSheet.create({
  field: {
    ...typography.body,
    color: color.text,
    backgroundColor: color.surfaceRaised,
    minHeight: touchTarget,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.inputBoundary,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
  },
}).field;

const styles = StyleSheet.create({
  back: { minHeight: touchTarget, flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start' },
  switchRow: { minHeight: touchTarget, flexDirection: 'row', alignItems: 'center', gap: space.m },
  switchLabel: { flex: 1 },
});
