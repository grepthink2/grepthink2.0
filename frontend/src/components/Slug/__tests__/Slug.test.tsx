import { StrictMode } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { Slug } from '../Slug';

const slug = () => document.querySelector('.gt-slug');
// jsdom has no AnimationEvent, so React listens for the prefixed name there.
const reachTheEnd = () =>
  fireEvent(document.querySelector('.gt-slug__way')!, new Event('webkitAnimationEnd', { bubbles: true }));

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Slug', () => {
  it('is hidden from assistive tech, takes no focus and no pointer', () => {
    render(<Slug visit="decoration" />);
    expect(slug()).toHaveAttribute('aria-hidden', 'true');
    expect(document.querySelector('a, button, input, [tabindex]')).toBeNull();
    expect(cssRules('.gt-slug')[0].getPropertyValue('pointer-events')).toBe('none');
  });

  it('is not drawn under reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    render(<Slug visit="reduced" />);
    expect(slug()).toBeNull();
  });

  it('is gone once it has crossed', () => {
    const { rerender } = render(<Slug visit="crossed" />);
    reachTheEnd();
    expect(slug()).toBeNull();
    rerender(<Slug visit="crossed" />);
    expect(slug()).toBeNull();
  });

  it('keeps crossing through a re-render', () => {
    const { rerender } = render(<Slug visit="rerender" />);
    const before = slug();
    rerender(<Slug visit="rerender" />);
    expect(slug()).toBe(before);
  });

  it('does not start again when the page takes it away and puts it back in the same visit', () => {
    const { rerender } = render(<Slug visit="reload" />);
    rerender(<p>Loading</p>);
    rerender(<Slug visit="reload" />);
    expect(slug()).toBeNull();
  });

  it('crosses again on a new visit', () => {
    const { rerender } = render(<Slug visit="first" />);
    reachTheEnd();
    rerender(<Slug visit="second" />);
    expect(slug()).not.toBeNull();
  });

  it('crosses again when the reader leaves and comes Back, which has the same key', () => {
    window.history.replaceState(null, '', '/nowhere');
    const { rerender } = render(<Slug visit="back" />);
    reachTheEnd();
    window.history.replaceState(null, '', '/elsewhere');
    rerender(<p>Elsewhere</p>);
    window.history.replaceState(null, '', '/nowhere');
    rerender(<Slug visit="back" />);
    expect(slug()).not.toBeNull();
  });

  it('crosses under StrictMode, which runs every effect twice', () => {
    render(<StrictMode><Slug visit="strict" /></StrictMode>);
    expect(slug()).not.toBeNull();
  });
});
