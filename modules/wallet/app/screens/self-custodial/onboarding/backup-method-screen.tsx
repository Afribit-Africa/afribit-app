import React from "react"
import { Platform } from "react-native"

import { Button, Screen, Text } from "@afribit/design"
import { useI18nContext } from "@app/i18n/i18n-react"

import {
  MigrationCheckpoint,
  useMigrationBackupCheckpoint,
} from "../../account-migration/hooks"

import { useBackupMethods } from "./hooks"
import { getCloudProviderName } from "./utils"

export const BackupMethodScreen: React.FC = () => {
  const { LL } = useI18nContext()

  const {
    isCredentialBackupAvailable,
    credentialLoading,
    handleCredentialBackup,
    handleCloudBackup,
    handleManualBackup,
  } = useBackupMethods()

  useMigrationBackupCheckpoint(MigrationCheckpoint.BackupMethod)

  const cloudProvider = getCloudProviderName(LL)
  /** Credential-based backup is not yet wired on iOS (see the TODO below). */
  const isNonIosPlatform = Platform.OS !== "ios"
  const canShowCredentialBackup = isNonIosPlatform && isCredentialBackupAvailable

  return (
    <Screen
      edges={["bottom"]}
      footer={
        <>
          <Button
            label={cloudProvider}
            onPress={handleCloudBackup}
            testID="backup-cloud-button"
          />
          {/* TODO: disabled on iOS while credential-based backup integration is completed */}
          {canShowCredentialBackup && (
            <Button
              label={LL.BackupScreen.BackupMethod.passwordManager()}
              kind="secondary"
              onPress={handleCredentialBackup}
              busy={credentialLoading}
              testID="backup-credential-button"
            />
          )}
          <Button
            label={LL.BackupScreen.BackupMethod.manualBackup()}
            kind="secondary"
            onPress={handleManualBackup}
            testID="backup-manual-button"
          />
        </>
      }
    >
      <Text variant="welcome" accessibilityRole="header">
        {LL.BackupScreen.BackupMethod.title()}
      </Text>
      <Text tone="muted">
        {LL.BackupScreen.BackupMethod.subtitle({ provider: cloudProvider })}
      </Text>
    </Screen>
  )
}
