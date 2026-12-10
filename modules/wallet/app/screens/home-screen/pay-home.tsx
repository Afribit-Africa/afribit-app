import React, { useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, View, useWindowDimensions } from "react-native"
import { Text } from "@rn-vui/themed"

import { GaloyIcon, icons } from "@app/components/atomic/galoy-icon"
import { DisabledFeature } from "@app/components/disabled-feature"
import { HiddenBalancePlaceholder } from "@app/components/hidden-balance-placeholder/hidden-balance-placeholder"
import { formatDateForTransaction } from "@app/components/transaction-date/transaction-date"
import { TransactionFragment, TxDirection, TxStatus, WalletCurrency } from "@app/graphql/generated"
import { useHideAmount } from "@app/graphql/hide-amount-context"
import { BalanceMode } from "@app/hooks/use-balance-mode"
import { useBuyBitcoin } from "@app/hooks/use-buy-bitcoin"
import { useDisplayCurrency } from "@app/hooks/use-display-currency"
import { payCopy } from "@app/i18n/afribit-pay"
import { useI18nContext } from "@app/i18n/i18n-react"
import { payColors, payMeasure } from "@app/rne-theme/afribit-pay"
import { radius, spacing } from "@app/rne-theme/tokens"
import { toWalletAmount } from "@app/types/amounts"
import { testProps } from "@app/utils/testProps"
import { PayBuyFlow } from "../afribit-pay/pay-buy-flow"
import { PayMpesaFlow } from "../afribit-pay/pay-mpesa-flow"
import { PayRow, PaySheet } from "../afribit-pay/pay-ui"

export const PayHomeHeader = ({
  name,
  canSwitch,
  onAccount,
}: {
  name: string
  canSwitch: boolean
  onAccount: () => void
}) => {
  const { locale } = useI18nContext()
  const copy = payCopy(locale)
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase(locale)
  return (
    <View {...testProps("home-header")} style={styles.header}>
      <View style={styles.brand}>
        <View style={styles.mark} accessible={false} importantForAccessibility="no-hide-descendants">
          <Text type="p1" bold style={styles.ink}>AP</Text>
          <View style={styles.markAccent} />
        </View>
        <Text type="h2" style={[styles.ink, styles.brandTitle]}>{copy.brand}</Text>
      </View>
      <Pressable
        {...testProps(canSwitch ? "home-account-button" : "home-settings-button")}
        accessibilityRole="button"
        accessibilityLabel={[canSwitch ? copy.switchAccount : copy.settings, name].filter(Boolean).join(". ")}
        onPress={onAccount}
        style={styles.avatar}
      >
        {initial ? (
          <Text type="p1" bold style={styles.muted}>{initial}</Text>
        ) : (
          <GaloyIcon name="menu" size={payMeasure.actionIcon} color={payColors.muted} />
        )}
      </Pressable>
    </View>
  )
}

export const PayHomeBalance = ({
  loading,
  primary,
  unit,
  secondary,
  isSatsOnly,
  mode,
  onToggleMode,
}: {
  loading: boolean
  primary: string
  unit?: string
  secondary?: string
  isSatsOnly: boolean
  mode: BalanceMode
  onToggleMode?: () => void
}) => {
  const { LL, locale } = useI18nContext()
  const { hideAmount, toggleHideAmount } = useHideAmount()
  const copy = payCopy(locale)
  const visibilityLabel = hideAmount ? copy.showBalance : copy.hideBalance
  const accessibleAmount = hideAmount || loading
    ? visibilityLabel
    : [primary, unit, secondary, visibilityLabel].filter(Boolean).join(" ")
  return (
    <View {...testProps("balance-header")} style={styles.balance}>
      <Text type="p2" bold style={styles.muted}>{copy.totalBalance}</Text>
      <Pressable
        {...testProps("pay-toggle-balance")}
        accessibilityRole="button"
        accessibilityLabel={accessibleAmount}
        onPress={toggleHideAmount}
        style={styles.balancePressable}
      >
        {hideAmount ? (
          <HiddenBalancePlaceholder size="large" color={payColors.muted} />
        ) : loading ? (
          <ActivityIndicator color={payColors.accent} accessibilityLabel={copy.loading} />
        ) : (
          <View style={styles.amountStack}>
            <View style={styles.amount}>
              <Text {...testProps("balance-value")} bold style={styles.amountText}>{primary}</Text>
              {unit ? <Text type="p1" bold style={styles.muted}>{unit}</Text> : null}
            </View>
            {secondary ? <Text type="p2" bold style={styles.muted}>{secondary}</Text> : null}
          </View>
        )}
        <GaloyIcon
          name={hideAmount ? "eye-slash" : "eye"}
          size={payMeasure.actionIcon}
          color={payColors.muted}
        />
      </Pressable>
      {isSatsOnly && !hideAmount && !loading ? (
        <Text {...testProps("balance-rate-notice")} type="p2" style={styles.muted}>
          {LL.SelfCustodialStaleRate.satsOnly()}
        </Text>
      ) : null}
      {onToggleMode ? (
        <Pressable
          {...testProps("balance-mode-toggle")}
          accessibilityRole="button"
          onPress={onToggleMode}
          style={styles.seeAll}
        >
          <Text type="p2" style={styles.muted}>
            {mode === BalanceMode.Btc
              ? LL.StableBalance.balanceLabelBtc()
              : LL.StableBalance.balanceLabelUsd()}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const PayHomeAction = ({
  id, label, icon, onPress, featured = false,
}: {
  id: string
  label: string
  icon: keyof typeof icons
  onPress: () => void
  featured?: boolean
}) => (
  <Pressable
    {...testProps(id)}
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={onPress}
    style={styles.action}
  >
    <View style={[styles.circle, featured && styles.scanCircle]}>
      <GaloyIcon
        name={icon}
        size={featured ? payMeasure.scanIcon : payMeasure.actionIcon}
        color={featured ? payColors.onAccent : payColors.text}
      />
    </View>
    <Text type="p2" bold style={styles.actionLabel}>{label}</Text>
  </Pressable>
)

export const PayHomeActions = ({
  accountId,
  canSend,
  onSend,
  onScan,
  onReceive,
  receiveDisabled,
  onReceiveDisabled,
  onSetAddress,
}: {
  accountId?: string
  canSend: boolean
  onSend: () => void
  onScan: () => void
  onReceive: () => void
  receiveDisabled: boolean
  onReceiveDisabled?: () => void
  onSetAddress: () => void
}) => {
  const { LL, locale } = useI18nContext()
  const copy = payCopy(locale)
  const buy = useBuyBitcoin()
  const [panel, setPanel] = useState<"send" | "buy" | "mpesa">()
  const close = () => setPanel(undefined)
  const { width, fontScale } = useWindowDimensions()
  const compact = (width - 2 * spacing.xxl) / fontScale < 220
  return (
    <>
      <View style={[styles.actions, compact && styles.stackedActions]}>
        <View style={styles.actionItem}>
          <PayHomeAction
            id="send" label={LL.HomeScreen.send()} icon="send"
            onPress={() => canSend ? setPanel("send") : onSend()}
          />
        </View>
        <View style={styles.actionItem}>
          <PayHomeAction
            id="scan" label={LL.HomeScreen.scan()} icon="scan"
            onPress={onScan} featured
          />
        </View>
        <View style={styles.actionItem}>
          <DisabledFeature
            disabled={receiveDisabled}
            onDisabledPress={onReceiveDisabled}
            accessibilityLabel={LL.HomeScreen.receive()}
          >
            <PayHomeAction
              id="receive" label={LL.HomeScreen.receive()} icon="receive"
              onPress={onReceive}
            />
          </DisabledFeature>
        </View>
      </View>
      {buy.blocked !== "no_service" && (
        <PayRow
          label={copy.buyBitcoin}
          icon="plus"
          onPress={() => setPanel("buy")}
          testID="pay-buy"
        />
      )}
      {panel === "send" && (
        <PaySheet title={LL.HomeScreen.send()} onClose={close}>
          <PayRow label={copy.sendBitcoin} icon="send" onPress={() => { close(); onSend() }} />
          <PayRow label={`${copy.sendMpesa} · ${copy.comingSoon}`} onPress={() => setPanel("mpesa")} />
        </PaySheet>
      )}
      <PayBuyFlow
        visible={panel === "buy"}
        buy={buy}
        accountId={accountId}
        onClose={close}
        onSetAddress={() => { close(); onSetAddress() }}
      />
      <PayMpesaFlow visible={panel === "mpesa"} onClose={close} />
    </>
  )
}

export const PayActivity = ({
  transactions,
  loading,
  onSeeAll,
  onOpen,
}: {
  transactions: readonly TransactionFragment[]
  loading: boolean
  onSeeAll: () => void
  onOpen: (id: string) => void
}) => {
  const { LL, locale } = useI18nContext()
  const { hideAmount } = useHideAmount()
  const { formatMoneyAmount } = useDisplayCurrency()
  const copy = payCopy(locale)
  return (
    <View style={styles.activity}>
      <View style={styles.activityHeader}>
        <Text type="h2" accessibilityRole="header" style={[styles.ink, styles.activityTitle]}>
          {copy.activity}
        </Text>
        <Pressable {...testProps("recent-transactions")} onPress={onSeeAll} accessibilityRole="button" style={styles.seeAll}>
          <Text type="p2" bold style={styles.muted}>{copy.seeAll}</Text>
        </Pressable>
      </View>
      {transactions.length === 0 && (
        <Text type="p2" style={styles.muted}>{loading ? copy.loading : copy.noActivity}</Text>
      )}
      {transactions.map((tx) => {
        // A memo is written by whoever made the invoice (or a sender's comment), so it is shown
        // as plain text and never promoted to an M-Pesa destination. M-Pesa payouts will carry
        // their destination on the payout record once that path is live.
        const title = tx.memo || (
          tx.settlementVia?.__typename === "SettlementViaOnChain" ? copy.onChainPayment : copy.lightningPayment
        )
        const received = tx.direction === TxDirection.Receive
        const time = tx.status === TxStatus.Pending
          ? LL.common.pending()
          : formatDateForTransaction({ createdAt: tx.createdAt, locale, includeTime: false })
        const amount = hideAmount ? undefined : formatMoneyAmount({
          moneyAmount: toWalletAmount({ amount: Math.abs(tx.settlementAmount), currency: tx.settlementCurrency }),
          noSymbol: tx.settlementCurrency === WalletCurrency.Btc,
          noSuffix: tx.settlementCurrency === WalletCurrency.Btc,
        })
        return (
          <Pressable
            key={tx.id}
            accessibilityRole="button"
            onPress={() => onOpen(tx.id)}
            style={styles.transaction}
          >
            <View style={styles.transactionIcon}>
              <GaloyIcon name={received ? "receive" : "send"} size={spacing.xxl} color={payColors.muted} />
            </View>
            <View style={styles.transactionCopy}>
              <Text type="p1" bold style={styles.ink}>{title}</Text>
              <Text type="p2" style={styles.muted}>{time}</Text>
            </View>
            {amount === undefined ? (
              <HiddenBalancePlaceholder size="small" color={payColors.muted} />
            ) : (
              <Text type="p1" bold style={[styles.transactionAmount, received ? styles.accent : styles.ink]}>
                {received ? "+" : "−"}{amount}
              </Text>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  ink: { color: payColors.text },
  muted: { color: payColors.muted },
  accent: { color: payColors.accent },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.xl },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.xl, flexShrink: 1 },
  brandTitle: { flexShrink: 1 },
  mark: {
    backgroundColor: payColors.surface, borderRadius: radius.lg, alignItems: "center",
    justifyContent: "center", width: payMeasure.touch, height: payMeasure.touch,
  },
  markAccent: { position: "absolute", top: 0, right: 0, width: spacing.md, height: spacing.md, backgroundColor: payColors.accent },
  avatar: {
    width: payMeasure.touch, height: payMeasure.touch, borderRadius: radius.full,
    backgroundColor: payColors.surface, alignItems: "center", justifyContent: "center",
  },
  balance: { marginTop: spacing.lg, gap: spacing.sm, alignItems: "flex-start" },
  balancePressable: { minHeight: payMeasure.touch, alignSelf: "stretch", gap: spacing.sm, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" },
  amountStack: { flex: 1, gap: spacing.xs },
  amount: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: spacing.md },
  amountText: { color: payColors.text, fontSize: payMeasure.balanceSize, fontVariant: ["tabular-nums"], flexShrink: 1 },
  actions: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-around", gap: spacing.md },
  stackedActions: { flexWrap: "wrap", justifyContent: "center" },
  actionItem: { flexGrow: 1, flexShrink: 1, minWidth: payMeasure.secondaryAction },
  action: { gap: spacing.md, alignItems: "center", minHeight: payMeasure.touch },
  actionLabel: { color: payColors.text, textAlign: "center" },
  circle: {
    width: payMeasure.secondaryAction, height: payMeasure.secondaryAction, borderRadius: radius.full,
    alignItems: "center", justifyContent: "center", backgroundColor: payColors.surface,
    borderColor: payColors.border, borderWidth: StyleSheet.hairlineWidth,
  },
  scanCircle: {
    width: payMeasure.primaryAction, height: payMeasure.primaryAction,
    backgroundColor: payColors.accentSurface, borderColor: payColors.accentSurface,
    shadowColor: payColors.accentSurface, shadowOpacity: 0.45, shadowRadius: spacing.xl, elevation: spacing.md,
  },
  activity: { gap: spacing.sm },
  activityHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  activityTitle: { flexShrink: 1 },
  seeAll: { minHeight: payMeasure.touch, justifyContent: "center", paddingHorizontal: spacing.sm },
  transaction: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.lg,
    paddingVertical: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: payColors.divider,
  },
  transactionIcon: {
    width: payMeasure.touch, height: payMeasure.touch, borderRadius: radius.lg,
    backgroundColor: payColors.surface, alignItems: "center", justifyContent: "center",
  },
  transactionCopy: { flex: 1, minWidth: payMeasure.secondaryAction, gap: spacing.xs },
  transactionAmount: { flexShrink: 1, fontVariant: ["tabular-nums"], textAlign: "right" },
})
