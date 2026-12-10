import React from "react"
import { fireEvent, render } from "@testing-library/react-native"

import { flushEffects } from "../../helpers/flush-effects"

import { GetStartedScreen } from "@app/screens/get-started-screen/get-started-screen"
import {
  CREATE_REQUEST_TTL_MS,
  requestWalletCreation,
} from "@app/navigation/create-request"

const mockNavigate = jest.fn()
const mockGoBack = jest.fn()
const mockCanGoBack = jest.fn(() => false)
const mockUseFeatureFlags = jest.fn()
const mockUseAccountTypeOptions = jest.fn()
const mockCheckBlockReason = jest.fn()
const mockIsChecking = jest.fn(() => false)
const mockIsFirstSignupRuleReady = jest.fn(() => true)
const mockLogGetStartedAction = jest.fn()
let mockInstanceId = "Main"

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    canGoBack: mockCanGoBack,
  }),
}))

jest.mock("@react-navigation/native-stack", () => ({
  NativeStackNavigationProp: jest.fn(),
}))

jest.mock("@app/config/feature-flags-context", () => ({
  useFeatureFlags: () => mockUseFeatureFlags(),
}))

jest.mock("@app/hooks", () => ({
  useAppConfig: () => ({
    appConfig: { galoyInstance: { id: mockInstanceId } },
  }),
}))

jest.mock("@app/hooks/use-account-type-options", () => ({
  AccountOption: { Custodial: "custodial", SelfCustodial: "selfCustodial" },
  AccountFlow: { Trial: "trial", SelfCustodial: "selfCustodial" },
  ACCOUNT_OPTION_TO_FLOW: { custodial: "trial", selfCustodial: "selfCustodial" },
  useAccountTypeOptions: () => mockUseAccountTypeOptions(),
}))

jest.mock("@app/hooks/use-creation-block", () => ({
  useCreationBlock: () => ({
    checkBlockReason: mockCheckBlockReason,
    isChecking: mockIsChecking(),
    isFirstSignupRuleReady: mockIsFirstSignupRuleReady(),
  }),
}))

jest.mock("@app/screens/get-started-screen/use-device-token", () => ({
  __esModule: true,
  default: () => null,
}))

/** Pulled in through the phone-auth barrel, and it warns about API keys on import. */
jest.mock("@app/utils/ip-country-lookup", () => ({
  resolveIpCountryCodeCached: jest.fn(),
}))

jest.mock("@app/utils/analytics", () => ({
  logGetStartedAction: (...args: unknown[]) => mockLogGetStartedAction(...args),
}))

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }))
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}))

jest.mock("@rn-vui/themed", () => ({
  useTheme: () => ({ theme: { colors: { textPrimary: "#111312" } } }),
  makeStyles: (styles: () => object) => styles,
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: {
      common: { back: () => "Back" },
      WalletSetup: {
        welcome: () => "Set up your wallet",
        create: () => "Create a new wallet",
        existing: () => "I already have a wallet",
      },
    },
  }),
}))


describe("GetStartedScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockCanGoBack.mockReturnValue(false)
    mockInstanceId = "Main"
    mockCheckBlockReason.mockResolvedValue(null)
    mockIsChecking.mockReturnValue(false)
    mockIsFirstSignupRuleReady.mockReturnValue(true)
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: true,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["selfCustodial", "custodial"],
      defaultSelected: null,
      selfCustodialTemporarilyDisabled: false,
    })
  })

  it("shows the two wallet actions without a Back button on first open", () => {
    const { getByRole, queryByRole } = render(<GetStartedScreen />)

    expect(getByRole("header", { name: "Set up your wallet" })).toBeTruthy()
    expect(getByRole("button", { name: "Create a new wallet" })).toBeTruthy()
    expect(getByRole("button", { name: "I already have a wallet" })).toBeTruthy()
    expect(queryByRole("button", { name: "Back" })).toBeNull()
  })

  it("goes back from Add account", () => {
    mockCanGoBack.mockReturnValue(true)
    const { getByRole } = render(<GetStartedScreen />)

    fireEvent.press(getByRole("button", { name: "Back" }))

    expect(mockGoBack).toHaveBeenCalledTimes(1)
  })

  it("shows a staging instance name and the Afribit logo", () => {
    mockInstanceId = "Staging"
    const { getByText, getByLabelText } = render(<GetStartedScreen />)

    expect(getByText("Staging")).toBeTruthy()
    expect(getByLabelText("Afribit")).toBeTruthy()
  })

  it("offers the account choice without checking the location", () => {
    const { getByTestId } = render(<GetStartedScreen />)
    expect(mockCheckBlockReason).not.toHaveBeenCalled()

    fireEvent.press(getByTestId("create-account-button"))

    expect(mockNavigate).toHaveBeenCalledWith("accountTypeSelection", { mode: "create" })
    expect(mockCheckBlockReason).not.toHaveBeenCalled()
    expect(mockLogGetStartedAction).toHaveBeenCalledWith({
      action: "create_device_account",
      createDeviceAccountEnabled: false,
    })
  })

  it("continues to restore or Blink sign-in from the existing-wallet button", () => {
    const { getByTestId } = render(<GetStartedScreen />)

    fireEvent.press(getByTestId("login-button"))

    expect(mockNavigate).toHaveBeenCalledWith("accountTypeSelection", { mode: "restore" })
    expect(mockCheckBlockReason).not.toHaveBeenCalled()
  })

  it("opens the same choice once when the shell asked for setup", async () => {
    requestWalletCreation(Date.now())
    render(<GetStartedScreen />)
    await flushEffects()

    expect(mockNavigate).toHaveBeenCalledWith("accountTypeSelection", { mode: "create" })
    expect(mockNavigate).toHaveBeenCalledTimes(1)
  })

  it("handles a shell setup request that arrives after Wallet opens", async () => {
    render(<GetStartedScreen />)
    expect(mockNavigate).not.toHaveBeenCalled()

    requestWalletCreation(Date.now())
    await flushEffects()

    expect(mockNavigate).toHaveBeenCalledWith("accountTypeSelection", { mode: "create" })
  })

  it("ignores a stale request", async () => {
    requestWalletCreation(Date.now() - CREATE_REQUEST_TTL_MS)
    render(<GetStartedScreen />)
    await flushEffects()

    expect(mockNavigate).not.toHaveBeenCalled()
  })


  it("keeps the two-button screen when self-custodial is off", () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })

    const { getByTestId, queryByTestId } = render(<GetStartedScreen />)

    expect(getByTestId("create-account-button")).toBeTruthy()
    expect(getByTestId("login-button")).toBeTruthy()
    expect(queryByTestId("create-my-wallet")).toBeNull()
  })

  it("does not navigate when the check answers after the screen is gone", async () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })
    let resolveCheck: (reason: string | null) => void = () => undefined
    mockCheckBlockReason.mockReturnValue(
      new Promise<string | null>((resolve) => {
        resolveCheck = resolve
      }),
    )

    const { getByTestId, unmount } = render(<GetStartedScreen />)
    fireEvent.press(getByTestId("create-account-button"))
    unmount()

    resolveCheck("region")
    await flushEffects()

    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("disables Create a new wallet while the check runs and ignores presses", () => {
    mockIsChecking.mockReturnValue(true)

    const { getByTestId } = render(<GetStartedScreen />)
    const button = getByTestId("create-account-button")

    expect(button.props.accessibilityState.disabled).toBe(true)

    fireEvent.press(button)
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("checks the only option there is, since pressing create is that choice", async () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })
    mockCheckBlockReason.mockResolvedValue("firstCustodialSignup")

    const { getByTestId } = render(<GetStartedScreen />)
    fireEvent.press(getByTestId("create-account-button"))
    await flushEffects()

    // Saying the region is closed would overstate a refusal that still leaves an option.
    expect(mockNavigate).toHaveBeenCalledWith("unsupportedRegion", {
      reason: "firstCustodialSignup",
    })
  })

  it("waits for the account count in the build that submits an option here", () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })
    mockIsFirstSignupRuleReady.mockReturnValue(false)

    const { getByTestId } = render(<GetStartedScreen />)

    // A registry mid-hydration reads as no accounts, which is what the rule counts.
    expect(getByTestId("create-account-button").props.accessibilityState.disabled).toBe(
      true,
    )
  })

  it("routes directly to trial T&C when non-custodial is off but custodial is allowed", async () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })

    const { getByTestId } = render(<GetStartedScreen />)
    fireEvent.press(getByTestId("create-account-button"))
    await flushEffects()

    expect(mockNavigate).toHaveBeenCalledWith("acceptTermsAndConditions", {
      flow: "trial",
    })
    /** The mode is a self-custodial concern: a custodial creation must not be diverted. */
    expect(mockNavigate).not.toHaveBeenCalledWith(
      "selfCustodialChooseExperience",
      expect.anything(),
    )
  })

  it("does not count a refused press as the start of a signup", async () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })
    mockCheckBlockReason.mockResolvedValue("region")

    const { getByTestId } = render(<GetStartedScreen />)
    fireEvent.press(getByTestId("create-account-button"))
    await flushEffects()

    // Logging every refused retry would inflate the funnel against the terms that follow.
    expect(mockLogGetStartedAction).not.toHaveBeenCalled()
  })

  it("counts the press once the option is allowed", async () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })

    const { getByTestId } = render(<GetStartedScreen />)
    fireEvent.press(getByTestId("create-account-button"))
    await flushEffects()

    expect(mockLogGetStartedAction).toHaveBeenCalledWith({
      action: "create_device_account",
      createDeviceAccountEnabled: false,
    })
  })

  it("redirects when the only available option is region-blocked (non-custodial off, custodial blocked)", async () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })
    mockCheckBlockReason.mockResolvedValue("region")

    const { getByTestId } = render(<GetStartedScreen />)
    fireEvent.press(getByTestId("create-account-button"))
    await flushEffects()

    expect(mockNavigate).toHaveBeenCalledWith("unsupportedRegion", { reason: "region" })
    expect(mockNavigate).not.toHaveBeenCalledWith("acceptTermsAndConditions", {
      flow: "trial",
    })
  })

  it("routes Login directly to phone login when non-custodial is off", () => {
    mockUseFeatureFlags.mockReturnValue({
      deviceAccountEnabled: false,
      nonCustodialEnabled: false,
    })
    mockUseAccountTypeOptions.mockReturnValue({
      options: ["custodial"],
      defaultSelected: "custodial",
      selfCustodialTemporarilyDisabled: true,
    })

    const { getByTestId } = render(<GetStartedScreen />)

    fireEvent.press(getByTestId("login-button"))

    expect(mockNavigate).toHaveBeenCalledWith("login", { type: "Login" })
  })

  describe("developer screen secret trigger", () => {
    const originalDev = __DEV__
    const setDev = (value: boolean) => {
      ;(global as unknown as { __DEV__: boolean }).__DEV__ = value
    }

    afterEach(() => {
      setDev(originalDev)
    })

    const tapLogo = (times: number) => {
      const { getByTestId } = render(<GetStartedScreen />)
      const logo = getByTestId("logo-button")
      for (let i = 0; i < times; i += 1) {
        fireEvent.press(logo)
      }
    }

    it("navigates to the developer screen after three logo taps in development builds", () => {
      setDev(true)

      tapLogo(3)

      expect(mockNavigate).toHaveBeenCalledTimes(1)
      expect(mockNavigate).toHaveBeenCalledWith("developerScreen")
    })

    it("does not navigate after three logo taps in release builds", () => {
      setDev(false)

      tapLogo(3)

      expect(mockNavigate).not.toHaveBeenCalled()
    })
  })
})
