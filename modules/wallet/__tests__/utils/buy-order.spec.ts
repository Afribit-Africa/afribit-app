import type { BuyOrder, BuyQuote } from "@app/navigation/ramp-client"
import {
  buyReducer,
  checkBuyAmount,
  initialBuyState,
  normalizeKenyanPhone,
  pollDelayMs,
  type BuyState,
} from "@app/utils/buy-order"

const quote = (provider: string, sats: number): BuyQuote => ({
  provider,
  amountKes: 500,
  feeKes: 15,
  sats,
  kesPerBtc: 12_000_000,
  expiresAt: null,
})
const order = (status: BuyOrder["status"]): BuyOrder => ({
  id: "o1",
  status,
  provider: "vukia",
  amountKes: 500,
  feeKes: 15,
  sats: 4000,
  reason: null,
  mpesaReceipt: status === "completed" ? "SAB1CD2EF3" : null,
  paymentExpiresAt: null,
  createdAt: "2026-12-09T10:00:00.000Z",
  updatedAt: "2026-12-09T10:00:00.000Z",
})
const run = (...actions: Parameters<typeof buyReducer>[1][]): BuyState =>
  actions.reduce(buyReducer, initialBuyState)

describe("buy order state", () => {
  it("drops a slow quote for an amount the person has since changed", () => {
    const state = run(
      { type: "quote", amountKes: 500 },
      { type: "quote", amountKes: 700 },
      { type: "quoted", amountKes: 500, quotes: [quote("a", 1)], limits: null },
    )
    expect(state.phase).toBe("quoting")
    expect(state.amountKes).toBe(700)
  })

  it("shows unavailable when no provider quotes", () => {
    const state = run(
      { type: "quote", amountKes: 500 },
      { type: "quoted", amountKes: 500, quotes: [], limits: null },
    )
    expect([state.phase, state.error]).toEqual(["error", "unavailable"])
  })

  it("follows an order forward and never back", () => {
    const state = run(
      { type: "quote", amountKes: 500 },
      { type: "quoted", amountKes: 500, quotes: [quote("a", 4000)], limits: null },
      { type: "start", clientOrderId: "c1" },
      { type: "order", order: order("awaiting_payment") },
      { type: "order", order: order("sending") },
      { type: "order", order: order("awaiting_payment") },
    )
    expect(state.phase).toBe("sending")
    const done = buyReducer(
      buyReducer(state, { type: "order", order: order("completed") }),
      { type: "order", order: order("failed") },
    )
    expect([done.phase, done.order?.mpesaReceipt]).toEqual(["completed", "SAB1CD2EF3"])
  })

  it("keeps the client order id only when a retry could hit the same order", () => {
    const base = [
      { type: "quote", amountKes: 500 },
      { type: "quoted", amountKes: 500, quotes: [quote("a", 1)], limits: null },
      { type: "start", clientOrderId: "c1" },
    ] as const
    expect(run(...base, { type: "failed", error: "offline" }).clientOrderId).toBe("c1")
    expect(run(...base, { type: "failed", error: "rate_limited" }).clientOrderId).toBeNull()
  })

  it("polls fast at first, slower later, and stops at a final state", () => {
    expect(pollDelayMs("awaiting_payment", 10_000)).toBe(3_000)
    expect(pollDelayMs("sending", 5 * 60_000)).toBe(10_000)
    expect(pollDelayMs("sending", 20 * 60_000)).toBe(30_000)
    expect(pollDelayMs("review", 0)).toBe(30_000)
    expect(pollDelayMs("completed", 0)).toBeNull()
    expect(pollDelayMs("quoted", 0)).toBeNull()
  })

  it("checks amounts and phone numbers before calling the service", () => {
    expect(checkBuyAmount(500, { minKes: 10, maxKes: 5000 })).toBe("ok")
    expect(checkBuyAmount(5, { minKes: 10, maxKes: 5000 })).toBe("too_small")
    expect(checkBuyAmount(9000, { minKes: 10, maxKes: 5000 })).toBe("too_large")
    expect(checkBuyAmount(10.5, null)).toBe("not_whole")
    expect(normalizeKenyanPhone("0712 345 678")).toBe("254712345678")
    expect(normalizeKenyanPhone("+254112345678")).toBe("254112345678")
    expect(normalizeKenyanPhone("0812345678")).toBeNull()
  })
})
