import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import Header from '../components/Header';
import { SCROLL_THRESHOLD } from '../landing.config';
import '../LandingPage.scss';

let y = 0;

beforeEach(() => {
  y = 0;
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const renderHeader = () => {
  render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>,
  );
  act(() => vi.runAllTimers());
};
const header = () => screen.getByRole('banner');
const scrollTo = (next: number) => {
  y = next;
  window.dispatchEvent(new Event('scroll'));
  act(() => vi.runAllTimers());
};
const controls = () =>
  Array.from(within(header()).getByRole('navigation').querySelectorAll('a, button'), (el) => el.getAttribute('aria-label') ?? el.textContent);

describe('Header', () => {
  it('is a bar at the top and a pill past the threshold, by its class alone, with the same links in both', () => {
    renderHeader();
    const all = controls();
    expect(all).toEqual(['Product', 'Projects', "What's new", 'Contact', 'Sign in', 'Get started', 'Menu']);
    expect(header()).not.toHaveClass('landing-header--scrolled');
    scrollTo(SCROLL_THRESHOLD);
    expect(header()).not.toHaveClass('landing-header--scrolled');
    scrollTo(SCROLL_THRESHOLD + 1);
    expect(header()).toHaveClass('landing-header--scrolled');
    expect(controls()).toEqual(all);
    // Nothing draws it on a page with no dots.
    expect(header().getAttributeNames()).toEqual(['class']);
    scrollTo(0);
    expect(header()).not.toHaveClass('landing-header--scrolled');
    expect(controls()).toEqual(all);
  });

  it('keeps its own morph', () => {
    renderHeader();
    for (const [part, property] of [['.landing-header', 'padding'], ['.landing-header__inner', 'max-width'], ['.landing-header__logo img', 'height']]) {
      const [rule, morph] = cssRules(part);
      expect(rule.getPropertyValue('transition-property'), part).toContain(property);
      expect(morph.getPropertyValue('transition-duration'), part).toBe('var(--gt-dur-slow)');
      expect(morph.getPropertyValue('transition-timing-function'), part).toBe('var(--gt-ease-glide)');
    }
    expect(cssRules('.landing-header', 'prefers-reduced-motion: reduce')[0].getPropertyValue('transition')).toMatch(/^none/);
  });

  it('floats as a pill on the landing page only, where motion is allowed, and holds still in use', () => {
    renderHeader();
    const pill = '.landing > .landing-header--scrolled';
    expect(cssRules(pill)).toEqual([]);
    expect(cssRules(pill, 'prefers-reduced-motion: no-preference')[0].getPropertyValue('animation')).toContain('landing-float');
    for (const use of [':hover', ':focus-within']) {
      const [held] = cssRules(pill + use, 'prefers-reduced-motion: no-preference');
      expect(held.getPropertyValue('animation-play-state')).toBe('paused');
    }
    expect(cssRules('.landing-header--scrolled').every((rule) => rule.getPropertyValue('animation') === '')).toBe(true);
  });
});
