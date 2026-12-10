import { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Image, Platform, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { avatarCharacter } from './avatarCharacters';
import { acquireAvatarLoop } from './avatarMotion';
import { Text } from './components';
import { appIconSize, color, radius } from './tokens';

export function Avatar({ id, name, size = appIconSize.regular, motion = false, visible = false }: {
  id?: string | null; name: string; size?: number; motion?: boolean; visible?: boolean;
}) {
  const character = avatarCharacter(id);
  const [image, setImage] = useState<ImageSourcePropType>();
  const [failedLoop, setFailedLoop] = useState<ImageSourcePropType>();
  const [animate, setAnimate] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const canPlay = !!character && Platform.OS === 'android' && motion && visible;

  useEffect(() => {
    if (!canPlay) return;
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (mounted) setReducedMotion(reduced);
    }).catch(() => undefined);
    const motionListener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    setForeground(AppState.currentState === 'active');
    const appListener = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => {
      mounted = false;
      motionListener.remove();
      appListener.remove();
    };
  }, [canPlay]);

  useEffect(() => {
    if (!canPlay || !foreground || reducedMotion || character.loop === failedLoop) {
      setAnimate(false);
      return;
    }
    const release = acquireAvatarLoop();
    setAnimate(Boolean(release));
    return release;
  }, [canPlay, foreground, reducedMotion, character, failedLoop]);

  const source = canPlay && foreground && !reducedMotion && animate && character.loop !== failedLoop
    ? character.loop
    : character?.still;
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0] ?? '').join('').toUpperCase();

  return (
    <View style={[styles.avatar, { width: size, height: size, backgroundColor: character?.background ?? color.accentFill }]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text variant={size <= appIconSize.regular ? 'label' : 'section'}>{initials}</Text>
      {source ? <Image key={String(source)} accessible={false} source={source} style={[styles.image, image !== source && styles.loading]}
        onLoad={() => setImage(source)} onError={() => {
          setImage(undefined);
          if (source === character?.loop) setFailedLoop(source);
        }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  loading: { opacity: 0 },
});
