import React, { useState } from "react"
import { StyleSheet } from "react-native"
import { Text } from "@rn-vui/themed"

import { payCopy } from "@app/i18n/afribit-pay"
import { paySendCopy } from "@app/i18n/afribit-pay-send"
import { useI18nContext } from "@app/i18n/i18n-react"
import { payColors } from "@app/rne-theme/afribit-pay"
import { checkBuyAmount } from "@app/utils/buy-order"
import {
  checkMpesaDestination,
  mpesaDestinationLabel,
  type MpesaDestination,
  type MpesaDestinationError,
  type MpesaDestinationKind,
} from "@app/utils/mpesa-destination"

import { PayField, PayRow, PaySheet, PayValue } from "./pay-ui"

const payoutKinds: readonly MpesaDestinationKind[] = ["phone", "till", "paybill", "pochi"]
const fieldsByKind: Record<MpesaDestinationKind, readonly MpesaDestinationError[]> = {
  phone: ["phone"],
  till: ["till"],
  paybill: ["paybill", "account"],
  pochi: ["phone"],
}
const emptyFields = { phone: "", till: "", paybill: "", account: "" }

export const PayMpesaFlow = ({ visible, onClose }: { visible: boolean; onClose: () => void }) => {
  const { locale } = useI18nContext()
  const copy = paySendCopy(locale)
  const generalCopy = payCopy(locale)
  const [step, setStep] = useState<"kind" | "destination" | "amount" | "soon">("kind")
  const [kind, setKind] = useState<MpesaDestinationKind>("phone")
  const [draft, setDraft] = useState(emptyFields)
  const [invalidField, setInvalidField] = useState<MpesaDestinationError>()
  const [destination, setDestination] = useState<MpesaDestination>()
  const [amountText, setAmountText] = useState("")
  const [showAmountError, setShowAmountError] = useState(false)

  const chooseKind = (next: MpesaDestinationKind) => {
    if (next !== kind) {
      setKind(next)
      setDraft(emptyFields)
      setDestination(undefined)
    }
    setInvalidField(undefined)
    setStep("destination")
  }

  const confirmDestination = () => {
    const result = checkMpesaDestination({ kind, ...draft })
    if (!result.ok) {
      setInvalidField(result.field)
      return
    }
    setDestination(result.destination)
    setStep("amount")
  }

  const amount = /^\d+$/.test(amountText.trim()) ? Number(amountText) : NaN
  const confirmAmount = () => {
    const isValid = checkBuyAmount(amount, null) === "ok"
    setShowAmountError(!isValid)
    if (isValid) setStep("soon")
  }

  if (!visible) return null

  if (step === "kind") {
    return (
      <PaySheet title={generalCopy.sendMpesa} onClose={onClose}>
        <Text type="p2" style={styles.muted}>{copy.choose}</Text>
        {payoutKinds.map((choice) => (
          <PayRow key={choice} label={copy.kinds[choice]} testID={`pay-mpesa-kind-${choice}`}
            onPress={() => chooseKind(choice)} />
        ))}
      </PaySheet>
    )
  }

  if (step === "destination") {
    return (
      <PaySheet title={copy.kinds[kind]} onClose={onClose}>
        {fieldsByKind[kind].map((field) => (
          <PayField
            key={field}
            label={copy.fields[field]}
            value={draft[field]}
            testID={`pay-mpesa-field-${field}`}
            keyboardType={field === "account" ? "default" : field === "phone" ? "phone-pad" : "number-pad"}
            onChangeText={(value) => {
              setDraft((previous) => ({ ...previous, [field]: value }))
              if (invalidField === field) setInvalidField(undefined)
            }}
            error={invalidField === field ? copy.errors[field] : undefined}
          />
        ))}
        <PayRow label={copy.next} primary onPress={confirmDestination} />
        <PayRow label={copy.back} onPress={() => setStep("kind")} />
      </PaySheet>
    )
  }

  const destinationLabel = destination ? mpesaDestinationLabel(destination) : ""
  if (step === "amount") {
    return (
      <PaySheet title={copy.amountTitle} onClose={onClose}>
        <PayValue label={copy.destination} value={destinationLabel} />
        <PayField
          label={copy.amount}
          value={amountText}
          onChangeText={(value) => { setAmountText(value); setShowAmountError(false) }}
          keyboardType="number-pad"
          testID="pay-mpesa-amount"
          error={showAmountError ? copy.invalidAmount : undefined}
        />
        <PayRow label={copy.next} primary onPress={confirmAmount} />
        <PayRow label={copy.back} onPress={() => setStep("destination")} />
      </PaySheet>
    )
  }

  return (
    <PaySheet title={generalCopy.comingSoon} onClose={onClose}>
      <Text type="p2" style={styles.muted}>{copy.hold}</Text>
      <PayValue label={copy.destination} value={destinationLabel} />
      <PayValue label={copy.amount} value={`KES ${new Intl.NumberFormat(locale).format(amount)}`} />
      <PayRow label={copy.back} onPress={() => setStep("amount")} />
    </PaySheet>
  )
}

const styles = StyleSheet.create({ muted: { color: payColors.muted } })
