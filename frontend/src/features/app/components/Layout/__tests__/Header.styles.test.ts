import { expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import '../Header.scss';

it('makes the page title smaller on phones, with a selector as strong as the desktop size has', () => {
  const size = (condition?: string) =>
    cssRules('.app-header .app-header__page-title', condition).map((rule) => rule.getPropertyValue('font-size')).join('');
  expect(size()).toBe('24px');
  expect(size('max-width: 768px')).toBe('18px');
});
