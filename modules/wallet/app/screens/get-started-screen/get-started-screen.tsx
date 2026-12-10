import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { useNavigation } from "@react-navigation/native"
import type { NativeStackNavigationProp } from "@react-navigation/native-stack"

import { Button, Icon, Text, color, radius, space } from "@afribit/design"
import { AfribitLogo } from "@app/components/afribit-logo"
import { WalletSetupFrame } from "@app/components/wallet-setup-frame"
import { useFeatureFlags } from "@app/config/feature-flags-context"
import { useAppConfig } from "@app/hooks"
import {
  ACCOUNT_OPTION_TO_FLOW,
  AccountOption,
  useAccountTypeOptions,
} from "@app/hooks/use-account-type-options"
import { useCreationBlock } from "@app/hooks/use-creation-block"
import { useIsMounted } from "@app/hooks/use-is-mounted"
import { useSecretMenuTrigger } from "@app/hooks/use-secret-menu-trigger"
import { useI18nContext } from "@app/i18n/i18n-react"
import { subscribeWalletCreation, takeWalletCreation } from "@app/navigation/create-request"
import {
  ChooseExperienceContinueRoute,
  RootStackParamList,
} from "@app/navigation/stack-param-lists"
import { AccountTypeMode } from "@app/types/account"
import { logGetStartedAction } from "@app/utils/analytics"

import { PhoneLoginInitiateType } from "../phone-auth-screen/phone-login-initiate-type"
import useAppCheckToken from "./use-device-token"

export const GetStartedScreen: React.FC = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, "getStarted">>()
  const { LL } = useI18nContext()
  const { deviceAccountEnabled, nonCustodialEnabled } = useFeatureFlags()
  const { defaultSelected, options, selfCustodialTemporarilyDisabled } = useAccountTypeOptions()
  const isPersonalWalletOffered =
    options.includes(AccountOption.SelfCustodial) && !selfCustodialTemporarilyDisabled
  const { checkBlockReason, isChecking, isFirstSignupRuleReady } = useCreationBlock()
  const isMounted = useIsMounted()
  const appCheckToken = useAppCheckToken({ skip: !deviceAccountEnabled })
  const handleSecretMenuTap = useSecretMenuTrigger()
  const { appConfig: { galoyInstance: { id } } } = useAppConfig()

  const logCreateAccountPress = () =>
    logGetStartedAction({
      action: "create_device_account",
      createDeviceAccountEnabled: Boolean(appCheckToken),
    })

  const handleCreateAccount = async () => {
    if (!defaultSelected) {
      logCreateAccountPress()
      navigation.navigate("accountTypeSelection", { mode: AccountTypeMode.Create })
      return
    }

    const blockReason = await checkBlockReason(defaultSelected)
    if (!isMounted()) return
    if (blockReason) {
      navigation.navigate("unsupportedRegion", { reason: blockReason })
      return
    }
    logCreateAccountPress()

    if (defaultSelected === AccountOption.SelfCustodial) {
      navigation.navigate("selfCustodialChooseExperience", {
        onContinue: { route: ChooseExperienceContinueRoute.AcceptTerms },
      })
      return
    }
    navigation.navigate("acceptTermsAndConditions", {
      flow: ACCOUNT_OPTION_TO_FLOW[defaultSelected],
    })
  }

  // The shell's setup handoff opens the same choice as the Welcome button.
  const createRef = React.useRef(handleCreateAccount)
  createRef.current = handleCreateAccount
  React.useEffect(() => {
    if (!isPersonalWalletOffered) return
    const startIfRequested = () => {
      if (takeWalletCreation(Date.now())) createRef.current().catch(() => undefined)
    }
    startIfRequested()
    return subscribeWalletCreation(startIfRequested)
  }, [isPersonalWalletOffered])

  const handleLogin = () => {
    logGetStartedAction({
      action: "log_in",
      createDeviceAccountEnabled: Boolean(appCheckToken),
    })
    if (nonCustodialEnabled) {
      navigation.navigate("accountTypeSelection", { mode: AccountTypeMode.Restore })
      return
    }
    navigation.navigate("login", { type: PhoneLoginInitiateType.Login })
  }

  return (
    <WalletSetupFrame
      step={1}
      title={LL.WalletSetup.welcome()}
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      footer={
        <>
          <Button
            label={LL.WalletSetup.create()}
            testID="create-account-button"
            onPress={() => { handleCreateAccount().catch(() => undefined) }}
            disabled={defaultSelected !== null && !isFirstSignupRuleReady}
            busy={isChecking}
          />
          <Button
            label={LL.WalletSetup.existing()}
            kind="secondary"
            testID="login-button"
            onPress={handleLogin}
          />
        </>
      }
    >
      <Pressable onPress={handleSecretMenuTap} style={styles.logo} testID="logo-button">
        <AfribitLogo size={space.x3} />
      </Pressable>
      {id !== "Main" && <Text variant="supporting" tone="muted">{id}</Text>}
      <View style={styles.hero}>
        <Icon name="wallet" size={space.x4} />
      </View>
    </WalletSetupFrame>
  )
}

const styles = StyleSheet.create({
  logo: { alignSelf: "flex-start" },
  hero: {
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.xxl,
    padding: space.xl,
    borderRadius: radius.pill,
    backgroundColor: color.paperShade,
  },
})
