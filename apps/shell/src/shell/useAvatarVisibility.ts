import { useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useScreenFocus } from './useScreenFocus';
import { useShell } from './ShellProvider';

/** Tracks a single avatar near the top of a scroll view. Grid thumbnails use stills. */
export function useAvatarVisibility(initialBottom = Infinity) {
  const focused = useScreenFocus();
  const { connectivity } = useShell();
  const online = connectivity.state === 'INTERNET' || connectivity.state === 'DEGRADED';
  const [onScreen, setOnScreen] = useState(true);
  const bottom = useRef(initialBottom);
  const scrollY = useRef(0);

  return {
    visible: focused && onScreen && online,
    onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      bottom.current = layout.y + layout.height;
      setOnScreen(scrollY.current < bottom.current);
    },
    onScroll: ({ nativeEvent: { contentOffset } }: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.current = contentOffset.y;
      setOnScreen(scrollY.current < bottom.current);
    },
  };
}
