import React from "react"
import { StyleSheet, View } from "react-native"

import { Button, Text, color, sidePadding, space } from "@afribit/design"
import { CheckboxRow } from "@app/components/checkbox-row"
import { InfoBanner } from "@app/components/info-banner"
import { PasswordInput } from "@app/components/password-input"
import { RichText } from "@app/components/rich-text"
import { Screen } from "@app/components/screen"
import { SensitiveActionGate } from "@app/components/sensitive-action-gate"
import { useScreenSecurity } from "@app/hooks/use-screen-security"
import { useI18nContext } from "@app/i18n/i18n-react"
import {
  MigrationCheckpoint,
  useMigrationBackupCheckpoint,
} from "@app/screens/account-migration/hooks"
import { testProps } from "@app/utils/testProps"

import { useCloudBackup, useCloudBackupForm } from "./hooks"
import { getCloudProviderName } from "./utils"

/** W-D11: uploading the wallet is an export, so it asks again first. */
export const CloudBackupScreen: React.FC = () => {
  const { LL } = useI18nContext()
  return (
    <SensitiveActionGate description={LL.BackupScreen.CloudBackup.authDescription()}>
      <CloudBackupContent />
    </SensitiveActionGate>
  )
}

const CloudBackupContent: React.FC = () => {
  const { LL } = useI18nContext()

  const cloudProvider = getCloudProviderName(LL)

  // The encryption password is typed here, and PasswordInput's eye toggle shows it in
  // plain text. Guarded from mount, not from the moment encryption is switched on, so
  // the first keystroke never lands on an unguarded frame.
  useScreenSecurity()

  const {
    isEncrypted,
    password,
    confirmPassword,
    toggleEncryption,
    setPassword,
    setConfirmPassword,
    markPasswordTouched,
    markConfirmPasswordTouched,
    passwordError,
    confirmPasswordError,
    isValid,
  } = useCloudBackupForm()

  const { handleBackup, loading } = useCloudBackup({ isEncrypted, password })

  useMigrationBackupCheckpoint(MigrationCheckpoint.CloudBackup)

  /** The backup commits the passphrase it was started with, so it stays put
   *  while it runs. */
  const isContinueDisabled = !isValid || loading

  return (
    <Screen preset="scroll" backgroundColor={color.paper} keyboardShouldPersistTaps="handled">
      <View style={styles.container}>
        <View>
          <View style={styles.heroContainer}>
            <Text variant="welcome" accessibilityRole="header">
              {LL.BackupScreen.CloudBackup.title()}
            </Text>
            <Text tone="muted">
              {LL.BackupScreen.CloudBackup.description({ provider: cloudProvider })}
            </Text>
          </View>

          <View style={styles.formContainer}>
            <CheckboxRow
              tone="ink"
              label={LL.BackupScreen.CloudBackup.encryptCheckbox()}
              isChecked={isEncrypted}
              onPress={toggleEncryption}
              disabled={loading}
              centered
              {...testProps("encrypt-checkbox")}
            />

            {isEncrypted && (
              <View style={styles.encryptionFields}>
                <PasswordInput
                  label={LL.BackupScreen.CloudBackup.password()}
                  value={password}
                  onChangeText={setPassword}
                  onBlur={markPasswordTouched}
                  placeholder={LL.BackupScreen.CloudBackup.passwordPlaceholder()}
                  error={passwordError}
                  disabled={loading}
                  {...testProps("cloud-password-input")}
                />
                <PasswordInput
                  label={LL.BackupScreen.CloudBackup.confirmPassword()}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  onBlur={markConfirmPasswordTouched}
                  placeholder={LL.BackupScreen.CloudBackup.confirmPasswordPlaceholder()}
                  error={confirmPasswordError}
                  disabled={loading}
                  {...testProps("cloud-confirm-password-input")}
                />

                <InfoBanner
                  title={LL.BackupScreen.CloudBackup.importantTitle()}
                  icon="warning"
                  iconColor="warning"
                >
                  <RichText
                    text={LL.BackupScreen.CloudBackup.importantMessage({
                      bold: `<bold>${LL.BackupScreen.CloudBackup.importantMessageBold()}</bold>`,
                    })}
                  />
                </InfoBanner>
              </View>
            )}
          </View>
        </View>

        <View style={styles.buttonsContainer}>
          <Button
            label={LL.BackupScreen.CloudBackup.continueButton()}
            disabled={isContinueDisabled}
            busy={loading}
            onPress={handleBackup}
            testID="cloud-backup-continue"
          />
        </View>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "space-between",
    padding: sidePadding,
    gap: space.xl,
  },
  heroContainer: {
    marginBottom: space.l,
    gap: space.s,
  },
  formContainer: {
    gap: space.m,
  },
  encryptionFields: {
    gap: 0,
    alignSelf: "stretch",
  },
  buttonsContainer: { paddingTop: space.s },
})
