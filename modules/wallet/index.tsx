import { NavigationIndependentTree } from "@react-navigation/native"
import * as React from "react"

import { App } from "./app/app"
import {
  ContactAddressContext,
  type ContactAddressSink,
} from "./app/navigation/contact-address"
import { RampClientContext, type RampClient } from "./app/navigation/ramp-client"
import {
  WalletHandoffContext,
  type WalletHandoffSource,
} from "./app/navigation/wallet-handoff"

export type { WalletHandoff, WalletHandoffSource } from "./app/navigation/wallet-handoff"
export type { ContactAddressSink } from "./app/navigation/contact-address"
export type { HandoffAmount } from "./app/navigation/handoff-prefill"
export type {
  BuyLimits,
  BuyOrder,
  BuyOrderInput,
  BuyOrderStatus,
  BuyQuote,
  RampClient,
  RampErrorCode,
  RampResult,
} from "./app/navigation/ramp-client"

export interface WalletRootProps {
  /** Requests the shell hands over (open Receive, start a payment). Optional. */
  readonly handoff?: WalletHandoffSource
  /** Where the Wallet reports the user's own reusable receive address (#148). Optional. */
  readonly contactAddress?: ContactAddressSink
  /** Buy bitcoin with M-Pesa, signed by the shell. Without it the Wallet hides Buy. Optional. */
  readonly ramp?: RampClient
}

/**
 * The Wallet's root for the shell (ONE_APP_PLAN W1). It keeps its own providers and its own
 * navigation tree: the independent tree stops it from attaching to the shell's router, so the
 * wallet's screens, back stack and deep links stay its own.
 */
export default function WalletRoot({ handoff, contactAddress, ramp }: WalletRootProps): React.JSX.Element {
  return (
    <WalletHandoffContext.Provider value={handoff ?? null}>
      <ContactAddressContext.Provider value={contactAddress ?? null}>
        <RampClientContext.Provider value={ramp ?? null}>
          <NavigationIndependentTree>
            <App />
          </NavigationIndependentTree>
        </RampClientContext.Provider>
      </ContactAddressContext.Provider>
    </WalletHandoffContext.Provider>
  )
}
