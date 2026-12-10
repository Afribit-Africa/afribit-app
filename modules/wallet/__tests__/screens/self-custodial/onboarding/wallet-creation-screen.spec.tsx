import React from "react"
import { render, fireEvent } from "@testing-library/react-native"

import { WalletCreationScreen } from "@app/screens/self-custodial/onboarding/wallet-creation-screen"
import { AccountMode } from "@app/types/account"

const mockCreate = jest.fn()
let mockStatus = "idle"
let mockRouteParams: { mode?: AccountMode } | undefined = { mode: AccountMode.Enhanced }

jest.mock("@react-navigation/native", () => ({
  useRoute: () => ({ params: mockRouteParams }),
}))

jest.mock("@app/screens/self-custodial/onboarding/hooks/use-create-wallet", () => ({
  CreationStatus: { Idle: "idle", Creating: "creating", Error: "error" },
  useCreateWallet: () => ({
    status: mockStatus,
    create: mockCreate,
  }),
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: {
      WalletSetup: {
        onlyYou: () => "Only you can open this wallet.",
        create: () => "Create a new wallet",
        beforeYouCreate: () => "Back up your wallet so you can get it back.",
        creatingDetail: () => "Keep Afribit open.",
      },
      WalletCreationScreen: {
        creating: () => "Creating your wallet...",
        errorTitle: () => "Wallet creation failed",
        errorDescription: () => "Something went wrong. Please try again.",
        retry: () => "Try again",
      },
    },
  }),
}))

describe("WalletCreationScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockStatus = "idle"
    mockRouteParams = { mode: AccountMode.Enhanced }
  })

  it("explains self-custody before creating with the chosen mode", () => {
    const { getByRole } = render(<WalletCreationScreen />)

    expect(getByRole("header")).toHaveTextContent("Only you can open this wallet.")
    expect(mockCreate).not.toHaveBeenCalled()
    fireEvent.press(getByRole("button", { name: "Create a new wallet" }))
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockCreate).toHaveBeenCalledWith(AccountMode.Enhanced)
  })

  it("creates with no mode when the route carries none", () => {
    mockRouteParams = undefined
    const { getByRole } = render(<WalletCreationScreen />)
    fireEvent.press(getByRole("button", { name: "Create a new wallet" }))

    expect(mockCreate).toHaveBeenCalledWith(undefined)
  })

  it("shows loading state when creating", () => {
    mockStatus = "creating"
    const { getByTestId, queryByRole, queryByText } = render(<WalletCreationScreen />)

    expect(getByTestId("creating-text")).toBeTruthy()
    expect(queryByRole("button", { name: "Create a new wallet" })).toBeNull()
    expect(queryByRole("button", { name: "Try again" })).toBeNull()
    expect(queryByText("Done")).toBeNull()
  })

  it("shows error state with retry button on error", () => {
    mockStatus = "error"
    const { getByTestId, getByText } = render(<WalletCreationScreen />)

    expect(getByTestId("error-title")).toBeTruthy()
    expect(getByText("Try again")).toBeTruthy()
  })

  /** Anon rather than the default, so a retry that dropped the mode and fell back to
   *  Enhanced would fail here instead of passing on the call count alone. */
  it("carries the chosen mode through a retry press", () => {
    mockRouteParams = { mode: AccountMode.Anon }
    const { getByRole, rerender } = render(<WalletCreationScreen />)

    fireEvent.press(getByRole("button", { name: "Create a new wallet" }))
    mockStatus = "error"
    rerender(<WalletCreationScreen />)
    fireEvent.press(getByRole("button", { name: "Try again" }))
    expect(mockCreate).toHaveBeenCalledTimes(2)
    expect(mockCreate).toHaveBeenNthCalledWith(2, AccountMode.Anon)
  })
})
