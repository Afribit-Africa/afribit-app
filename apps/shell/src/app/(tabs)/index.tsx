import {
  AppIcon, Avatar, Icon, StatusPill, Text, appIconSize, radius, riftLight, riftLightLayout, sidePadding, space, touchTarget,
} from '@afribit/design';
import type { Locale } from '@afribit/feature-sdk';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, Image, ImageBackground, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { connectivityLabel, pick, strings } from '../../i18n';
import { FEATURE_LOOK } from '../../release-policy';
import { homeLauncherApps } from '../../shell/homeLauncher';
import { MeshAlertCard } from '../../shell/MeshAlertCard';
import { MeshDnsCard } from '../../shell/MeshDnsCard';
import { openFeature } from '../../shell/openFeature';
import { pendingRoute } from '../../shell/pendingRoute';
import { useAvatarVisibility } from '../../shell/useAvatarVisibility';
import { useShell } from '../../shell/ShellProvider';

const minuteMs = 60_000;

function HomeClock({ locale }: { locale: Locale }) {
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      const current = new Date();
      setNow(current);
      timer = setTimeout(update, minuteMs - (current.getTime() % minuteMs));
    };
    update();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []));

  const formatLocale = locale === 'sw' ? 'sw-KE' : 'en-KE';
  return (
    <View>
      <Text variant="supporting" style={styles.date}>
        {now.toLocaleDateString(formatLocale, { weekday: 'long', day: 'numeric', month: 'long' })}
      </Text>
      <Text testID="home-clock" variant="display" style={styles.clock}>
        {now.toLocaleTimeString(formatLocale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
      </Text>
    </View>
  );
}

/** Home launches the registered apps and shows the state of the current connection. */
export default function Home() {
  const shell = useShell();
  const avatar = useAvatarVisibility(space.s + touchTarget);
  const { setup, connectivity, registry, availabilityOf } = shell;
  const { width, fontScale } = useWindowDimensions();
  const t = strings[setup.locale];
  const apps = homeLauncherApps(registry.features, availabilityOf, setup.locale);
  // A route kept while onboarding ran (a link, or "Create my wallet") opens on top of Home, so Back
  // from it returns here. It is taken only once Home is focused, on the next turn: a push made while
  // the onboarding redirect is still landing is dropped, and the kept route with it (#190).
  useFocusEffect(useCallback(() => {
    const timer = setTimeout(() => {
      const route = pendingRoute.take();
      if (route) router.push(route);
    }, 0);
    return () => clearTimeout(timer);
  }, []));
  const measure = (width - 2 * sidePadding) / fontScale;
  const tileWidth = measure >= riftLightLayout.fourColumnMeasure ? styles.fourColumns
    : measure >= riftLightLayout.threeColumnMeasure ? styles.threeColumns : styles.twoColumns;
  const last = shell.lastAppId ? registry.get(shell.lastAppId) : undefined;
  const onMesh = connectivity.meshTrust !== 'none';
  const connection = connectivityLabel(connectivity.state, setup.locale);
  const connectionTitle = onMesh ? 'Afribit Mesh' : t.connectTitle;
  const online = connectivity.state === 'INTERNET';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView style={styles.canvas} contentContainerStyle={styles.scroll} onScroll={avatar.onScroll} scrollEventThrottle={32}>
        <ImageBackground style={styles.hero} source={require('../../../assets/images/rift-light-wallpaper.png')}>
          <View style={styles.header}>
            <View style={styles.brand}>
              <Image accessible={false} source={require('../../../assets/images/afribit-symbol.png')} style={styles.logo} />
              <Text variant="section" style={styles.ink}>Afribit</Text>
            </View>
            <Pressable
              testID="home-profile"
              accessibilityRole="button"
              accessibilityLabel={t.tabProfile}
              onPress={() => router.navigate('/(tabs)/profile')}
              style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
            >
              <Avatar id={setup.avatarId} name={setup.nickname || t.tabProfile} motion={setup.avatarMotion} visible={avatar.visible} />
            </Pressable>
          </View>
          <Text accessibilityRole="header" variant="welcome" style={styles.ink}>{t.greeting(setup.nickname)}</Text>
          <HomeClock locale={setup.locale} />
        </ImageBackground>

        <View style={styles.body}>
          <Pressable
            testID="home-connectivity"
            accessibilityRole="button"
            accessibilityLabel={`${connectionTitle}. ${connection}${shell.simulatedMesh ? `. ${t.simulated}` : ''}`}
            onPress={() => router.navigate('/connect')}
            style={({ pressed }) => [styles.connection, pressed && styles.pressed]}
          >
            <AppIcon id="mesh" />
            <View style={styles.flex}>
              <Text variant="section" style={styles.inverse}>{connectionTitle}</Text>
              <Text variant="supporting" style={online ? styles.connected : styles.inverse}>{connection}</Text>
              {shell.simulatedMesh ? <StatusPill label={t.simulated} tone="warning" /> : null}
            </View>
            <Icon name="chevron-forward" tint={riftLight.paper} />
          </Pressable>

          <MeshAlertCard alert={shell.meshAlert} locale={setup.locale} />
          <MeshDnsCard fix={shell.meshDnsFix} locale={setup.locale} />

          <View style={styles.grid}>
            {apps.map((app) => (
              <Pressable
                key={app.id}
                testID={`tile-${app.id}`}
                accessibilityRole="button"
                accessibilityLabel={[app.title, app.reason].filter(Boolean).join('. ')}
                onPress={() => openFeature(shell, app.id)}
                style={({ pressed }) => [styles.appTile, tileWidth, pressed && styles.pressed]}
              >
                <AppIcon id={app.icon} size={appIconSize.tile} muted={app.unavailable} />
                <Text variant="supporting" style={styles.appTitle}>{app.title}</Text>
                {app.reason ? <Text variant="label" style={styles.appReason}>{app.reason}</Text> : null}
              </Pressable>
            ))}
          </View>

          {last && availabilityOf(last.manifest.id).status !== 'unavailable' ? (
            <Pressable
              testID="home-resume"
              accessibilityRole="button"
              accessibilityLabel={`${t.resume}. ${pick(last.manifest.displayName, setup.locale)}`}
              onPress={() => openFeature(shell, last.manifest.id)}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <AppIcon id={FEATURE_LOOK[last.manifest.id]?.icon ?? last.manifest.id} />
              <View style={styles.flex}>
                <Text variant="button" style={styles.ink}>{t.resume}</Text>
                <Text variant="supporting" style={styles.date}>{pick(last.manifest.displayName, setup.locale)}</Text>
              </View>
              <Icon name="chevron-forward" tint={riftLight.plum} />
            </Pressable>
          ) : null}

          <Pressable
            testID="home-all-apps"
            accessibilityRole="button"
            accessibilityLabel={t.allApps}
            onPress={() => router.navigate('/apps')}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Icon name="grid-outline" tint={riftLight.plum} />
            <Text variant="button" style={[styles.ink, styles.flex]}>{t.allApps}</Text>
            <Icon name="chevron-forward" tint={riftLight.plum} />
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: riftLight.sky },
  canvas: { flex: 1, backgroundColor: riftLight.paper },
  scroll: { paddingBottom: space.xl },
  hero: {
    minHeight: riftLightLayout.wallpaperHeight,
    paddingHorizontal: sidePadding,
    paddingTop: space.s,
    paddingBottom: space.x3,
    backgroundColor: riftLight.sky,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m, marginBottom: space.l },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.s, flexShrink: 1 },
  logo: { width: appIconSize.regular, height: appIconSize.regular },
  profile: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  date: { color: riftLight.plumMuted },
  clock: { color: riftLight.plum, marginStart: -space.xs, fontVariant: ['tabular-nums'] },
  ink: { color: riftLight.plum },
  body: { paddingHorizontal: sidePadding, marginTop: -space.xl, gap: space.l },
  connection: {
    minHeight: touchTarget,
    flexDirection: 'row',
    gap: space.m,
    alignItems: 'center',
    padding: space.l,
    backgroundColor: riftLight.plum,
    borderRadius: radius.card,
  },
  inverse: { color: riftLight.paper },
  connected: { color: riftLight.connected },
  flex: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.m },
  appTile: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: space.xs,
    paddingVertical: space.s,
    gap: space.xs,
  },
  twoColumns: { width: '50%' },
  threeColumns: { width: '33.3333%' },
  fourColumns: { width: '25%' },
  appTitle: { color: riftLight.plum, textAlign: 'center' },
  appReason: { color: riftLight.plumMuted, textAlign: 'center' },
  link: {
    minHeight: touchTarget,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: riftLight.divider,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space.s,
    gap: space.m,
  },
  pressed: { opacity: riftLightLayout.pressedOpacity },
});
