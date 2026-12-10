import { describe, expect, it } from 'vitest';
import { color, palette, qrColor } from '../src/tokens';

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((position) => {
    const value = parseInt(hex.slice(position, position + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('Rift Light colour roles', () => {
  const textPairs = [
    ...(['surface', 'surfaceRaised', 'surfaceQuiet', 'surfaceInteractive', 'surfacePressed'] as const)
      .flatMap((surface) => (['text', 'textMuted'] as const).map((text) => [text, surface] as const)),
    ['accent', 'surface'],
    ['accent', 'surfaceRaised'],
    ['accent', 'accentTint'],
    ['text', 'accentFill'],
    ['onAccent', 'accent'],
    ['surfaceRaised', 'text'],
    ['surfaceRaised', 'success'],
    ['success', 'successTint'],
    ['warning', 'warningTint'],
    ['danger', 'dangerTint'],
    ['warning', 'surface'],
    ['danger', 'surface'],
  ] as const;

  it.each(textPairs)('%s on %s meets 4.5:1 for body text', (foreground, background) => {
    expect(contrast(palette[foreground], palette[background])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['surface', 'surfaceRaised', 'surfaceInteractive'] as const)('has a visible input boundary on %s', (surface) => {
    expect(contrast(palette.inputBoundary, palette[surface])).toBeGreaterThanOrEqual(3);
  });

  it('keeps existing callers on the same palette and QR contrast high', () => {
    expect(color.paper).toBe(palette.surface);
    expect(color.ink).toBe(palette.text);
    expect(color.white).toBe(palette.surfaceRaised);
    expect(contrast(qrColor.ink, qrColor.paper)).toBeGreaterThanOrEqual(7);
  });
});
