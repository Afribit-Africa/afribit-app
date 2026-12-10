import { createContext, useContext } from "react"

/**
 * Buy bitcoin with M-Pesa (services/ramp). The shell owns this client: it signs every call with
 * the Afribit identity, which the Wallet never holds. Calls return a result instead of throwing,
 * so a screen always has a state to show. Keep in step with index.d.ts.
 */

/**
 * - awaiting_payment: the M-Pesa prompt was sent; the person enters their PIN on the phone.
 * - sending: M-Pesa was paid; the provider is sending the sats.
 * - completed: the sats arrived.
 * - failed: M-Pesa was not paid, so no money was taken.
 * - review: M-Pesa was paid but the sats are delayed; the provider sends them or refunds.
 */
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
  /** A short code, e.g. "rate_limited", never provider text. */
  readonly reason: string | null
  readonly mpesaReceipt: string | null
  readonly paymentExpiresAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

/**
 * Why a call did not return a value.
 * - offline: no connection to the ramp service; safe to try again.
 * - unavailable: no provider can take an order right now.
 * - amount_out_of_range: see `limits`.
 * - invalid_phone / invalid_lightning_address: fix the input.
 * - rate_limited: too many M-Pesa prompts in a short time; wait a few minutes.
 * - not_signed_in: the Afribit identity is missing; finish setup in the shell.
 * - unknown: anything else.
 */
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
  /** Made once per Buy tap and reused on every retry, so a retry never sends a second prompt. */
  readonly clientOrderId: string
}

export interface RampClient {
  quote(amountKes: number): Promise<RampResult<{ quotes: readonly BuyQuote[]; limits: BuyLimits | null }>>
  createOrder(input: BuyOrderInput): Promise<RampResult<BuyOrder>>
  orderStatus(id: string): Promise<RampResult<BuyOrder>>
}

export const RampClientContext = createContext<RampClient | null>(null)

export const useRampClient = (): RampClient | null => useContext(RampClientContext)
