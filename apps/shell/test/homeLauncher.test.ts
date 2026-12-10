import { createRegistry, type AvailabilityResult } from '@afribit/kernel';
import { describe, expect, it } from 'vitest';
import { FEATURE_MANIFESTS, RELEASE_POLICY } from '../src/release-policy';
import { homeLauncherApps } from '../src/shell/homeLauncher';

const { features } = createRegistry(FEATURE_MANIFESTS, RELEASE_POLICY);
const available = (): AvailabilityResult => ({ status: 'available' });

describe('Rift Light Home', () => {
  it('keeps enabled apps in the order supplied by the registry', () => {
    const registryOrder = [...features].reverse();
    const apps = homeLauncherApps(registryOrder, available, 'en');
    expect(apps.map((app) => app.id)).toEqual(
      registryOrder.filter((feature) => feature.enabled).map((feature) => feature.manifest.id),
    );
    const disabled = registryOrder.map((feature) => feature.manifest.id === 'chat' ? { ...feature, enabled: false } : feature);
    expect(homeLauncherApps(disabled, available, 'en').map((app) => app.id)).not.toContain('chat');
  });

  it.each([['en', 'Needs internet'], ['sw', 'Inahitaji intaneti']] as const)(
    'carries the unavailable reason in %s and leaves other apps usable',
    (locale, reason) => {
      const offline = (id: string): AvailabilityResult => id === 'ai'
        ? { status: 'unavailable', reason: 'internet-required' }
        : available();
      const apps = homeLauncherApps(features, offline, locale);
      expect(apps.find((app) => app.id === 'ai')).toMatchObject({ unavailable: true, reason });
      expect(apps.find((app) => app.id === 'chat')).toMatchObject({ unavailable: false, reason: undefined });
    },
  );
});
