import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/ui/theme.css', 'utf8');

const token = (name: string): string => {
  const value = new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)?.[1];
  if (!value) throw new Error(`theme.css has no --${name}`);
  return value;
};

/** WCAG relative luminance. */
function light(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const part = parseInt(hex.slice(start, start + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, two: string): number {
  const [high = 0, low = 0] = [light(token(one)), light(token(two))].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

describe('words stay readable', () => {
  const grounds = ['sheet', 'raised', 'card', 'mint', 'pale', 'mint-edge', 'sage'];
  it.each(grounds)('ink on %s', (ground) => expect(contrast('ink', ground)).toBeGreaterThan(4.5));
  it.each(['sheet', 'raised', 'card', 'mint', 'pale'])('soft ink on %s', (ground) =>
    expect(contrast('ink-soft', ground)).toBeGreaterThan(4.5),
  );
  it.each(['green', 'board'])('pale words on %s', (ground) =>
    expect(contrast('sheet', ground)).toBeGreaterThan(4.5),
  );
});

describe('amounts are set in a font that has the naira sign', () => {
  const coversNaira = (file: string): boolean =>
    /U\+20A0-20AB/i.test(readFileSync(`node_modules/${file}`, 'utf8'));
  it.each(['@fontsource-variable/overpass/wght.css', '@fontsource/cousine/400.css'])('%s', (file) => {
    expect(css).toContain(`@import '${file}'`);
    expect(coversNaira(file)).toBe(true);
  });
});
