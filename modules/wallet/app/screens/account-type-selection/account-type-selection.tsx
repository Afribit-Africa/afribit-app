import React, { useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native"
import type { NativeStackNavigationProp } from "@react-navigation/native-stack"

import { Button, Divider, Icon, Text, color, radius, space, touchTarget, type IconName } from "@afribit/design"
import { WalletSetupFrame } from "@app/components/wallet-setup-frame"
import {
  ACCOUNT_OPTION_TO_FLOW,
  AccountOption,
  useAccountTypeOptions,
} from "@app/hooks/use-account-type-options"
import { useCreationBlock } from "@app/hooks/use-creation-block"
import { useIsMounted } from "@app/hooks/use-is-mounted"
import { useI18nContext } from "@app/i18n/i18n-react"
import {
  ChooseExperienceContinueRoute,
  RootStackParamList,
} from "@app/navigation/stack-param-lists"
import { AccountTypeMode } from "@app/types/account"

import { PhoneLoginInitiateType } from "../phone-auth-screen/phone-login-initiate-type"

const optionOrder = [AccountOption.SelfCustodial, AccountOption.Custodial]

export const AccountTypeSelectionScreen: React.FC = () => {
  const { LL } = useI18nContext()
  const copy = LL.WalletSetup
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()
  const { params } = useRoute<RouteProp<RootStackParamList, "accountTypeSelection">>()
  const isCreate = params.mode === AccountTypeMode.Create
  const { options, defaultSelected, selfCustodialTemporarilyDisabled } = useAccountTypeOptions()
  const { checkBlockReason, isChecking, isFirstSignupRuleReady } = useCreationBlock()
  const isMounted = useIsMounted()
  const [selection, setSelection] = useState<AccountOption | null>(null)
  const selfCustodyAvailable = options.includes(AccountOption.SelfCustodial)
  const selected = selection && options.includes(selection)
    ? selection
    : defaultSelected ?? (isCreate && selfCustodyAvailable ? AccountOption.SelfCustodial : null)

  const handleContinue = async () => {
    if (!selected) return
    if (!isCreate) {
      if (selected === AccountOption.Custodial) {
        navigation.navigate("login", { type: PhoneLoginInitiateType.Login })
      } else {
        navigation.navigate("selfCustodialRestoreMethod")
      }
      return
    }

    if (selected === AccountOption.SelfCustodial) {
      navigation.navigate("selfCustodialChooseExperience", {
        onContinue: { route: ChooseExperienceContinueRoute.AcceptTerms },
      })
      return
    }
    const blockReason = await checkBlockReason(selected)
    if (!isMounted()) return
    if (blockReason) {
      navigation.navigate("unsupportedRegion", { reason: blockReason })
      return
    }
    navigation.navigate("acceptTermsAndConditions", { flow: ACCOUNT_OPTION_TO_FLOW[selected] })
  }

  const waitingForEligibility =
    isCreate && selected === AccountOption.Custodial && !isFirstSignupRuleReady
  const choices: Record<AccountOption, { icon: IconName; label: string; detail: string; id: string }> = {
    [AccountOption.SelfCustodial]: {
      icon: "key-outline",
      label: isCreate ? copy.keepIt() : copy.restoreWallet(),
      detail: isCreate ? copy.onlyYou() : copy.restoreWalletDetail(),
      id: "self-custodial-option",
    },
    [AccountOption.Custodial]: {
      icon: "person-outline",
      label: isCreate ? copy.blinkKeeps() : copy.blinkAccount(),
      detail: isCreate ? copy.blinkSignIn() : copy.blinkMethods(),
      id: "custodial-option",
    },
  }

  return (
    <WalletSetupFrame
      step={2}
      title={isCreate ? copy.choose() : copy.restore()}
      onBack={() => navigation.goBack()}
      footer={
        <Button
          label={LL.AccountTypeSelectionScreen.continueButton()}
          testID="continue-button"
          disabled={!selected || waitingForEligibility}
          busy={isChecking}
          onPress={handleContinue}
        />
      }
    >
      {selfCustodialTemporarilyDisabled && (
        <Text variant="supporting" tone="warning" accessibilityLiveRegion="polite"
          testID="self-custodial-disabled-banner">
          {copy.walletUnavailable()}
        </Text>
      )}
      <View style={styles.options} accessibilityRole="radiogroup">
        {optionOrder.filter((option) => options.includes(option)).map((option, index) => {
          const { icon, label, detail, id } = choices[option]
          const checked = option === selected
          const recommended = isCreate && option === AccountOption.SelfCustodial
          return (
            <React.Fragment key={option}>
              {index > 0 && <Divider />}
              <Pressable
                testID={id}
                accessibilityRole="radio"
                accessibilityState={{ checked, disabled: isChecking }}
                accessibilityLabel={recommended ? `${label}. ${copy.recommended()}. ${detail}` : `${label}. ${detail}`}
                style={({ pressed }) => [styles.option, checked && styles.selected, pressed && styles.pressed]}
                disabled={isChecking}
                onPress={() => setSelection(option)}
              >
                <Icon name={icon} />
                <View style={styles.copy}>
                  {recommended && <Text tone="muted" variant="label">{copy.recommended()}</Text>}
                  <Text variant="section">{label}</Text>
                  <Text variant="supporting" tone="muted">{detail}</Text>
                </View>
                <Icon name={checked ? "radio-button-on" : "radio-button-off"}
                  tint={checked ? color.ink : color.inputBoundary} />
              </Pressable>
            </React.Fragment>
          )
        })}
      </View>
    </WalletSetupFrame>
  )
}

const styles = StyleSheet.create({
  options: { borderColor: color.divider, borderWidth: 1, borderRadius: radius.card, overflow: "hidden" },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: touchTarget,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    backgroundColor: color.white,
  },
  selected: { backgroundColor: color.paperShade },
  pressed: { opacity: 0.76 },
  copy: { flex: 1, minWidth: 0, gap: space.xs },
})
