import React from "react"
import { StyleSheet, View } from "react-native"
import { RouteProp, useRoute } from "@react-navigation/native"
import { Button, Icon, Screen, Text, color, radius, space } from "@afribit/design"

import { useI18nContext } from "@app/i18n/i18n-react"
import { RootStackParamList } from "@app/navigation/stack-param-lists"

import { CreationStatus, useCreateWallet } from "./hooks/use-create-wallet"

export const WalletCreationScreen: React.FC = () => {
  const { LL } = useI18nContext()
  const { params } = useRoute<RouteProp<RootStackParamList, "selfCustodialWalletCreation">>()
  const { status, create } = useCreateWallet()
  const copy = LL.WalletCreationScreen
  const creating = status === CreationStatus.Creating
  const failed = status === CreationStatus.Error

  const title = creating ? copy.creating() : failed ? copy.errorTitle() : LL.WalletSetup.onlyYou()
  const detail = creating ? LL.WalletSetup.creatingDetail() : failed ? copy.errorDescription() : LL.WalletSetup.beforeYouCreate()

  return (
    <Screen
      edges={["bottom"]}
      footer={!creating && (
        <Button
          label={failed ? copy.retry() : LL.WalletSetup.create()}
          testID={failed ? "retry-button" : "create-wallet-submit"}
          onPress={() => { void create(params?.mode) }}
        />
      )}
    >
      <View style={styles.icon}>
        <Icon name={failed ? "alert-circle-outline" : "lock-closed-outline"} />
      </View>
      <Text
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        variant="welcome"
        testID={creating ? "creating-text" : failed ? "error-title" : undefined}
      >
        {title}
      </Text>
      <Text tone="muted">{detail}</Text>
    </Screen>
  )
}

const styles = StyleSheet.create({
  icon: {
    alignSelf: "flex-start",
    borderRadius: radius.card,
    backgroundColor: color.paperShade,
    padding: space.m,
  },
})
