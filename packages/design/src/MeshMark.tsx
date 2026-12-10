import Svg, { Path } from 'react-native-svg';
import { color, space } from './tokens';

/** The monochrome double-wave Mesh mark from assets/apps/mesh.svg. */
export function MeshMark({ tint = color.text, size = space.xl }: { tint?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessible={false} focusable={false}>
      <Path transform="translate(5 6)"
        d="M4 26V12a6 6 0 0 1 12 0v12a6 6 0 0 0 12 0V10M10 26V12a6 6 0 0 1 12 0v12a6 6 0 0 0 12 0V10"
        fill="none" stroke={tint} strokeWidth={2.8} strokeLinecap="round" />
    </Svg>
  );
}
