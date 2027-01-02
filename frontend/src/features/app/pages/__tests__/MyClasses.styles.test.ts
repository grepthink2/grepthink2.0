import { expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import '../MyClasses.scss';

it('scrolls with the window, its toolbar staying under the header', () => {
  const of = (selector: string, property: string) => cssRules(selector).map((rule) => rule.getPropertyValue(property)).join('');
  for (const property of ['height', 'max-height', 'overflow', 'overflow-y']) expect(of('.my-classes', property), property).toBe('');
  expect(cssRules('.my-classes-list-scroll')).toHaveLength(0);
  expect(of('.my-classes-top', 'position')).toBe('sticky');
  expect(of('.my-classes-top', 'top')).toBe('calc(var(--gt-app-header-top, 0px) + var(--gt-app-header-h, 0px))');
});

it('fills the page, so its buttons end where the header does', () => {
  for (const rule of cssRules('.my-classes')) {
    expect(rule.getPropertyValue('max-width')).toBe('');
    expect(rule.getPropertyValue('padding-right')).toBe('');
  }
});
