import { useCallback, useEffect, useReducer, useRef, useState } from "react"

import { useRampClient, type BuyOrder, type RampResult } from "@app/navigation/ramp-client"
import {
  buyReducer,
  initialBuyState,
  isWaitingPhase,
  normalizeKenyanPhone,
  pollDelayMs,
  type BuyState,
} from "@app/utils/buy-order"
import { generateSecureRandomUUID } from "@app/utils/uuid"

import { useOwnLightningAddress } from "./use-own-lightning-address"

export interface UseBuyBitcoin {
  /**
   * Why Buy cannot be offered, or null when it can.
   * - no_service: this build has no ramp (the shell did not provide one).
   * - loading: the account is still loading.
   * - no_address: the account has no Lightning address to receive at yet.
   */
  readonly blocked: "no_service" | "loading" | "no_address" | null
  /** Where the sats will arrive. Show it on the confirm screen. */
  readonly lightningAddress: string | null
  readonly state: BuyState
  /** Asks what an amount buys. Call it debounced as the amount changes. */
  readonly quote: (amountKes: number) => Promise<void>
  /**
   * Starts the order for the quoted amount: the provider sends an M-Pesa prompt to `phone`.
   * Returns false without calling the service when the number is not a Kenyan mobile.
   * Calling it again after an `offline` error retries the same order.
   */
  readonly start: (phone: string) => Promise<boolean>
  /** Asks for the order's status now, e.g. when the screen comes back into view. */
  readonly refresh: () => Promise<void>
  /** Clears everything for a new Buy. An order already started carries on at the provider. */
  readonly reset: () => void
}

/**
 * Buy bitcoin with M-Pesa without leaving the Wallet. The ramp service picks the provider
 * that gives the most sats; the provider sends the M-Pesa prompt and pays the sats straight to
 * this account's own Lightning address. Nothing is custodied by Afribit.
 */
export const useBuyBitcoin = (): UseBuyBitcoin => {
  const client = useRampClient()
  const { address, settled } = useOwnLightningAddress({ skip: !client })
  const [state, dispatch] = useReducer(buyReducer, initialBuyState)
  const stateRef = useRef(state)
  stateRef.current = state
  const mounted = useRef(true)
  const starting = useRef(false)
  // Bumped after a failed poll so the next one is still scheduled.
  const [missedPolls, setMissedPolls] = useState(0)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const blocked = !client ? "no_service" : !settled ? "loading" : !address ? "no_address" : null

  const quote = useCallback(
    async (amountKes: number) => {
      if (!client) return
      dispatch({ type: "quote", amountKes })
      const result = await client.quote(amountKes)
      if (!mounted.current) return
      if (result.ok) {
        dispatch({ type: "quoted", amountKes, quotes: result.value.quotes, limits: result.value.limits })
      } else {
        dispatch({ type: "failed", error: result.error, limits: result.limits, amountKes })
      }
    },
    [client],
  )

  const start = useCallback(
    async (phone: string) => {
      const current = stateRef.current
      const normalized = normalizeKenyanPhone(phone)
      if (!client || !address || current.amountKes === null || current.order) return false
      if (!normalized) {
        dispatch({ type: "failed", error: "invalid_phone" })
        return false
      }
      // A double tap must not start two orders, even while the id is being made.
      if (starting.current) return true
      starting.current = true
      let result: RampResult<BuyOrder>
      try {
        const clientOrderId = current.clientOrderId ?? (await generateSecureRandomUUID())
        dispatch({ type: "start", clientOrderId })
        result = await client.createOrder({
          amountKes: current.amountKes,
          phone: normalized,
          lightningAddress: address,
          clientOrderId,
        })
      } finally {
        starting.current = false
      }
      if (!mounted.current) return true
      if (result.ok) dispatch({ type: "order", order: result.value })
      else dispatch({ type: "failed", error: result.error, limits: result.limits })
      return result.ok
    },
    [client, address],
  )

  const refresh = useCallback(async () => {
    const order = stateRef.current.order
    if (!client || !order || !isWaitingPhase(stateRef.current.phase)) return
    const result = await client.orderStatus(order.id)
    if (!mounted.current) return
    if (result.ok) dispatch({ type: "order", order: result.value })
    else setMissedPolls((count) => count + 1)
  }, [client])

  const orderId = state.order?.id
  const createdAt = state.order?.createdAt
  useEffect(() => {
    if (!orderId || !createdAt) return undefined
    const elapsed = Date.now() - Date.parse(createdAt)
    const delay = pollDelayMs(state.phase, Number.isFinite(elapsed) ? elapsed : 0)
    if (delay === null) return undefined
    const timer = setTimeout(() => {
      refresh()
    }, delay)
    return () => clearTimeout(timer)
    // A new poll is scheduled after every status change, including an unchanged one.
  }, [orderId, createdAt, state.phase, state.order, missedPolls, refresh])

  const reset = useCallback(() => dispatch({ type: "reset" }), [])

  return { blocked, lightningAddress: address, state, quote, start, refresh, reset }
}
