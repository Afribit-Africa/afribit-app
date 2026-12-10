import React from "react"
import { Pressable, View } from "react-native"

import { makeStyles, Text, useTheme } from "@rn-vui/themed"
import { color, touchTarget } from "@afribit/design"
import { fonts } from "@app/rne-theme/fonts"

import { GaloyIcon } from "../atomic/galoy-icon"

type CheckboxRowProps = {
  label: string
  isChecked: boolean
  onPress: () => void
  centered?: boolean
  disabled?: boolean
  testID?: string
  tone?: "ink"
}

export const CheckboxRow: React.FC<CheckboxRowProps> = ({
  label,
  isChecked,
  onPress,
  centered,
  disabled,
  testID,
  tone,
}) => {
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()

  return (
    <Pressable
      disabled={disabled}
      style={[styles.container, tone === "ink" && styles.inkTarget, centered && styles.centered, disabled && styles.disabled]}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isChecked, disabled }}
      testID={testID}
    >
      <View style={[styles.checkbox, isChecked && (tone === "ink" ? styles.inkChecked : styles.checkboxChecked)]}>
        {isChecked && <GaloyIcon name="check" size={14} color={tone === "ink" ? color.white : colors.textOnAccent} />}
      </View>
      <Text style={[styles.label, centered && styles.labelCentered]}>{label}</Text>
    </Pressable>
  )
}

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.textDisabled,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  inkTarget: { minHeight: touchTarget },
  inkChecked: { backgroundColor: color.ink, borderColor: color.ink },
  label: {
    flex: 1,
    color: colors.textOnBackground,
    fontSize: 14,
    fontFamily: fonts.regular,
    lineHeight: 20,
  },
  centered: {
    alignSelf: "center",
  },
  labelCentered: {
    flex: 0,
  },
  disabled: {
    opacity: 0.5,
  },
}))
