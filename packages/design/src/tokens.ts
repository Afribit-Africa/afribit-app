/**
 * Rift Light is the Afribit OS system palette.
 * Keep interface colours in tokens so the shell and its built-in apps agree.
 */
export const riftLight = {
  paper: '#FCF2E5',
  sky: '#FEDBC2',
  plum: '#320E32',
  plumMuted: '#6C465B',
  divider: '#DAC7C0',
  terracotta: '#AA3F21',
  apricot: '#FFAD66',
  connected: '#73D775',
} as const;

export const palette = {
  surface: riftLight.paper,
  surfaceRaised: '#FFF9F0',
  surfaceQuiet: '#F5E5D6',
  surfaceInteractive: riftLight.sky,
  surfacePressed: '#F6C6A7',
  text: riftLight.plum,
  textMuted: riftLight.plumMuted,
  divider: riftLight.divider,
  inputBoundary: '#876777',
  accent: riftLight.terracotta,
  accentFill: riftLight.apricot,
  accentTint: riftLight.sky,
  onAccent: riftLight.paper,
  onDark: '#FFFFFF',
  success: '#22613A',
  successTint: '#EAF2DE',
  warning: '#774605',
  warningTint: '#FBE9C8',
  danger: '#A22024',
  dangerTint: '#FBE4DE',
} as const;

// Compatibility names used by existing screen and feature components.
export const color = {
  ...palette,
  ink: palette.text,
  white: palette.surfaceRaised,
  paper: palette.surface,
  paperShade: palette.surfaceQuiet,
  gold: palette.accentFill,
  forest: palette.success,
  forestTint: palette.successTint,
  muted: palette.textMuted,
  error: palette.danger,
  errorTint: palette.dangerTint,
} as const;

export const qrColor = { paper: '#FFFFFF', ink: '#111312' } as const;

export const riftLightLayout = {
  wallpaperHeight: 308,
  dockLargeTextScale: 1.25,
  fourColumnMeasure: 328,
  threeColumnMeasure: 246,
  pressedOpacity: 0.74,
} as const;

/** Brand marks take their foreground from the same palette on every surface. */
export const appIconColor = {
  wallet: { tile: '#FFAD66', mark: '#360D30' },
  chat: { tile: '#4A1D9D', mark: '#FFF3DF' },
  mesh: { tile: '#203C32', mark: '#DFF58B' },
  fund: { tile: '#004D54', mark: '#C8FAD4' },
  tasks: { tile: '#C41552', mark: '#FFE4ED' },
  ai: { tile: '#142ACA', mark: '#E0D4FF' },
  diagnostics: { tile: '#22134C', mark: '#C8A6FB' },
  profile: { tile: '#FFD575', mark: '#360D30' },
  muted: { tile: '#E5DAD5', mark: '#705F65' },
  fallback: { tile: riftLight.plum, mark: riftLight.paper },
} as const;

export type AppIconId = Exclude<keyof typeof appIconColor, 'muted' | 'fallback'>;

export const appIconSize = { compact: 28, regular: 40, tile: 48, hero: 64, cornerRatio: 0.24, fallbackRatio: 0.55 } as const;

/** Static font instances cut from the approved variable fonts (Android cannot select variable weights). */
export const font = {
  regular: 'Manrope-Regular',
  medium: 'Manrope-Medium',
  semibold: 'Manrope-SemiBold',
  reading: 'NotoSans-Regular',
} as const;

export const type = {
  display: { fontFamily: font.medium, fontSize: 56, lineHeight: 62 },
  welcome: { fontFamily: font.medium, fontSize: 32, lineHeight: 40 },
  screen: { fontFamily: font.semibold, fontSize: 24, lineHeight: 32 },
  balance: { fontFamily: font.regular, fontSize: 40, lineHeight: 48, fontVariant: ['tabular-nums'] as 'tabular-nums'[] },
  section: { fontFamily: font.semibold, fontSize: 18, lineHeight: 26 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  button: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
  supporting: { fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: font.medium, fontSize: 12, lineHeight: 16 },
} as const;

export type TypeVariant = keyof typeof type;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, x3: 48, x4: 64 } as const;
export const radius = { control: 8, card: 12, pill: 999 } as const;
export const touchTarget = 48;
export const sidePadding = 24;
export const motion = { fastMs: 120, normalMs: 200 } as const;
