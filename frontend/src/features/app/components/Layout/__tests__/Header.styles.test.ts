import { expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import '../Header.scss';

it('makes the page title smaller on phones, with a selector as strong as the desktop size has', () => {
  const size = (condition?: string) =>
    cssRules('.app-header .app-header__page-title', condition).map((rule) => rule.getPropertyValue('font-size')).join('');
  expect(size()).toBe('24px');
  expect(size('max-width: 768px')).toBe('18px');
});

it('is one 64px row on phones, with the page\'s name alone and the class details out of it', () => {
  const phone = 'max-width: 768px';
  const value = (selector: string, property: string, condition?: string) =>
    cssRules(selector, condition).map((rule) => rule.getPropertyValue(property)).join('');
  expect(value('.app-header--class', 'height')).toBe('auto');
  expect(value('.app-header--class', 'height', phone)).toBe('64px');
  for (const hidden of ['.app-header__breadcrumb-link', '.app-header__breadcrumb-separator', '.app-header__breadcrumb-rest:not(:last-child)', '.app-header__title-block .class-details']) {
    expect(value(hidden, 'display', phone)).toBe('none');
  }
  expect(value('.app-header__back', 'display')).toBe('none');
  expect(value('.app-header__back', 'display', phone)).toBe('inline-flex');
});
