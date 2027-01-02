// @vitest-environment node
// People can read the text and see the controls: the WCAG 2 contrast of the colour tokens, in both
// themes. A new text and background pair goes into TEXT or NON_TEXT below.
import { describe, expect, it } from 'vitest';
import { valueIn } from './themeTokens.mjs';

const THEMES = ['light', 'dark'];

// Tokens are named without their --gt- prefix. 'a/b/c' is a over b over c, and c is opaque.
const QUIET = ['fill-quiet/surface', 'fill-quiet/surface-raised'];
const SELECTED = QUIET.map((quiet) => `fill-selected/${quiet}`);
const TERTIARY_BACKGROUNDS = [
  'surface', 'canvas', 'surface-muted', 'surface-sunken', 'surface-raised', 'surface-raised-hover',
  ...QUIET, 'fill-quiet/canvas', 'fill-hover/surface', 'fill-hover/surface-raised',
];
const TEXT_BACKGROUNDS = [...TERTIARY_BACKGROUNDS, ...SELECTED, 'fill-inset/fill-selected/fill-quiet/surface'];

// [foregrounds, backgrounds]: every foreground is checked on every background.
const TEXT = [
  [['text-primary', 'text-secondary'], TEXT_BACKGROUNDS],
  // On a selected fill the quiet text is segment-count, not text-tertiary.
  [['text-tertiary'], TERTIARY_BACKGROUNDS],
  [['segment-count'], SELECTED],
  [['text-link'], ['surface', 'canvas', 'surface-muted', 'surface-sunken', 'surface-raised']],
  [['text-inverse'], ['surface-inverse']],
  [['on-selection'], ['selection/surface', 'selection/surface-raised', 'selection/primary', 'selection/sidebar', 'selection/dark-surface']],
  [['on-primary'], ['primary', 'primary-hover']],
  [['on-fill'], [
    'success', 'error', 'error-hover', 'info', 'sidebar', 'amber-700', 'gray-600',
    'avatar-1', 'avatar-2', 'avatar-3', 'avatar-4', 'avatar-5', 'avatar-6',
  ]],
  [['gray-800'], ['gold']],
  [['primary-text', 'primary-text-hover'], ['surface', 'surface-raised', 'canvas', 'primary-soft']],
  [['primary-hover'], ['primary-soft', 'primary-soft-hover']],
  ...['success', 'warning', 'error', 'info'].map((status) => [[`${status}-text`], [`${status}-soft`, 'surface', 'surface-raised', 'canvas']]),
  [['purple'], ['purple-soft/surface', 'purple-soft/surface-raised', 'surface']],
  [['gold-text'], ['gold-soft/surface', 'gold-soft/surface-raised', 'surface']],
  [['ucsc-blue-text'], ['surface', 'surface-raised']],
  [['sched-ta-text'], ['sched-ta-soft']],
  [['sched-review-text'], ['sched-review-soft/surface']],
  [['sched-meeting-text'], ['sched-meeting-soft']],
  [['sched-lecture-text'], ['sched-lecture-soft']],
  [['sched-oh-text'], ['sched-oh-soft']],
  [['sched-deadline-text'], ['surface', 'canvas']],
  [['dark-text', 'dark-text-muted', 'dark-text-faint', 'dark-link'], ['dark-surface']],
  [['dark-accent-text'], ['dark-accent-soft/dark-surface']],
];

const NON_TEXT = [
  [['border-control', 'border-control-hover', 'focus-ring-color'], ['surface', 'canvas', 'surface-raised']],
  [['focus-ring-color'], ['focus-ring-gap']],
  ...['success', 'warning', 'error'].map((status) => [[`${status}-icon`], ['surface', 'surface-raised', `${status}-soft`, 'fill-quiet/surface-raised']]),
  [['primary'], ['surface', 'surface-raised', 'canvas']],
  [['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-context-line', 'new-dot'], ['surface']],
  [['status-on-time', 'status-late', 'status-missing', 'status-in-progress', 'status-done'], ['surface']],
  // The icons of an open group, on its panel in the closed sidebar. A label there would need 4.5:1, and there is none.
  [['on-fill'], ['sidebar-group/sidebar']],
];

// The pairs that fall short today, with the ratio they must not drop below (rounded down).
const KNOWN_SHORTFALLS = {
  'light: primary-text on canvas': 4.23,
  'light: primary-text on primary-soft': 4.33,
  'light: on-fill on info': 4.29,
  'dark: on-fill on info': 4.29,
  'light: chart-context-line on surface': 1.87,
};

// '#RRGGBB' or 'rgba(r, g, b, a)' as [r, g, b, a], the channels 0 to 255.
function parse(value) {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (hex) return [...hex.slice(1).map((channel) => parseInt(channel, 16)), 1];
  const rgba = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/.exec(value);
  if (rgba) return rgba.slice(1).map(Number);
  throw new Error(`not a colour this test reads: ${value}`);
}

function over([r, g, b, alpha], bottom) {
  return [r, g, b].map((channel, i) => channel * alpha + bottom[i] * (1 - alpha));
}

// The WCAG 2 relative luminance of an opaque sRGB colour.
function luminance(rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// `layers` is the background, top first; its last colour is opaque.
function contrast(foreground, layers) {
  const [base, ...above] = layers.map(parse).reverse();
  if (base[3] !== 1) throw new Error(`the bottom layer is translucent: ${layers.at(-1)}`);
  const background = above.reduce((below, layer) => over(layer, below), base.slice(0, 3));
  const [lighter, darker] = [luminance(over(parse(foreground), background)), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const cases = (rows) => rows.flatMap(([foregrounds, backgrounds]) =>
  foregrounds.flatMap((foreground) => backgrounds.flatMap((background) =>
    THEMES.map((theme) => ({ name: `${theme}: ${foreground} on ${background}`, theme, foreground, background })))));

function check({ name, theme, foreground, background }, target) {
  const value = (token) => valueIn(theme, `--gt-${token}`);
  const ratio = contrast(value(foreground), background.split('/').map(value));
  const measured = `${name} is ${ratio.toFixed(3)}:1`;
  const floor = KNOWN_SHORTFALLS[name];
  if (floor === undefined) {
    expect(ratio, `${measured}, under ${target}:1`).toBeGreaterThanOrEqual(target);
    return;
  }
  expect(ratio, `${measured}, worse than its known shortfall of ${floor}:1`).toBeGreaterThanOrEqual(floor);
  expect(ratio, `${measured} and now meets ${target}:1: remove it from KNOWN_SHORTFALLS`).toBeLessThan(target);
}

describe('the contrast maths', () => {
  it('measures as WCAG 2 does', () => {
    expect(contrast('#000000', ['#FFFFFF'])).toBeCloseTo(21, 10);
    expect(contrast('#FFFFFF', ['#000000'])).toBeCloseTo(21, 10);
    const grey = contrast('#777777', ['#FFFFFF']);
    expect(grey).toBeCloseTo(4.48, 2);
    expect(grey).toBeLessThan(4.5);
  });

  it('composites from the bottom up, and translucent text over the finished background', () => {
    // Half white over black, then half black over that: a quarter white, 63.75.
    const layers = ['rgba(0, 0, 0, 0.5)', 'rgba(255, 255, 255, 0.5)', '#000000'];
    const quarter = (((63.75 / 255 + 0.055) / 1.055) ** 2.4 + 0.05) / 0.05;
    expect(contrast('#000000', layers)).toBeCloseTo(quarter, 10);
    expect(contrast('rgba(0, 0, 0, 0)', layers)).toBe(1);
    expect(() => contrast('#000000', ['rgba(255, 255, 255, 0.5)'])).toThrow('translucent');
  });
});

describe('text, at least 4.5:1', () => {
  it.each(cases(TEXT))('$name', (pair) => check(pair, 4.5));
});

describe('controls, icons and chart marks, at least 3:1', () => {
  it.each(cases(NON_TEXT))('$name', (pair) => check(pair, 3));
});

it('knows no shortfall of a pair it does not check', () => {
  const names = [...cases(TEXT), ...cases(NON_TEXT)].map((pair) => pair.name);
  expect(names).toEqual(expect.arrayContaining(Object.keys(KNOWN_SHORTFALLS)));
  expect(new Set(names).size).toBe(names.length);
});
