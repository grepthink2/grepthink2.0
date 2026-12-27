// @vitest-environment node
// The layout of the theme's token files: which block holds what, and in which order. The order is
// load-bearing: :root and [data-theme="dark"] have the same specificity on <html>, so the later
// block wins, and spacing.css loads after colors.css.
import { describe, expect, it } from 'vitest';
import { blocks, colors, read } from './themeTokens.mjs';

const names = (block) => [...block.declarations.keys()].filter((name) => name.startsWith('--'));
const references = (value) => [...value.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);

const spacing = blocks(read('styles/tokens/spacing.css'));
const [primitives, light, dark, derived] = colors;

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
});

describe('the motion tokens', () => {
  const css = read('styles/tokens/spacing.css');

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
