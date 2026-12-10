import type { JSX } from "react"

/**
 * Hand-written so the shell's typecheck sees only this entry point. The wallet's own
 * sources are checked by `npm run check:wallet` with the fork's compiler settings.
 * Keep these types in step with app/navigation/wallet-handoff.tsx.
 */

/** An amount a payment starts at: whole sats (`BTC`), or Kenyan shillings (`KES`). */
export interface HandoffAmount {
  readonly currency: "BTC" | "KES"
  readonly value: number
}

/**
 * Create the wallet, open Receive, or start a payment to a destination the shell checked. A send's amount and
 * note only fill in the send details screen: the user can change them, and the Wallet's
 * review shows them before paying. A receive's amount and note start the request the same
 * way. A KES amount is used only when KES is the display currency.
 */
export type WalletHandoff =
  /** Create a self-custodial wallet in one step when there is none yet; otherwise open the Wallet. */
  | { readonly kind: "create" }
  | {
      readonly kind: "receive"
      readonly amount?: HandoffAmount
      readonly note?: string
    }
  | {
      readonly kind: "send"
      readonly destination: string
      readonly amount?: HandoffAmount
      readonly note?: string
    }

export interface WalletHandoffSource {
  /** The pending hand-off, once; null when there is none or it is too old. */
  take(now: number): WalletHandoff | null
  /** Called after each new hand-off. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void
}

/**
 * Where the Wallet reports the user's own reusable receive address (a Lightning address), or
 * null when it has none to offer. Keep in step with app/navigation/contact-address.tsx.
 */
export interface ContactAddressSink {
  publish(address: string | null): void
}

/** Buy bitcoin with M-Pesa (services/ramp). Keep in step with app/navigation/ramp-client.tsx. */
export type BuyOrderStatus = "awaiting_payment" | "sending" | "completed" | "failed" | "review"

export interface BuyQuote {
  readonly provider: string
  readonly amountKes: number
  readonly feeKes: number
  readonly sats: number
  readonly kesPerBtc: number
  readonly expiresAt: string | null
}

export interface BuyLimits {
  readonly minKes: number
  readonly maxKes: number
}

export interface BuyOrder {
  readonly id: string
  readonly status: BuyOrderStatus
  readonly provider: string | null
  readonly amountKes: number
  readonly feeKes: number | null
  readonly sats: number | null
  readonly reason: string | null
  readonly mpesaReceipt: string | null
  readonly paymentExpiresAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export type RampErrorCode =
  | "offline"
  | "unavailable"
  | "amount_out_of_range"
  | "invalid_phone"
  | "invalid_lightning_address"
  | "rate_limited"
  | "not_signed_in"
  | "unknown"

export type RampResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: RampErrorCode; readonly limits?: BuyLimits | null }

export interface BuyOrderInput {
  readonly amountKes: number
  readonly phone: string
  readonly lightningAddress: string
  readonly clientOrderId: string
}

export interface RampClient {
  quote(amountKes: number): Promise<RampResult<{ quotes: readonly BuyQuote[]; limits: BuyLimits | null }>>
  createOrder(input: BuyOrderInput): Promise<RampResult<BuyOrder>>
  orderStatus(id: string): Promise<RampResult<BuyOrder>>
}

export interface WalletRootProps {
  readonly handoff?: WalletHandoffSource
  readonly contactAddress?: ContactAddressSink
  readonly ramp?: RampClient
}

export default function WalletRoot(props: WalletRootProps): JSX.Element
