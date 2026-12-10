import React from "react"
import { fireEvent, render } from "@testing-library/react-native"

import { flushEffects } from "../../helpers/flush-effects"

import { AccountTypeSelectionScreen } from "@app/screens/account-type-selection"

const mockNavigate = jest.fn()
const mockMode = jest.fn()
const mockGoBack = jest.fn()

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useRoute: () => ({ params: { mode: mockMode() } }),
}))

jest.mock("@react-navigation/native-stack", () => ({
  NativeStackNavigationProp: jest.fn(),
}))

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }))
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: {
      common: { back: () => "Back" },
      AccountTypeSelectionScreen: { continueButton: () => "Continue" },
      WalletSetup: {
        choose: () => "Choose how to keep your wallet",
        keepIt: () => "You keep it yourself",
        onlyYou: () => "Only you can open this wallet.",
        blinkKeeps: () => "Blink keeps it for you",
        blinkSignIn: () => "Sign in with your Blink account.",
        recommended: () => "Recommended",
        restore: () => "Where is your wallet?",
        restoreWallet: () => "Recovery words or backup",
        restoreWalletDetail: () => "Use your 12 words or a saved backup.",
        blinkAccount: () => "Blink account",
        blinkMethods: () => "Phone, email or Telegram",
        walletUnavailable: () => "Wallets you keep yourself are temporarily unavailable.",
      },
    },
  }),
}))


const mockUseAccountTypeOptions = jest.fn()
jest.mock("@app/hooks/use-account-type-options", () => ({
  AccountOption: { Custodial: "custodial", SelfCustodial: "selfCustodial" },
  AccountFlow: { Trial: "trial", SelfCustodial: "selfCustodial" },
  ACCOUNT_OPTION_TO_FLOW: { custodial: "trial", selfCustodial: "selfCustodial" },
  useAccountTypeOptions: () => mockUseAccountTypeOptions(),
}))

const mockCheckBlockReason = jest.fn()
const mockIsChecking = jest.fn(() => false)
const mockIsFirstSignupRuleReady = jest.fn(() => true)

jest.mock("@app/hooks/use-creation-block", () => ({
  useCreationBlock: () => ({
    checkBlockReason: mockCheckBlockReason,
    isChecking: mockIsChecking(),
    isFirstSignupRuleReady: mockIsFirstSignupRuleReady(),
  }),
}))

describe("AccountTypeSelectionScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockCheckBlockReason.mockResolvedValue(null)
    mockIsChecking.mockReturnValue(false)
    mockIsFirstSignupRuleReady.mockReturnValue(true)
    mockMode.mockReturnValue("create")
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["selfCustodial", "custodial"],
      defaultSelected: null,
      selfCustodialTemporarilyDisabled: false,
    })
  })

  it("shows roomy, named choices and checks the recommended option on create", () => {
    const { getByRole, getByTestId } = render(<AccountTypeSelectionScreen />)

    expect(getByRole("header", { name: "Choose how to keep your wallet" })).toBeTruthy()
    expect(getByTestId("self-custodial-option")).toBeChecked()
    expect(getByTestId("custodial-option")).not.toBeChecked()

    fireEvent.press(getByTestId("custodial-option"))
    expect(getByTestId("custodial-option")).toBeChecked()
    expect(getByTestId("self-custodial-option")).not.toBeChecked()
  })

  it("goes back to Welcome", () => {
    const { getByRole } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByRole("button", { name: "Back" }))

    expect(mockGoBack).toHaveBeenCalledTimes(1)
  })


  it("hands self-custodial to the mode choice without locating anyone", async () => {
    mockCheckBlockReason.mockResolvedValue("region")

    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("self-custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    // Anon must read nothing, and the mode is only chosen on the next screen.
    expect(mockCheckBlockReason).not.toHaveBeenCalled()
    expect(mockNavigate).toHaveBeenCalledWith("selfCustodialChooseExperience", {
      onContinue: { route: "acceptTermsAndConditions" },
    })
  })

  it("navigates to T&C with trial flow when custodial selected in create mode", async () => {
    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockNavigate).toHaveBeenCalledWith("acceptTermsAndConditions", {
      flow: "trial",
    })
  })

  it("redirects to Unsupported region when custodial is refused in create mode", async () => {
    mockCheckBlockReason.mockResolvedValue("region")

    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockNavigate).toHaveBeenCalledWith("unsupportedRegion", { reason: "region" })
    expect(mockNavigate).not.toHaveBeenCalledWith("acceptTermsAndConditions", {
      flow: "trial",
    })
  })

  it("asks only about the option the user picked", async () => {
    mockCheckBlockReason.mockResolvedValue(null)

    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockCheckBlockReason).toHaveBeenCalledTimes(1)
    expect(mockCheckBlockReason).toHaveBeenCalledWith("custodial")
  })

  it("does not redirect to Unsupported region in restore mode", async () => {
    mockCheckBlockReason.mockResolvedValue("region")
    mockMode.mockReturnValue("restore")

    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockNavigate).not.toHaveBeenCalledWith("unsupportedRegion", expect.anything())
    expect(mockNavigate).toHaveBeenCalledWith("login", {
      type: "Login",
      title: undefined,
      onboarding: undefined,
    })
  })

  it("navigates to login when custodial selected in restore mode", async () => {
    mockMode.mockReturnValue("restore")

    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockNavigate).toHaveBeenCalledWith("login", {
      type: "Login",
      title: undefined,
      onboarding: undefined,
    })
  })

  it("navigates to restore method screen for self-custodial restore", async () => {
    mockMode.mockReturnValue("restore")

    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("self-custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockNavigate).toHaveBeenCalledWith("selfCustodialRestoreMethod")
  })

  it("does not navigate before the user selects a restore source", async () => {
    mockMode.mockReturnValue("restore")
    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("preselects the survivor when an option stops being offered", async () => {
    const { getByTestId, rerender } = render(<AccountTypeSelectionScreen />)

    // Remote config can turn self-custodial off after the screen is already up.
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })
    rerender(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockCheckBlockReason).toHaveBeenCalledWith("custodial")
  })

  it("holds the cards still while a check is running", () => {
    mockIsChecking.mockReturnValue(true)

    const { getByTestId } = render(<AccountTypeSelectionScreen />)
    fireEvent.press(getByTestId("custodial-option"))
    expect(getByTestId("self-custodial-option")).toBeChecked()
  })

  it("waits for the account count before it can refuse a first signup", () => {
    mockIsFirstSignupRuleReady.mockReturnValue(false)

    const { getByTestId } = render(<AccountTypeSelectionScreen />)
    fireEvent.press(getByTestId("custodial-option"))

    expect(getByTestId("continue-button")).toBeDisabled()
  })

  /**
   * The account count is read by the custodial creation alone. Restore navigates straight to
   * login or the restore method, and a self-custodial creation is answered after the mode
   * screen, so holding Continue in those modes waits on a rule that is never consulted. The
   * registry also re-hydrates when the active account changes, which could bring the wait
   * back mid-session and swallow a press.
   */
  it("does not wait for the account count in restore mode", () => {
    mockIsFirstSignupRuleReady.mockReturnValue(false)
    mockMode.mockReturnValue("restore")

    const { getByTestId } = render(<AccountTypeSelectionScreen />)
    fireEvent.press(getByTestId("custodial-option"))

    expect(getByTestId("continue-button")).toBeEnabled()
  })

  it("does not wait for the account count when restoring self-custodial", () => {
    mockIsFirstSignupRuleReady.mockReturnValue(false)
    mockMode.mockReturnValue("restore")

    const { getByTestId } = render(<AccountTypeSelectionScreen />)
    fireEvent.press(getByTestId("self-custodial-option"))

    expect(getByTestId("continue-button")).toBeEnabled()
  })

  /** A self-custodial creation is refused after the mode screen, if at all, so this screen
   *  has nothing to hold it for. */
  it("does not wait for the account count when creating self-custodial", () => {
    mockIsFirstSignupRuleReady.mockReturnValue(false)

    const { getByTestId } = render(<AccountTypeSelectionScreen />)
    fireEvent.press(getByTestId("self-custodial-option"))

    expect(getByTestId("continue-button")).toBeEnabled()
  })

  it("renders only the cards the offered options name", () => {
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["selfCustodial"],
      defaultSelected: "selfCustodial",
      selfCustodialTemporarilyDisabled: false,
    })

    const { queryByTestId } = render(<AccountTypeSelectionScreen />)

    expect(queryByTestId("custodial-option")).toBeNull()
    expect(queryByTestId("self-custodial-option")).toBeTruthy()
  })

  it("pre-selects the only available option and enables the continue button", async () => {
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["selfCustodial"],
      defaultSelected: "selfCustodial",
      selfCustodialTemporarilyDisabled: false,
    })

    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()
    expect(mockNavigate).toHaveBeenCalledWith("selfCustodialChooseExperience", {
      onContinue: { route: "acceptTermsAndConditions" },
    })
  })

  it("hides self-custodial card and shows the disabled banner when feature flag is off", () => {
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })

    const { queryByTestId, getByTestId } = render(<AccountTypeSelectionScreen />)

    expect(queryByTestId("self-custodial-option")).toBeNull()
    expect(queryByTestId("custodial-option")).toBeTruthy()
    expect(getByTestId("self-custodial-disabled-banner")).toBeTruthy()
  })

  it("does not navigate when the check answers after the screen is gone", async () => {
    let resolveCheck: (reason: string | null) => void = () => undefined
    mockCheckBlockReason.mockReturnValue(
      new Promise<string | null>((resolve) => {
        resolveCheck = resolve
      }),
    )

    const { getByTestId, unmount } = render(<AccountTypeSelectionScreen />)
    fireEvent.press(getByTestId("custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    unmount()

    resolveCheck("region")
    await flushEffects()

    // Pushing a screen onto whatever the user moved to would be a jump they never asked for.
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("holds the continue button while the check runs", async () => {
    mockIsChecking.mockReturnValue(true)

    const { getByTestId } = render(<AccountTypeSelectionScreen />)
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    expect(mockCheckBlockReason).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("leaves the creation rules out of a restore, which creates nothing", async () => {
    mockMode.mockReturnValue("restore")
    mockCheckBlockReason.mockResolvedValue("region")

    const { getByTestId } = render(<AccountTypeSelectionScreen />)
    fireEvent.press(getByTestId("custodial-option"))
    fireEvent.press(getByTestId("continue-button"))
    await flushEffects()

    // A restore opens no account, so it never reads the connection nor is refused for it.
    expect(mockCheckBlockReason).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalledWith("unsupportedRegion", expect.anything())
  })

  it("renders both options on restore even when running from a country blocked for custodial creation", () => {
    mockMode.mockReturnValue("restore")
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["selfCustodial", "custodial"],
      defaultSelected: null,
      selfCustodialTemporarilyDisabled: false,
    })

    const { getByTestId } = render(<AccountTypeSelectionScreen />)

    expect(getByTestId("custodial-option")).toBeTruthy()
    expect(getByTestId("self-custodial-option")).toBeTruthy()
  })
})
