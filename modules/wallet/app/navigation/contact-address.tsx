import { createContext, useContext } from "react"

/**
 * Where the Wallet reports the user's own reusable receive address to the shell (#148), so
 * Chat and other built-in modules can let a contact pay this user without a fresh invoice.
 * `null` means there is no address to offer: none registered yet, or the account cannot
 * receive at it (incognito). The shell checks the shape again before anyone sees it.
 */
export interface ContactAddressSink {
  publish(address: string | null): void
}

export const ContactAddressContext = createContext<ContactAddressSink | null>(null)

export const useContactAddressSink = (): ContactAddressSink | null =>
  useContext(ContactAddressContext)
