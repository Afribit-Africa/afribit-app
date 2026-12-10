import en from "@app/i18n/en"
import type { Translation } from "@app/i18n/i18n-types"
import sw from "@app/i18n/raw-i18n/translations/sw.json"

describe("Wallet setup copy", () => {
  it("offers every setup prompt directly in English and Kiswahili", () => {
    const english = (en as Translation).WalletSetup
    expect(Object.keys(sw.WalletSetup).sort()).toEqual(Object.keys(english).sort())
    for (const copy of [english, sw.WalletSetup]) {
      for (const text of Object.values(copy)) {
        expect(text.trim()).not.toBe("")
        expect(text).not.toMatch(/custodial|mnemonic|seed|Galoy|Spark|E2EE/i)
      }
    }
  })
})
