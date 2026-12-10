/**
 * The shell's request to create the wallet in one step (#150): onboarding's "Set up" and,
 * later, a Chat payment with no wallet yet. The hand-off arrives before any wallet screen is
 * mounted, so it waits here for the get-started screen, which is only shown when there is no
 * account. A request older than the TTL is dropped, so a stale one cannot start a creation
 * the user did not just ask for.
 */
export const CREATE_REQUEST_TTL_MS = 2 * 60_000

let requestedAt: number | null = null
const listeners = new Set<() => void>()

export const requestWalletCreation = (now: number): void => {
  requestedAt = now
  for (const listener of listeners) listener()
}

/** Returns true once for a fresh request, and consumes it. */
export const takeWalletCreation = (now: number): boolean => {
  const at = requestedAt
  requestedAt = null
  return at !== null && now - at < CREATE_REQUEST_TTL_MS
}

export const subscribeWalletCreation = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
