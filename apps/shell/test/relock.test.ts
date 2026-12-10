import { describe, expect, it } from 'vitest';
import { RELOCK_AFTER_MS, createRelockTracker } from '../src/shell/relock';

describe('app relock after time in the background', () => {
  it('locks on return after more than the grace period in the background', () => {
    const tracker = createRelockTracker();
    expect(tracker.onAppStateChange('inactive', 0)).toBe(false);
    expect(tracker.onAppStateChange('background', 0)).toBe(false);
    expect(tracker.onAppStateChange('active', RELOCK_AFTER_MS + 1)).toBe(true);
  });

  it('does not lock on a quick return', () => {
    const tracker = createRelockTracker();
    tracker.onAppStateChange('background', 0);
    expect(tracker.onAppStateChange('active', RELOCK_AFTER_MS - 1)).toBe(false);
  });

  it('locks once per trip: the Face ID sheet coming and going does not lock again', () => {
    const tracker = createRelockTracker();
    tracker.onAppStateChange('background', 0);
    expect(tracker.onAppStateChange('active', 120_000)).toBe(true);
    // The unlock prompt makes iPhone report inactive, then active, again and again.
    for (let i = 1; i <= 5; i += 1) {
      expect(tracker.onAppStateChange('inactive', 120_000 + i * 1_000)).toBe(false);
      expect(tracker.onAppStateChange('active', 120_000 + i * 1_000 + 500)).toBe(false);
    }
  });

  it('does not lock for the notification panel or app switcher, which never reach background', () => {
    const tracker = createRelockTracker();
    tracker.onAppStateChange('inactive', 0);
    expect(tracker.onAppStateChange('active', 10 * RELOCK_AFTER_MS)).toBe(false);
  });

  it('times a later trip from its own start', () => {
    const tracker = createRelockTracker();
    tracker.onAppStateChange('background', 0);
    tracker.onAppStateChange('active', 1_000);
    tracker.onAppStateChange('background', 500_000);
    expect(tracker.onAppStateChange('active', 500_000 + 2_000)).toBe(false);
  });
});
