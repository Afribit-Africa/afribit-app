import React, { type ReactNode } from "react"
import { Pressable, StyleSheet, View } from "react-native"

import { Icon, Screen, Text, color, radius, space, touchTarget } from "@afribit/design"
import { useI18nContext } from "@app/i18n/i18n-react"

const setupSteps = [1, 2, 3, 4, 5, 6]

export const WalletSetupFrame = ({
  step,
  title,
  onBack,
  footer,
  children,
}: {
  step: number
  title: string
  onBack?: () => void
  footer: ReactNode
  children: ReactNode
}) => {
  const { LL } = useI18nContext()

  return (
    <Screen footer={footer}>
      <View style={styles.navigation}>
        {onBack && (
          <Pressable accessibilityRole="button" accessibilityLabel={LL.common.back()}
            testID="wallet-setup-back" onPress={onBack} style={styles.back}>
            <Icon name="arrow-back" />
          </Pressable>
        )}
        <View style={styles.progress} accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          {setupSteps.map((index) => (
            <View key={index} style={[styles.segment, index <= step && styles.complete]} />
          ))}
        </View>
      </View>
      <Text accessibilityRole="header" variant="welcome">{title}</Text>
      {children}
    </Screen>
  )
}

const styles = StyleSheet.create({
  navigation: { flexDirection: "row", alignItems: "center", gap: space.s, minHeight: touchTarget },
  back: { minWidth: touchTarget, minHeight: touchTarget, alignItems: "center", justifyContent: "center" },
  progress: { flex: 1, flexDirection: "row", gap: space.s },
  segment: { flex: 1, height: space.xs, backgroundColor: color.divider, borderRadius: radius.pill },
  complete: { backgroundColor: color.ink },
})
