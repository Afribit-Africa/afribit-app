import type {
  BuyLimits,
  BuyOrder,
  BuyOrderStatus,
  BuyQuote,
  RampErrorCode,
} from "@app/navigation/ramp-client"

/**
 * The Buy screen's whole state. Screens render from `phase` alone:
 * - idle: nothing typed yet.
 * - quoting / quoted: showing what an amount buys.
 * - starting: asking the provider to send the M-Pesa prompt.
 * - awaiting_payment, sending, completed, failed, review: the order's own status.
 * - error: the last call failed before an order existed; `error` says why.
 */
export type BuyPhase = "idle" | "quoting" | "quoted" | "starting" | BuyOrderStatus | "error"

export interface BuyState {
  readonly phase: BuyPhase
  readonly amountKes: number | null
  /** Best first. The first one is what the person is shown. */
  readonly quotes: readonly BuyQuote[]
  readonly limits: BuyLimits | null
  readonly order: BuyOrder | null
  readonly error: RampErrorCode | null
  /** Reused if the person retries the same Buy, so a retry never sends a second prompt. */
  readonly clientOrderId: string | null
}

export const initialBuyState: BuyState = {
  phase: "idle",
  amountKes: null,
  quotes: [],
  limits: null,
  order: null,
  error: null,
  clientOrderId: null,
}

export type BuyAction =
  | { type: "quote"; amountKes: number }
  | {
      type: "quoted"
      amountKes: number
      quotes: readonly BuyQuote[]
      limits: BuyLimits | null
    }
  | { type: "start"; clientOrderId: string }
  | { type: "order"; order: BuyOrder }
  | { type: "failed"; error: RampErrorCode; limits?: BuyLimits | null; amountKes?: number }
  | { type: "reset" }

const ORDER_RANK: Record<BuyOrderStatus, number> = {
  awaiting_payment: 0,
  sending: 1,
  review: 2,
  completed: 3,
  failed: 3,
}

export const isFinalPhase = (phase: BuyPhase): boolean =>
  phase === "completed" || phase === "failed"

/** True while an order exists and is not final: the screen should keep polling. */
export const isWaitingPhase = (phase: BuyPhase): boolean =>
  phase === "awaiting_payment" || phase === "sending" || phase === "review"

export function buyReducer(state: BuyState, action: BuyAction): BuyState {
  switch (action.type) {
    case "quote":
      if (state.order) return state
      return { ...state, phase: "quoting", amountKes: action.amountKes, error: null }
    case "quoted":
      // A slow answer for an amount the person has since changed is dropped.
      if (state.order || action.amountKes !== state.amountKes) return state
      return {
        ...state,
        phase: action.quotes.length > 0 ? "quoted" : "error",
        quotes: action.quotes,
        limits: action.limits ?? state.limits,
        error: action.quotes.length > 0 ? null : "unavailable",
      }
    case "start":
      if (state.order || state.amountKes === null) return state
      return { ...state, phase: "starting", error: null, clientOrderId: action.clientOrderId }
    case "order": {
      // Polls can cross; never show an older status after a newer one.
      const current = state.order
      if (current && current.id === action.order.id) {
        if (isFinalPhase(current.status)) return state
        if (ORDER_RANK[action.order.status] < ORDER_RANK[current.status]) return state
      }
      return { ...state, phase: action.order.status, order: action.order, error: null }
    }
    case "failed":
      if (state.order) return state
      if (action.amountKes !== undefined && action.amountKes !== state.amountKes) return state
      return {
        ...state,
        phase: "error",
        error: action.error,
        limits: action.limits ?? state.limits,
        // A rejected start sent no prompt; the next tap is a new order.
        clientOrderId: action.error === "offline" ? state.clientOrderId : null,
      }
    case "reset":
      return initialBuyState
  }
}

/**
 * How long to wait before asking again. Quick while the person is looking at their phone,
 * slower once it is clearly taking a while; never stops on its own while the order is open.
 */
export function pollDelayMs(phase: BuyPhase, elapsedMs: number): number | null {
  if (!isWaitingPhase(phase)) return null
  if (phase === "review") return 30_000
  if (elapsedMs < 2 * 60_000) return 3_000
  if (elapsedMs < 10 * 60_000) return 10_000
  return 30_000
}

/** Whole shillings in the provider range, or the reason it is not. */
export function checkBuyAmount(
  amountKes: number,
  limits: BuyLimits | null,
): "ok" | "too_small" | "too_large" | "not_whole" {
  if (!Number.isSafeInteger(amountKes) || amountKes <= 0) return "not_whole"
  if (limits && amountKes < limits.minKes) return "too_small"
  if (limits && amountKes > limits.maxKes) return "too_large"
  return "ok"
}

/** Kenyan mobile numbers as the person types them, in the one form the ramp accepts. */
export function normalizeKenyanPhone(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "")
  const match = /^(?:\+?254|0)?([17]\d{8})$/.exec(digits)
  return match ? `254${match[1]}` : null
}
