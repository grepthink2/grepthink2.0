import { expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import '../Sidebar.scss';

const value = (selector: string, property: string, condition?: string) =>
  cssRules(selector, condition).map((rule) => rule.getPropertyValue(property)).join('');

it('puts a panel under an open group, and only while the sidebar is closed', () => {
  expect(value('.sidebar-group::before', 'background')).toBe('var(--gt-sidebar-group)');
  expect(value('.sidebar-group::before', 'opacity')).toBe('0');
  expect(value('.sidebar-group--open::before', 'opacity')).toBe('1');
  expect(value('.sidebar.expanded .sidebar-group::before', 'opacity')).toBe('0');
});

it('turns the chevron of an open group, at once under reduced motion, where only the fade is left', () => {
  expect(value('.sidebar-group__toggle[aria-expanded=true] .sidebar-group__chevron', 'transform')).toBe('rotate(90deg)');
  expect(value('.sidebar-group__chevron', 'transition-duration', 'prefers-reduced-motion')).toBe('var(--gt-dur-fast), 0.01ms');
});
