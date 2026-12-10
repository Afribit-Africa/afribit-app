import { useSettingsScreenQuery } from "@app/graphql/generated"
import { useIsAuthed } from "@app/graphql/is-authed-context"
import { useAppConfig } from "@app/hooks/use-app-config"
import { useAccountRegistry } from "@app/hooks/use-account-registry"
import { useSelfCustodialLightningAddress } from "@app/screens/settings-screen/settings/use-self-custodial-lightning-address"
import { useLightningAddressGated } from "@app/self-custodial/hooks/use-lightning-address-gate"
import { AccountType } from "@app/types/wallet"
import { getLightningAddress } from "@app/utils/pay-links"

/**
 * The active account's own Lightning address, the same one Settings shows. `settled` is false
 * while the accounts are still loading, so callers can tell "none yet" from "still loading".
 */
export const useOwnLightningAddress = (
  options: { skip?: boolean } = {},
): { address: string | null; settled: boolean } => {
  const { activeAccount, loading } = useAccountRegistry()
  const selfCustodialAddress = useSelfCustodialLightningAddress()
  const gated = useLightningAddressGated()
  const isAuthed = useIsAuthed()
  const { appConfig } = useAppConfig()
  const custodial = activeAccount?.type === AccountType.Custodial
  const { data, loading: custodialLoading } = useSettingsScreenQuery({
    skip: Boolean(options.skip) || !custodial || !isAuthed,
  })

  const username = data?.me?.username
  const custodialAddress = username
    ? getLightningAddress(appConfig.galoyInstance.lnAddressHostname, username)
    : null

  return {
    address: custodial ? custodialAddress : gated ? null : selfCustodialAddress,
    settled: !loading && (!custodial || !custodialLoading),
  }
}
