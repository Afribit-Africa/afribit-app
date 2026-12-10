import React, { useEffect, useRef, useState } from "react"
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native"
import { Text } from "@rn-vui/themed"

import type { UseBuyBitcoin } from "@app/hooks/use-buy-bitcoin"
import { useContactSupport } from "@app/hooks/use-contact-support"
import { useDebouncedEffect } from "@app/hooks/use-debounce"
import { payCopy } from "@app/i18n/afribit-pay"
import { payBuyCopy } from "@app/i18n/afribit-pay-buy"
import { useI18nContext } from "@app/i18n/i18n-react"
import { payColors } from "@app/rne-theme/afribit-pay"
import { spacing } from "@app/rne-theme/tokens"
import { checkBuyAmount, normalizeKenyanPhone } from "@app/utils/buy-order"
import { loadString, saveString } from "@app/utils/storage"

import { PayField, PayRow, PaySheet, PayValue } from "./pay-ui"

const QUOTE_DEBOUNCE_MS = 400
/** Bitika, the only provider taking orders today, starts at KES 155. Picks outside the
 *  live limits are hidden so a tap never lands on an error. */
const QUICK_AMOUNTS = [200, 500, 1000] as const

export const PayBuyFlow = ({
  visible, buy, accountId, onClose, onSetAddress,
}: {
  visible: boolean
  buy: UseBuyBitcoin
  accountId?: string
  onClose: () => void
  onSetAddress: () => void
}) => {
  const { LL, locale } = useI18nContext()
  const copy = payBuyCopy(locale)
  const { composeSupport } = useContactSupport()
  const { blocked, lightningAddress, state, quote, start, refresh, reset } = buy
  const [amountText, setAmountText] = useState("")
  const [confirm, setConfirm] = useState(false)
  const [phone, setPhone] = useState("")
  const [attemptedPhone, setAttemptedPhone] = useState("")
  const [showDetails, setShowDetails] = useState(false)
  const [startError, setStartError] = useState(false)
  const phoneEdited = useRef(false)

  const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const kes = (value: number) => `KES ${formatter.format(value)}`
  const sats = (value: number) => `${formatter.format(value)} ${LL.common.sats()}`
  const amount = /^\d+$/.test(amountText.trim()) ? Number(amountText) : NaN
  const amountCheck = checkBuyAmount(amount, state.limits)
  const bestQuote = state.amountKes === amount ? state.quotes[0] : undefined
  const canContinue = Boolean(bestQuote && amountCheck === "ok" && state.phase === "quoted")
  const phoneStorageKey = accountId ? `afribitPay.lastMpesaNumber.${accountId}` : undefined

  useEffect(() => {
    if (!visible || !phoneStorageKey) return
    let active = true
    void loadString(phoneStorageKey).then((saved) => {
      if (active && saved && !phoneEdited.current) setPhone(saved)
    })
    return () => { active = false }
  }, [visible, phoneStorageKey])

  useEffect(() => {
    if (!visible) return
    void refresh()
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void refresh()
    })
    return () => subscription.remove()
  }, [visible, refresh])

  useDebouncedEffect(
    () => { void quote(amount) },
    QUOTE_DEBOUNCE_MS,
    [amount, quote],
    { enabled: visible && !blocked && !confirm && !state.order && amountCheck === "ok" },
  )

  const beginAgain = () => {
    reset()
    setConfirm(false)
    setAmountText("")
    setAttemptedPhone("")
    setShowDetails(false)
    setStartError(false)
  }

  const submit = async (number: string) => {
    setStartError(false)
    setAttemptedPhone(number)
    try {
      const accepted = await start(number)
      const normalized = normalizeKenyanPhone(number)
      if (accepted && normalized && phoneStorageKey) void saveString(phoneStorageKey, normalized)
    } catch {
      setStartError(true)
    }
  }

  if (!visible) return null

  const amountError = !amountText ? undefined : {
    ok: undefined,
    not_whole: copy.wholeAmount,
    too_small: copy.belowMinimum,
    too_large: copy.aboveMaximum,
  }[amountCheck]

  const limitRange = state.limits
    ? `${kes(state.limits.minKes)} – ${kes(state.limits.maxKes)}`
    : undefined
  const matchingError = state.phase === "error" && state.error && state.amountKes === amount
    ? copy.errors[state.error]
    : undefined
  const order = state.order
  const isStatus = state.phase === "starting" || Boolean(order)
  const title = confirm && !isStatus ? copy.confirm : payCopy(locale).buyBitcoin

  const message = (value: string, error = false) => (
    <Text type="p2" accessibilityLiveRegion="polite" style={error ? styles.error : styles.text}>{value}</Text>
  )
  const receipt = order?.mpesaReceipt
    ? <PayValue label={copy.receipt} value={order.mpesaReceipt} />
    : null

  let content: React.ReactNode
  if (state.phase === "starting") {
    content = <>{message(copy.starting)}<ActivityIndicator color={payColors.accent} /></>
  } else if (state.phase === "failed") {
    content = <>{message(copy.failed)}<PayRow label={copy.retry} primary onPress={beginAgain} /></>
  } else if (state.phase === "review") {
    content = (
      <>
        {message(copy.review)}
        {order && <PayValue label={copy.order} value={order.id} />}
        <PayRow label={copy.support} onPress={() => composeSupport({
          subject: payCopy(locale).buyBitcoin,
          body: order ? `${copy.order} ${order.id}` : "",
        })} />
      </>
    )
  } else if (
    state.phase === "awaiting_payment" || state.phase === "sending" || state.phase === "completed"
  ) {
    const completed = state.phase === "completed"
    const steps = completed || state.phase === "sending"
      ? [copy.promptSent, copy.paymentReceived, copy.sending]
      : [copy.paymentPrompt]
    content = (
      <>
        <View accessibilityLiveRegion="polite" style={styles.steps}>
          {steps.map((step, index) => (
            <Text key={step} type="p1" bold={index === steps.length - 1 && !completed} style={styles.text}>
              {step}
            </Text>
          ))}
          {completed && (
            <Text type="h2" accessibilityRole="header" style={styles.ink}>{copy.completed}</Text>
          )}
        </View>
        {completed ? (
          <>
            {order?.sats != null && <PayValue label={copy.sats} value={sats(order.sats)} />}
            {receipt}
            <PayRow label={copy.done} primary onPress={() => { beginAgain(); onClose() }} />
          </>
        ) : message(copy.keepChecking)}
      </>
    )
  } else if (blocked === "loading") {
    content = message(copy.loading)
  } else if (blocked === "no_service") {
    content = message(copy.errors.unavailable)
  } else if (blocked === "no_address") {
    content = <>{message(copy.needsAddress)}<PayRow label={copy.setAddress} primary onPress={onSetAddress} /></>
  } else if (confirm && state.phase === "error" && state.error === "offline" && attemptedPhone) {
    content = (
      <>
        {message(copy.errors.offline, true)}
        <PayValue label={copy.phone} value={attemptedPhone} />
        <PayRow label={copy.retry} primary onPress={() => void submit(attemptedPhone)} />
      </>
    )
  } else if (confirm && bestQuote && lightningAddress) {
    content = (
      <>
        <PayField
          label={copy.phone}
          value={phone}
          onChangeText={(value) => { phoneEdited.current = true; setPhone(value) }}
          keyboardType="phone-pad"
          autoComplete="tel"
          testID="pay-buy-phone"
          error={state.error === "invalid_phone" && attemptedPhone === phone ? copy.errors.invalid_phone : undefined}
        />
        <PayValue label={copy.amount} value={kes(bestQuote.amountKes)} />
        <PayValue label={copy.sats} value={sats(bestQuote.sats)} />
        <PayValue label={copy.fee} value={kes(bestQuote.feeKes)} />
        <PayValue label={copy.address} value={lightningAddress} />
        <PayRow label={copy.details} onPress={() => setShowDetails((shown) => !shown)} />
        {showDetails && <PayValue label={copy.provider} value={bestQuote.provider} />}
        {startError ? message(copy.errors.unknown, true) : null}
        {matchingError && state.error !== "invalid_phone" ? message(matchingError, true) : null}
        <PayRow label={copy.confirmBuy} primary onPress={() => void submit(phone)} />
        <PayRow label={copy.back} onPress={() => { setConfirm(false); setShowDetails(false) }} />
      </>
    )
  } else {
    content = (
      <>
        <PayField label={copy.amount} value={amountText} onChangeText={setAmountText}
          keyboardType="number-pad" testID="pay-buy-amount" error={amountError} />
        <View style={styles.choices}>
          {QUICK_AMOUNTS.filter((pick) => checkBuyAmount(pick, state.limits) === "ok").map((pick) => (
            <PayRow key={pick} label={kes(pick)} onPress={() => setAmountText(String(pick))} />
          ))}
        </View>
        {limitRange && <PayValue label={copy.range} value={limitRange} />}
        {state.phase === "quoting" && state.amountKes === amount && message(copy.estimating)}
        {canContinue && bestQuote && (
          <>
            <Text type="h2" style={styles.ink}>{copy.estimate} {sats(bestQuote.sats)}</Text>
            <PayValue label={copy.fee} value={kes(bestQuote.feeKes)} />
          </>
        )}
        {matchingError && !amountError && (
          <>
            {message(matchingError, true)}
            <PayRow label={copy.retry} onPress={() => void quote(amount)} />
          </>
        )}
        <PayRow label={copy.next} disabled={!canContinue} primary onPress={() => setConfirm(true)} />
      </>
    )
  }
  return <PaySheet title={title} onClose={onClose}>{content}</PaySheet>
}

const styles = StyleSheet.create({
  text: { color: payColors.muted },
  error: { color: payColors.danger },
  ink: { color: payColors.text },
  steps: { gap: spacing.lg },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
})
