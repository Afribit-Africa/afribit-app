/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appIconColor } from '@afribit/design/src/tokens';
import { describe, expect, it } from 'vitest';
import { FEATURE_LOOK } from '../src/release-policy';

const iconDir = new URL('../../../packages/design/assets/apps/', import.meta.url);
const iconIds = Object.keys(appIconColor).filter((id) => id !== 'fallback' && id !== 'muted').sort();

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

describe('Afribit launcher app icons', () => {
  it('has one matching asset for each branded app and system shortcut', () => {
    const files = readdirSync(fileURLToPath(iconDir)).sort();
    expect(files).toEqual(iconIds.map((id) => `${id}.svg`));
    const featureIcons = Object.values(FEATURE_LOOK).map((look) => look?.icon);
    expect(featureIcons.sort()).toEqual(iconIds.filter((id) => id !== 'mesh' && id !== 'profile'));
  });

  it('uses a shared drawing grid and takes mark colours from the theme', () => {
    for (const id of iconIds) {
      const svg = readFileSync(new URL(`${id}.svg`, iconDir), 'utf8');
      expect(svg, id).toContain('viewBox="0 0 48 48"');
      expect(svg, id).toContain('currentColor');
      expect(svg, id).not.toMatch(/#[a-f\d]{3,8}\b/i);
    }
  });

  it('keeps the glyph readable against its tile, including muted and fallback', () => {
    for (const [id, { tile, mark }] of Object.entries(appIconColor)) {
      const tones = [luminance(tile), luminance(mark)].sort((a, b) => a - b);
      expect((tones[1]! + 0.05) / (tones[0]! + 0.05), id).toBeGreaterThanOrEqual(3);
    }
  });
});
