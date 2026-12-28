import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LABEL_COLORS } from './labelColors';

// Guards the WCAG 2.2 AA contrast of the shared palette in both schemes.
const css = readFileSync(fileURLToPath(new URL('./theme.css', import.meta.url)), 'utf8');

function hexTokens(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
}

const [lightCss, rest] = css.split('@media (prefers-color-scheme: dark)');
const light = hexTokens(lightCss);
const dark = { ...light, ...hexTokens(rest.split('@media')[0]) };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ['bg', 'bg-panel', 'bg-input', 'bg-field', 'bg-card', 'bg-canvas', 'brand-soft'];
const TEXT = ['text', 'text-dim', 'accent', 'ok', 'warn', 'error'];

const textPairs: [string, string][] = [
  ...TEXT.flatMap((fg) => SURFACES.map((bg): [string, string] => [fg, bg])),
  ['on-accent', 'accent-fill'],
  ['on-accent', 'accent-fill-hover'],
  ['bg', 'error'], // recording microphone button
  // Approval cards put normal and secondary text on the amber tint.
  ['text', 'chip-amber-bg'],
  ['text-dim', 'chip-amber-bg'],
  ...LABEL_COLORS.map((c): [string, string] => [`chip-${c}-fg`, `chip-${c}-bg`]),
];

describe.each([
  ['light', light],
  ['dark', dark],
])('%s theme contrast', (_name, tokens) => {
  it.each(textPairs)('%s on %s is at least 4.5:1', (fg, bg) => {
    expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(SURFACES)('field borders and focus rings on %s are at least 3:1', (bg) => {
    expect(contrast(tokens['border-strong'], tokens[bg])).toBeGreaterThanOrEqual(3);
    expect(contrast(tokens.accent, tokens[bg])).toBeGreaterThanOrEqual(3);
  });
});
