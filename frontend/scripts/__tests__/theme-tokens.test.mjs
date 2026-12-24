// @vitest-environment node
// The layout of the theme's token files: which block holds what, and in which order. The order is
// load-bearing: :root and [data-theme="dark"] have the same specificity on <html>, so the later
// block wins, and spacing.css loads after colors.css.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(fileURLToPath(new URL(`../../src/${path}`, import.meta.url)), 'utf8');

// The top-level blocks of a token file, each with its declarations in order.
function blocks(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations = new Map();
    for (const part of match[2].split(';')) {
      const colon = part.indexOf(':');
      if (colon === -1) continue;
      declarations.set(part.slice(0, colon).trim(), part.slice(colon + 1).trim());
    }
    out.push({ prelude: match[1].trim().replace(/\s+/g, ' '), declarations });
  }
  return out;
}

const names = (block) => [...block.declarations.keys()].filter((name) => name.startsWith('--'));
const references = (value) => [...value.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);

const colors = blocks(read('styles/tokens/colors.css'));
const spacing = blocks(read('styles/tokens/spacing.css'));
const [primitives, light, dark, derived] = colors;

// A token's value in a theme, through the primitives, as written in the files (hex upper case).
function valueIn(theme, name) {
  const scopes = theme === 'dark' ? [primitives, light, dark, derived] : [primitives, light, derived];
  const lookup = (token, seen = new Set()) => {
    if (seen.has(token)) throw new Error(`a cycle through ${token}`);
    let value;
    for (const scope of scopes) if (scope.declarations.has(token)) value = scope.declarations.get(token);
    if (value === undefined) throw new Error(`${token} is not declared`);
    return value.replace(/var\((--[\w-]+)\)/g, (_, inner) => lookup(inner, new Set([...seen, token])));
  };
  return lookup(name);
}

describe('colors.css', () => {
  it('holds the primitives, then the light aliases, then the dark aliases, then the aliases of aliases', () => {
    expect(colors.map((block) => block.prelude)).toEqual([':root', ':root, [data-theme="light"]', '[data-theme="dark"]', ':root, [data-theme]']);
  });

  it('sets color-scheme in each theme block, and only there', () => {
    expect(light.declarations.get('color-scheme')).toBe('light');
    expect(dark.declarations.get('color-scheme')).toBe('dark');
    expect(primitives.declarations.has('color-scheme')).toBe(false);
    expect(derived.declarations.has('color-scheme')).toBe(false);
    expect(read('index.css')).not.toMatch(/color-scheme\s*:/);
  });

  it('declares the same aliases in the dark block as in the light block', () => {
    expect(names(dark).sort()).toEqual(names(light).sort());
  });

  it('keeps each name in one place: a primitive, a theme alias or an alias of aliases', () => {
    const themed = new Set(names(light));
    for (const name of names(primitives)) expect(themed.has(name), name).toBe(false);
    for (const name of names(derived)) {
      expect(themed.has(name), name).toBe(false);
      expect(names(primitives), name).not.toContain(name);
    }
  });

  it('builds a theme alias from primitives and its own block only, so a nested theme scope resolves it', () => {
    const primitive = new Set(names(primitives));
    for (const block of [light, dark]) {
      const own = new Set(names(block));
      for (const [name, value] of block.declarations) {
        for (const ref of references(value)) expect(primitive.has(ref) || own.has(ref), `${block.prelude} ${name} → ${ref}`).toBe(true);
      }
    }
    for (const [name, value] of primitives.declarations) {
      for (const ref of references(value)) expect(primitive.has(ref), `:root ${name} → ${ref}`).toBe(true);
    }
  });

  it('holds no shadow: the shadows change with the theme in spacing.css', () => {
    for (const block of colors) expect(names(block).filter((name) => name.startsWith('--gt-shadow-'))).toEqual([]);
  });
});

describe('spacing.css', () => {
  const [layout, lightShadows, darkShadows] = spacing;

  it('has its own dark block, after the light shadows', () => {
    // The last :root is the one inside the reduced-motion query.
    expect(spacing.map((block) => block.prelude)).toEqual([':root', ':root, [data-theme="light"]', '[data-theme="dark"]', ':root']);
    expect(names(layout).filter((name) => name.startsWith('--gt-shadow-'))).toEqual([]);
  });

  it('declares every shadow in both themes, the edge included', () => {
    expect(names(lightShadows).sort()).toEqual(['--gt-shadow-card', '--gt-shadow-edge', '--gt-shadow-hairline', '--gt-shadow-hover', '--gt-shadow-modal', '--gt-shadow-pop']);
    expect(names(darkShadows).sort()).toEqual(names(lightShadows).sort());
    expect(lightShadows.declarations.get('--gt-shadow-edge')).toBe('0 0 0 0 transparent');
    expect(darkShadows.declarations.get('--gt-shadow-edge')).toBe('0 0 0 1px var(--gt-night-700)');
  });

  it('gives the dark shadows the rings and depths of the spec', () => {
    expect(Object.fromEntries(darkShadows.declarations)).toEqual({
      '--gt-shadow-card': '0 0 0 1px var(--gt-night-700)',
      '--gt-shadow-hairline': '0 0 0 1px rgba(255, 255, 255, 0.06)',
      '--gt-shadow-hover': '0 2px 12px rgba(0, 0, 0, 0.4)',
      '--gt-shadow-pop': '0 0 0 1px var(--gt-night-600), 0 8px 24px rgba(0, 0, 0, 0.5)',
      '--gt-shadow-modal': '0 0 0 1px var(--gt-night-600), 0 20px 60px rgba(0, 0, 0, 0.6)',
      '--gt-shadow-edge': '0 0 0 1px var(--gt-night-700)',
    });
  });
});

describe('the motion tokens', () => {
  const css = read('styles/tokens/spacing.css');

  it('holds the twelve of the grammar, value for value, and the two transitions as they were', () => {
    const motion = [...spacing[0].declarations].filter(([name]) => /^--gt-(dur|ease|travel|stagger|motion|transition)/.test(name));
    expect(Object.fromEntries(motion)).toEqual({
      '--gt-transition-fast': '0.2s ease',
      '--gt-transition-medium': '0.3s ease',
      '--gt-dur-instant': '80ms',
      '--gt-dur-fast': '160ms',
      '--gt-dur-base': '240ms',
      '--gt-dur-steady': '320ms',
      '--gt-dur-slow': '400ms',
      '--gt-ease-settle': 'cubic-bezier(.2, .8, .2, 1)',
      '--gt-ease-leave': 'cubic-bezier(.4, 0, 1, 1)',
      '--gt-ease-glide': 'cubic-bezier(.4, 0, .2, 1)',
      '--gt-travel': '8px',
      '--gt-travel-sm': '6px',
      '--gt-stagger-base': '60ms',
      '--gt-motion': '1',
    });
  });

  it('says on each line what the token is for', () => {
    const lines = css.split('\n').filter((line) => /^\s+--gt-(dur|ease|travel|stagger|motion)[\w-]*:/.test(line));
    expect(lines).toHaveLength(12);
    for (const line of lines) expect(line).toMatch(/; +\/\* @kind other \*\/ \/\* .+ \*\/$/);
  });

  it('turns the switch off under reduced motion, in one block', () => {
    expect(css.match(/@media/g)).toHaveLength(1);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:root \{ --gt-motion: 0; \}\s*\}/);
  });
});

describe('the values of the spec', () => {
  it('adds the eighteen primitives', () => {
    const expected = {
      '--gt-night-50': '#E3EAE6',
      '--gt-night-100': '#BEC6C2',
      '--gt-night-200': '#9EA7A3',
      '--gt-night-400': '#79837E',
      '--gt-night-500': '#515B56',
      '--gt-night-600': '#3D4642',
      '--gt-night-700': '#2F3834',
      '--gt-night-750': '#242C28',
      '--gt-night-800': '#1D2521',
      '--gt-night-850': '#161E1A',
      '--gt-night-900': '#0E1612',
      '--gt-night-950': '#09100D',
      '--gt-red-300': '#F98F87',
      '--gt-amber-300': '#F0BA59',
      '--gt-amber-400': '#E19B34',
      '--gt-purple-300': '#CC9CE1',
      '--gt-purple-400': '#B276CD',
      '--gt-purple-600': '#7D3C98',
    };
    for (const [name, value] of Object.entries(expected)) expect(primitives.declarations.get(name), name).toBe(value);
  });

  it('adds the nine aliases, light the same pixels as before', () => {
    const expected = {
      '--gt-surface-raised': ['#FFFFFF', '#242C28'],
      '--gt-surface-inverse': ['#1C1C1C', '#E3EAE6'],
      '--gt-on-fill': ['#FFFFFF', '#FFFFFF'],
      '--gt-on-primary': ['#FFFFFF', '#09100D'],
      '--gt-primary-text': ['#018156', '#54B999'],
      '--gt-error-hover': ['#B91C1C', '#B91C1C'],
      '--gt-focus-ring-gap': ['#FFFFFF', '#161E1A'],
      '--gt-focus-ring-color': ['#2771FF', '#6D9BFF'],
      '--gt-skeleton-base': ['#EEEEEE', '#1D2521'],
    };
    for (const [name, [lightValue, darkValue]] of Object.entries(expected)) {
      expect(valueIn('light', name), name).toBe(lightValue);
      expect(valueIn('dark', name), name).toBe(darkValue);
    }
  });

  it('gives the existing aliases their dark values', () => {
    const expected = {
      '--gt-canvas': '#0E1612',
      '--gt-surface-sunken': '#0E1612',
      '--gt-surface': '#161E1A',
      '--gt-surface-muted': '#1D2521',
      '--gt-text-primary': '#E3EAE6',
      '--gt-text-secondary': '#BEC6C2',
      '--gt-text-tertiary': '#9EA7A3',
      '--gt-text-inverse': '#0E1612',
      '--gt-text-link': '#6D9BFF',
      '--gt-border-subtle': '#2F3834',
      '--gt-border': '#3D4642',
      '--gt-border-strong': '#515B56',
      '--gt-border-control': '#79837E',
      '--gt-border-control-hover': '#9EA7A3',
      '--gt-primary': '#1F9E77',
      '--gt-primary-hover': '#54B999',
      '--gt-primary-soft': '#163527',
      '--gt-success-soft': '#163527',
      '--gt-success-text': '#54B999',
      '--gt-warning-soft': '#3E2D10',
      '--gt-warning-text': '#F0BA59',
      '--gt-error-soft': '#47211E',
      '--gt-error-text': '#F98F87',
      '--gt-info-soft': '#1D2D4C',
      '--gt-info-text': '#A3C2FF',
      '--gt-purple': '#CC9CE1',
      '--gt-purple-soft': '#382541',
      '--gt-gold-text': '#FDC700',
      '--gt-gold-soft': '#3B3212',
      '--gt-scrim': 'rgba(3, 8, 6, 0.66)',
      '--gt-skeleton-shine': '#2F3834',
      '--gt-chart-1': '#1F9E77',
      '--gt-chart-2': '#6D9BFF',
      '--gt-chart-3': '#B276CD',
      '--gt-chart-4': '#E19B34',
      '--gt-chart-context': '#515B56',
      '--gt-chart-axis': '#515B56',
      '--gt-chart-grid': '#2F3834',
      '--gt-chart-early': '#8FD0BB',
      '--gt-chart-wash': 'rgba(31, 158, 119, 0.16)',
      '--gt-avatar-4': '#7D3C98',
      '--gt-sched-now': '#1F9E77',
    };
    for (const [name, value] of Object.entries(expected)) expect(valueIn('dark', name), name).toBe(value);
  });

  it('re-points the aliases of the spec without moving light', () => {
    const expected = {
      '--gt-sched-ta-text': '#016547',
      '--gt-sched-lecture-soft': '#EEEEEE',
      '--gt-sched-lecture-text': '#424242',
      '--gt-sched-oh-text': '#424242',
      '--gt-sched-review-soft': 'rgba(125, 60, 152, 0.12)',
      '--gt-purple': '#7D3C98',
      '--gt-chart-3': '#7D3C98',
      '--gt-avatar-4': '#7D3C98',
      '--gt-focus-ring': '0 0 0 2px #FFFFFF, 0 0 0 4px #2771FF',
      '--gt-focus-ring-tight': '0 0 0 2px #2771FF',
      '--gt-border-control-hover': '#616161',
    };
    for (const [name, value] of Object.entries(expected)) expect(valueIn('light', name), name).toBe(value);
    expect(light.declarations.get('--gt-border-control-hover')).toBe('var(--gt-text-tertiary)');
    expect(light.declarations.get('--gt-purple')).toBe('var(--gt-purple-600)');
    expect(derived.declarations.get('--gt-sched-ta-text')).toBe('var(--gt-success-text)');
  });
});
