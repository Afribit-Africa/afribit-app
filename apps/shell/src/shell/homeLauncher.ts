import type { Locale } from '@afribit/feature-sdk';
import type { AvailabilityResult, RegisteredFeature } from '@afribit/kernel';
import { availabilityLabel, pick } from '../i18n';
import { FEATURE_LOOK } from '../release-policy';

/** Registry order and the shell's own availability explanation drive the launcher. */
export function homeLauncherApps(
  features: readonly RegisteredFeature[],
  availabilityOf: (id: string) => AvailabilityResult,
  locale: Locale,
) {
  return features.filter((feature) => feature.enabled).map(({ manifest }) => {
    const availability = availabilityOf(manifest.id);
    return {
      id: manifest.id,
      icon: FEATURE_LOOK[manifest.id]?.icon ?? manifest.id,
      title: pick(manifest.displayName, locale),
      reason: availabilityLabel(availability, locale)?.label,
      unavailable: availability.status === 'unavailable',
    };
  });
}
