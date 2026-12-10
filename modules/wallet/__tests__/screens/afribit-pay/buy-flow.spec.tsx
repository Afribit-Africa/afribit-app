import React from "react"
import { act, fireEvent, render, waitFor } from "@testing-library/react-native"

import { useBuyBitcoin, type UseBuyBitcoin } from "@app/hooks/use-buy-bitcoin"
import type { RampErrorCode } from "@app/navigation/ramp-client"
import { PayBuyFlow } from "@app/screens/afribit-pay/pay-buy-flow"
import { initialBuyState, type BuyState } from "@app/utils/buy-order"
import { loadString, saveString } from "@app/utils/storage"

jest.mock("@app/hooks/use-buy-bitcoin")
jest.mock("@app/utils/storage", () => ({ loadString: jest.fn(), saveString: jest.fn() }))
jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({ locale: "en", LL: { common: { sats: () => "sats" } } }),
}))
const mockSupport = jest.fn()
jest.mock("@app/hooks/use-contact-support", () => ({
  useContactSupport: () => ({ composeSupport: mockSupport }),
}))

const mockHook = jest.mocked(useBuyBitcoin)
const quote = jest.fn()
const start = jest.fn()
const reset = jest.fn()
const refresh = jest.fn()
const close = jest.fn()
const openAddress = jest.fn()
const limits = { minKes: 50, maxKes: 1000 }
const offer = {
  provider: "Sample provider",
  amountKes: 500,
  sats: 2000,
  feeKes: 10,
  kesPerBtc: 25_000_000,
  expiresAt: null,
}
const order = {
  id: "review-order",
  status: "completed" as const,
  provider: "Sample provider",
  amountKes: 500,
  feeKes: 10,
  sats: 2000,
  reason: null,
  mpesaReceipt: "REVIEW123",
  paymentExpiresAt: null,
  createdAt: "2026-12-09T00:00:00Z",
  updatedAt: "2026-12-09T00:00:00Z",
}
const mockState = (state: Partial<BuyState>, extra?: Partial<UseBuyBitcoin>) => {
  mockHook.mockReturnValue({
    blocked: null,
    lightningAddress: "review@example.com",
    quote,
    start,
    reset,
    refresh,
    state: { ...initialBuyState, limits, ...state },
    ...extra,
  })
}
const Screen = ({ visible = true }: { visible?: boolean }) => (
  <PayBuyFlow visible={visible} buy={useBuyBitcoin()} accountId="review" onClose={close} onSetAddress={openAddress} />
)

beforeEach(() => {
  jest.clearAllMocks()
  start.mockResolvedValue(true)
  jest.mocked(loadString).mockResolvedValue(null)
  mockState({})
})

it("debounces the amount and only enables Continue for the matching offer", () => {
  jest.useFakeTimers()
  try {
    const screen = render(<Screen />)
    fireEvent.changeText(screen.getByTestId("pay-buy-amount"), "42")
    expect(screen.getByText("Enter at least the minimum amount shown.")).toBeTruthy()
    fireEvent.press(screen.getByText("KES 500"))
    act(() => jest.advanceTimersByTime(399))
    expect(quote).not.toHaveBeenCalled()
    act(() => jest.advanceTimersByTime(1))
    expect(quote).toHaveBeenCalledWith(500)
    mockState({ phase: "quoting", amountKes: 500 })
    screen.rerender(<Screen />)
    expect(screen.getByText("Finding a quote…")).toBeTruthy()
    mockState({ phase: "quoted", amountKes: 500, quotes: [offer] })
    screen.rerender(<Screen />)
    expect(screen.getByText("You get about 2,000 sats")).toBeTruthy()
    expect(screen.getByText("KES 10")).toBeTruthy()
    expect(screen.queryByText("Sample provider")).toBeNull()
    fireEvent.changeText(screen.getByTestId("pay-buy-amount"), "600")
    expect(screen.queryByText("You get about 2,000 sats")).toBeNull()
  } finally {
    jest.useRealTimers()
  }
})

it("loads the saved phone, shows the true destination, and only reveals the provider on demand", async () => {
  jest.mocked(loadString).mockResolvedValue("254712345678")
  const screen = render(<Screen />)
  fireEvent.press(screen.getByText("KES 500"))
  mockState({ phase: "quoted", amountKes: 500, quotes: [offer] })
  screen.rerender(<Screen />)
  fireEvent.press(screen.getByText("Continue"))
  await waitFor(() => expect(screen.getByTestId("pay-buy-phone").props.value).toBe("254712345678"))
  expect(screen.getByText("review@example.com")).toBeTruthy()
  expect(screen.queryByText("Sample provider")).toBeNull()
  fireEvent.press(screen.getByText("Details"))
  expect(screen.getByText("Sample provider")).toBeTruthy()
  fireEvent.press(screen.getByText("Confirm purchase"))
  await waitFor(() => expect(saveString).toHaveBeenCalledWith("afribitPay.lastMpesaNumber.review", "254712345678"))
})

it("retries an offline start with the same number and marks a rejected phone", async () => {
  const screen = render(<Screen />)
  fireEvent.press(screen.getByText("KES 500"))
  mockState({ phase: "quoted", amountKes: 500, quotes: [offer] })
  screen.rerender(<Screen />)
  fireEvent.press(screen.getByText("Continue"))
  fireEvent.changeText(screen.getByTestId("pay-buy-phone"), "not a number")
  start.mockResolvedValue(false)
  await act(async () => fireEvent.press(screen.getByText("Confirm purchase")))
  mockState({ phase: "error", error: "invalid_phone", amountKes: 500, quotes: [offer] })
  screen.rerender(<Screen />)
  expect(screen.getByText("Enter a valid Kenyan mobile number.")).toBeTruthy()
  fireEvent.changeText(screen.getByTestId("pay-buy-phone"), "0712345678")
  await act(async () => fireEvent.press(screen.getByText("Confirm purchase")))
  mockState({ phase: "error", error: "offline", amountKes: 500, quotes: [offer], clientOrderId: "same" })
  screen.rerender(<Screen />)
  await act(async () => fireEvent.press(screen.getByText("Try again")))
  expect(start).toHaveBeenLastCalledWith("0712345678")
})

it("links a missing Lightning address to setup and refreshes when reopened", () => {
  mockState({}, { blocked: "no_address" })
  const screen = render(<Screen />)
  fireEvent.press(screen.getByText("Set up Lightning address"))
  expect(openAddress).toHaveBeenCalled()
  screen.rerender(<Screen visible={false} />)
  screen.rerender(<Screen />)
  expect(refresh).toHaveBeenCalledTimes(2)
})

it.each([
  ["starting", "Requesting the M-Pesa prompt…"],
  ["awaiting_payment", "Check your phone and enter your M-Pesa PIN"],
  ["sending", "Sending your bitcoin"],
  ["completed", "Bitcoin received"],
  ["failed", "No money was taken"],
  ["review", "M-Pesa was paid. Your bitcoin is delayed."],
] as const)("renders the %s phase", (phase, message) => {
  mockState({ phase, order: phase === "starting" ? null : { ...order, status: phase } })
  const screen = render(<Screen />)
  expect(screen.getByText(message, { exact: phase !== "review" })).toBeTruthy()
  expect(screen.queryByText("Sample provider")).toBeNull()
  if (phase === "sending") expect(screen.getByText("M-Pesa received")).toBeTruthy()
  if (phase === "completed") {
    expect(screen.getByText("REVIEW123")).toBeTruthy()
    fireEvent.press(screen.getByText("Done"))
    expect(close).toHaveBeenCalled()
  } else {
    expect(screen.queryByText("Done")).toBeNull()
  }
  if (phase === "failed") {
    fireEvent.press(screen.getByText("Try again"))
    expect(reset).toHaveBeenCalled()
  }
  if (phase === "review") {
    expect(screen.getByText("review-order")).toBeTruthy()
    fireEvent.press(screen.getByText("Contact support"))
    expect(mockSupport).toHaveBeenCalledWith(expect.objectContaining({ body: "Order ID review-order" }))
  }
})

it.each<[RampErrorCode, string]>([
  ["offline", "You’re offline. Reconnect and try again."],
  ["unavailable", "Buying bitcoin is temporarily unavailable."],
  ["amount_out_of_range", "Enter an amount within the allowed range."],
  ["invalid_phone", "Enter a valid Kenyan mobile number."],
  ["invalid_lightning_address", "Your Lightning address could not be verified."],
  ["rate_limited", "Too many requests."],
  ["not_signed_in", "Finish setting up your Afribit account"],
  ["unknown", "Something went wrong."],
])("explains the %s error", (error, message) => {
  const screen = render(<Screen />)
  fireEvent.press(screen.getByText("KES 500"))
  mockState({ phase: "error", amountKes: 500, error })
  screen.rerender(<Screen />)
  expect(screen.getByText(message, { exact: false })).toBeTruthy()
  expect(screen.getByText("Try again")).toBeTruthy()
})

it("only offers quick amounts inside the live provider limits", () => {
  mockState({ limits: { minKes: 155, maxKes: 700 } })
  const screen = render(<Screen />)
  expect(screen.getByText("KES 200")).toBeTruthy()
  expect(screen.getByText("KES 500")).toBeTruthy()
  expect(screen.queryByText("KES 100")).toBeNull()
  expect(screen.queryByText("KES 1,000")).toBeNull()
})
