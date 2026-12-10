import { useEffect } from "react"

import { useOwnLightningAddress } from "@app/hooks/use-own-lightning-address"

import { useContactAddressSink } from "./contact-address"

/**
 * Reports the active account's Lightning address to the shell whenever it settles or changes,
 * the same address Settings shows. Nothing is reported while the accounts are still loading, so
 * a slow start never clears an address the shell already knows.
 */
export const ContactAddressReportMount: React.FC = () => {
  const sink = useContactAddressSink()
  const { address, settled } = useOwnLightningAddress({ skip: !sink })

  useEffect(() => {
    if (!sink || !settled) return
    sink.publish(address)
  }, [sink, settled, address])

  return null
}
