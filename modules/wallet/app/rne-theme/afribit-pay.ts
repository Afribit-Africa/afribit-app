import { riftLight } from "@afribit/design"

import { light } from "./colors"

/** Wallet home and money flows share the launcher’s Rift Light palette. */
export const payColors = {
  background: riftLight.paper,
  surface: riftLight.sky,
  border: riftLight.divider,
  divider: riftLight.divider,
  text: riftLight.plum,
  muted: riftLight.plumMuted,
  accent: riftLight.terracotta,
  accentSurface: riftLight.apricot,
  onAccent: riftLight.plum,
  danger: light.error,
  scrim: light.scrim,
} as const

export const payMeasure = {
  touch: 48,
  secondaryAction: 68,
  primaryAction: 92,
  actionIcon: 24,
  scanIcon: 34,
  balanceSize: 50,
  sheetHeight: "85%",
} as const
