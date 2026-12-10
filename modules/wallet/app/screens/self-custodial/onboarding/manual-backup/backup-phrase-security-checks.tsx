import React, { useState } from "react"
import { Button, Screen, Text } from "@afribit/design"
import { RevealedCheckboxList } from "@app/components/revealed-checkbox-list"
import { useI18nContext } from "@app/i18n/i18n-react"

type Props = {
  onContinue: () => void
}
export const BackupPhraseSecurityChecks: React.FC<Props> = ({ onContinue }) => {
  const { LL } = useI18nContext()

  const [areAllChecked, setAreAllChecked] = useState(false)

  const checkLabels = [
    LL.BackupScreen.ManualBackup.Alerts.check1(),
    LL.BackupScreen.ManualBackup.Alerts.check2(),
    LL.BackupScreen.ManualBackup.Alerts.check3(),
  ]

  return (
    <Screen
      edges={["bottom"]}
      footer={
        <Button
          label={LL.common.continue()}
          disabled={!areAllChecked}
          onPress={onContinue}
          testID="backup-alerts-continue"
        />
      }
    >
      <Text variant="welcome" accessibilityRole="header">
        {LL.BackupScreen.ManualBackup.Alerts.title()}
      </Text>
      <RevealedCheckboxList
        tone="ink"
        labels={checkLabels}
        testIdPrefix="backup-alert-check"
        onAllCheckedChange={setAreAllChecked}
      />
    </Screen>
  )
}
