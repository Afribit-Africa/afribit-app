import React, { PropsWithChildren } from "react"
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, TextInputProps, View } from "react-native"
import { Text } from "@rn-vui/themed"
import { SafeAreaView } from "react-native-safe-area-context"

import { GaloyIcon, icons } from "@app/components/atomic/galoy-icon"
import { payColors, payMeasure } from "@app/rne-theme/afribit-pay"
import { fonts } from "@app/rne-theme/fonts"
import { MAX_FONT_SIZE_MULTIPLIER } from "@app/rne-theme/text-scaling"
import { radius, spacing } from "@app/rne-theme/tokens"
import { useI18nContext } from "@app/i18n/i18n-react"
import { payCopy } from "@app/i18n/afribit-pay"

type IconName = keyof typeof icons

export const PayRow = ({
  label,
  onPress,
  icon,
  primary = false,
  disabled = false,
  testID,
}: {
  label: string
  onPress: () => void
  icon?: IconName
  primary?: boolean
  disabled?: boolean
  testID?: string
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [
      styles.row,
      primary && styles.primary,
      (pressed || disabled) && styles.dimmed,
    ]}
    testID={testID}
  >
    {icon && (
      <GaloyIcon name={icon} size={payMeasure.actionIcon} color={payColors.accent} />
    )}
    <Text type="p1" bold style={[styles.rowLabel, primary && styles.primaryInk]}>
      {label}
    </Text>
  </Pressable>
)

export const PaySheet = ({
  title,
  onClose,
  children,
}: PropsWithChildren<{ title: string; onClose: () => void }>) => {
  const { locale } = useI18nContext()
  return (
    <Modal visible transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.overlay}
      >
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <SafeAreaView
          accessibilityViewIsModal
          edges={["left", "right", "bottom"]}
          style={styles.sheet}
        >
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            <Text type="h2" accessibilityRole="header" style={styles.ink}>
              {title}
            </Text>
            {children}
            <PayRow label={payCopy(locale).close} onPress={onClose} />
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  )
}

export const PayField = ({
  label,
  error,
  ...input
}: Pick<TextInputProps, "value" | "onChangeText" | "keyboardType" | "testID" | "autoComplete"> & {
  label: string
  error?: string
}) => (
  <View style={styles.field}>
    <Text type="p2" bold style={styles.ink}>{label}</Text>
    <TextInput
      {...input}
      accessibilityLabel={label}
      accessibilityHint={error}
      maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
      autoCorrect={false}
      selectionColor={payColors.accent}
      style={[styles.input, error ? styles.invalid : undefined]}
    />
    {error ? (
      <Text type="p2" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
    ) : null}
  </View>
)

export const PayValue = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.valueRow}>
    <Text type="p2" style={styles.muted}>{label}</Text>
    <Text type="p2" bold style={styles.ink}>{value}</Text>
  </View>
)

const styles = StyleSheet.create({
  row: {
    minHeight: payMeasure.touch,
    borderRadius: radius.lg,
    borderColor: payColors.border,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: payColors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  rowLabel: { color: payColors.text, flexShrink: 1, textAlign: "center" },
  ink: { color: payColors.text },
  muted: { color: payColors.muted },
  error: { color: payColors.danger },
  primary: { backgroundColor: payColors.accentSurface, borderColor: payColors.accentSurface },
  primaryInk: { color: payColors.onAccent },
  dimmed: { opacity: 0.68 },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: payColors.scrim },
  sheet: {
    backgroundColor: payColors.background,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    maxHeight: payMeasure.sheetHeight,
  },
  body: { padding: spacing.xxl, gap: spacing.xl },
  field: { gap: spacing.sm },
  input: {
    minHeight: payMeasure.touch,
    padding: spacing.lg,
    color: payColors.text,
    backgroundColor: payColors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: payColors.muted,
    fontFamily: fonts.regular,
    fontSize: 18,
  },
  invalid: { borderColor: payColors.danger },
  valueRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: spacing.md },
})
