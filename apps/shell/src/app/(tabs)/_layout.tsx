import { Icon, MeshMark, Text, color, riftLight, riftLightLayout, space, type IconName } from '@afribit/design';
import { Redirect, Tabs, router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { strings } from '../../i18n';
import { pendingRoute } from '../../shell/pendingRoute';
import { useShell } from '../../shell/ShellProvider';

export default function TabsLayout() {
  const { setup } = useShell();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  // A route kept while onboarding ran (a link, or the Wallet step's "Set up") opens on top of
  // Home once Home is up, so Back from it goes Home. Completing setup turns the onboarding
  // screen into a redirect to Home; a push made before that redirect lands is lost, so the push
  // waits for Home and then for the next turn, after the navigator has settled.
  useEffect(() => {
    if (!setup.completed) return;
    const timer = setTimeout(() => {
      const route = pendingRoute.take();
      if (route) router.push(route);
    }, 0);
    return () => clearTimeout(timer);
  }, [setup.completed]);
  // The root layout already redirects every non-onboarding screen before setup; this keeps the
  // tabs safe on their own, e.g. if they are ever reached without the root gate.
  if (!setup.completed) return <Redirect href="/onboarding" />;
  const t = strings[setup.locale];
  const largeText = fontScale >= riftLightLayout.dockLargeTextScale;
  const dockHeight = space.x4 + insets.bottom + (largeText ? space.s : 0);
  const icon = (name: IconName, focusedName: IconName) => ({ focused, color: c }: { focused: boolean; color: ColorValue }) => (
    <Icon name={focused ? focusedName : name} size={space.xl} tint={typeof c === 'string' ? c : color.ink} />
  );
  const caption = (label: string) => ({ color: tint }: { color: ColorValue | null }) => (
    <Text variant="label" style={[styles.dockLabel, { color: tint ?? riftLight.plum }]}>{label}</Text>
  );
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: riftLight.plum,
        tabBarInactiveTintColor: riftLight.plumMuted,
        tabBarStyle: { backgroundColor: riftLight.paper, borderTopColor: riftLight.divider, height: dockHeight, paddingBottom: insets.bottom },

        sceneStyle: { backgroundColor: color.paper },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t.tabHome, tabBarLabel: caption(largeText ? t.dockHomeCompact : t.tabHome), tabBarAccessibilityLabel: t.tabHome, tabBarIcon: icon('home-outline', 'home'), tabBarButtonTestID: 'tab-home' }} />
      <Tabs.Screen name="apps" options={{ title: t.tabApps, tabBarLabel: caption(largeText ? t.dockAppsCompact : t.tabApps), tabBarAccessibilityLabel: t.tabApps, tabBarIcon: icon('grid-outline', 'grid'), tabBarButtonTestID: 'tab-apps' }} />
      <Tabs.Screen name="connect" options={{ title: t.tabConnect, tabBarLabel: caption(largeText ? t.dockConnectCompact : t.tabConnect), tabBarAccessibilityLabel: t.tabConnect, tabBarIcon: ({ color: tint }) => <MeshMark tint={typeof tint === 'string' ? tint : riftLight.plum} />, tabBarButtonTestID: 'tab-connect' }} />
      <Tabs.Screen name="profile" options={{ title: t.tabProfile, tabBarLabel: caption(t.tabProfile), tabBarAccessibilityLabel: t.tabProfile, tabBarIcon: icon('person-outline', 'person'), tabBarButtonTestID: 'tab-profile' }} />
    </Tabs>
  );
}
const styles = StyleSheet.create({
  dockLabel: { textAlign: 'center', paddingHorizontal: space.xs },
});
