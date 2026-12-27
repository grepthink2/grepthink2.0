import { describe, expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import '@/index.css';
import pageScrollBar from '../PageScrollBar.tsx?raw';

const value = (selector: string, property: string, condition: string) =>
  cssRules(selector, condition).map((rule) => rule.getPropertyValue(property)).join('');

describe("the browser's own page bar", () => {
  it('is hidden from the first paint, in the windows that get ours and unless it is asked back', () => {
    const query = /const OWN_BAR = '([^']+)'/.exec(pageScrollBar)![1];
    expect(query).toContain('(forced-colors: none)');
    const own = `screen and ${query}`;
    expect(value('html:not(.browser-bar)', 'scrollbar-width', own)).toBe('none');
    expect(value('html:not(.browser-bar)::-webkit-scrollbar', 'display', own)).toBe('none');
  });
});

// Every stylesheet but index.css, which holds the one style. Without comments, which may name a property.
const sheets = Object.entries(
  import.meta.glob<string>('/src/**/*.{scss,css}', { query: '?raw', import: 'default', eager: true }),
)
  .filter(([path]) => path !== '/src/index.css')
  .map(([path, css]) => [path.split('/').pop()!, css.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')] as const);

describe('scrollers inside a page', () => {
  it('take that style everywhere: a stylesheet may only hide a bar, and only these do', () => {
    expect(sheets.length).toBeGreaterThan(100);
    expect(sheets.filter(([, css]) => /scrollbar-color|::-webkit-scrollbar-/.test(css)).map(([name]) => name)).toEqual([]);
    const widths = sheets.flatMap(([name, css]) => [...css.matchAll(/scrollbar-width:\s*([^;]+)/g)].map((m) => `${name} ${m[1]}`));
    expect(widths.sort()).toEqual(['RosterList.scss none', 'Sidebar.scss none', 'palette.scss none', 'scheduleAgenda.scss none']);
  });

  it("are thin, in the theme's colours, and leave forced colours and the page's own bar to the browser", () => {
    const plain = 'screen and (forced-colors: none)';
    expect(value(':where(body *)', 'scrollbar-width', plain)).toBe('thin');
    expect(value(':where(body *)', 'scrollbar-color', plain)).toBe('var(--gt-border-control) transparent');
  });
});
