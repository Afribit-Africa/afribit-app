/** How long the app may sit in the background before it asks to be unlocked again. */
export const RELOCK_AFTER_MS = 60_000;

/**
 * Decides when a trip to the background should lock the app again.
 *
 * Each trip counts once. Coming back to `active` uses up the time the trip started, so later
 * `inactive` → `active` changes cannot lock the app again. Those changes are not trips at all:
 * on iPhone the Face ID sheet, the notification panel and the app switcher all cause them. Keeping
 * the old time made every Face ID prompt lock the app again, so it asked for Face ID over and over.
 */
export function createRelockTracker(relockAfterMs: number = RELOCK_AFTER_MS) {
  let backgroundedAt: number | null = null;
  return {
    /** Feed every AppState change. Returns true when the app should lock now. */
    onAppStateChange(state: string, now: number): boolean {
      if (state === 'background') {
        backgroundedAt = now;
        return false;
      }
      if (state !== 'active') return false;
      const since = backgroundedAt;
      backgroundedAt = null;
      return since !== null && now - since > relockAfterMs;
    },
  };
}
