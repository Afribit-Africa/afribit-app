import React from "react"
import { Platform } from "react-native"

import { act, fireEvent, render } from "@testing-library/react-native"

import { loadLocale } from "@app/i18n/i18n-util.sync"
import { i18nObject } from "@app/i18n/i18n-util"

import { color } from "@afribit/design"
import { BackupMethodScreen } from "@app/screens/self-custodial/onboarding/backup-method-screen"
import { ContextForScreen } from "../../helper"
import { flushEffects } from "../../../helpers/flush-effects"

const mockHandleKeychainBackup = jest.fn()
const mockHandleCloudBackup = jest.fn()
const mockHandleManualBackup = jest.fn()
let mockKeychainLoading = false
let mockIsCloudBackupAvailable = true
let mockIsCredentialBackupAvailable = true

jest.mock("@app/screens/self-custodial/onboarding/hooks", () => ({
  useBackupMethods: () => ({
    isDriveBackupAvailable: mockIsCloudBackupAvailable,
    isCredentialBackupAvailable: mockIsCredentialBackupAvailable,
    credentialLoading: mockKeychainLoading,
    handleCredentialBackup: mockHandleKeychainBackup,
    handleCloudBackup: mockHandleCloudBackup,
    handleManualBackup: mockHandleManualBackup,
  }),
}))

const mockUseMigrationBackupCheckpoint = jest.fn()

jest.mock("@app/screens/account-migration/hooks", () => ({
  ...jest.requireActual("@app/screens/account-migration/hooks"),
  useMigrationBackupCheckpoint: (step: string) => mockUseMigrationBackupCheckpoint(step),
}))

loadLocale("en")
const LL = i18nObject("en")

describe("BackupMethodScreen", () => {
  const originalPlatform = Platform.OS

  beforeEach(() => {
    jest.clearAllMocks()
    mockKeychainLoading = false
    mockIsCloudBackupAvailable = true
    mockIsCredentialBackupAvailable = true
  })

  afterEach(() => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: originalPlatform })
  })

  it("renders title and subtitle", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    expect(getByText(LL.BackupScreen.BackupMethod.title())).toBeTruthy()
    expect(
      getByText(
        LL.BackupScreen.BackupMethod.subtitle({
          provider: LL.BackupScreen.BackupMethod.appleICloud(),
        }),
      ),
    ).toBeTruthy()
  })

  it("renders all three backup method buttons on Android", async () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "android" })

    const { getByText } = render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    expect(getByText(LL.BackupScreen.BackupMethod.googleDrive())).toBeTruthy()
    expect(getByText(LL.BackupScreen.BackupMethod.passwordManager())).toBeTruthy()
    expect(getByText(LL.BackupScreen.BackupMethod.manualBackup())).toBeTruthy()
  })

  it("calls handleCloudBackup on cloud provider press", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    fireEvent.press(getByText(LL.BackupScreen.BackupMethod.appleICloud()))
    expect(mockHandleCloudBackup).toHaveBeenCalled()
  })

  it("calls handleManualBackup on manual backup press", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    fireEvent.press(getByText(LL.BackupScreen.BackupMethod.manualBackup()))
    expect(mockHandleManualBackup).toHaveBeenCalled()
  })

  it("calls handleCredentialBackup on password manager press", async () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "android" })

    const { getByText } = render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    await act(async () => {
      fireEvent.press(getByText(LL.BackupScreen.BackupMethod.passwordManager()))
    })

    expect(mockHandleKeychainBackup).toHaveBeenCalled()
  })

  it("hides the password manager button when credential backup is unavailable (Android multi-account)", async () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "android" })
    mockIsCredentialBackupAvailable = false

    const { queryByText } = render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    expect(queryByText(LL.BackupScreen.BackupMethod.passwordManager())).toBeNull()
    expect(queryByText(LL.BackupScreen.BackupMethod.manualBackup())).toBeTruthy()
  })

  it("hides the password manager button on iOS even when credential backup is available", async () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" })
    mockIsCredentialBackupAvailable = true

    const { queryByText } = render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    expect(queryByText(LL.BackupScreen.BackupMethod.passwordManager())).toBeNull()
    expect(queryByText(LL.BackupScreen.BackupMethod.manualBackup())).toBeTruthy()
  })

  it("delegates the BackupMethod checkpoint to the migration backup hook", async () => {
    render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    expect(mockUseMigrationBackupCheckpoint).toHaveBeenCalledWith("backupMethod")
  })

  it("uses ink for the primary cloud backup action", async () => {
    const { getByRole, getByTestId } = render(
      <ContextForScreen>
        <BackupMethodScreen />
      </ContextForScreen>,
    )
    await flushEffects()

    expect(getByRole("header", { name: LL.BackupScreen.BackupMethod.title() })).toBeTruthy()
    expect(getByTestId("backup-cloud-button")).toHaveStyle({ backgroundColor: color.ink })
  })
})
