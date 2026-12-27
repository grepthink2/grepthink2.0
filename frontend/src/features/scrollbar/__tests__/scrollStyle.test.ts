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

describe('scrollers inside a page', () => {
  it("are thin, in the theme's colours, and leave forced colours to the browser", () => {
    const plain = 'screen and (forced-colors: none)';
    expect(value('*', 'scrollbar-width', plain)).toBe('thin');
    expect(value('*', 'scrollbar-color', plain)).toBe('var(--gt-border-control) transparent');
  });
});
