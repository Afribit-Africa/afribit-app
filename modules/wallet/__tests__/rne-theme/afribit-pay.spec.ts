import { payColors } from "@app/rne-theme/afribit-pay"

const luminance = (hex: string) => {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

const contrast = (foreground: string, background: string) => {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe("Afribit Pay contrast", () => {
  it.each([
    ["text", "background"],
    ["text", "surface"],
    ["muted", "background"],
    ["muted", "surface"],
    ["accent", "background"],
    ["accent", "surface"],
    ["danger", "background"],
    ["danger", "surface"],
    ["onAccent", "accentSurface"],
  ] as const)("keeps %s readable on %s", (foreground, background) => {
    expect(contrast(payColors[foreground], payColors[background])).toBeGreaterThanOrEqual(4.5)
  })
})
