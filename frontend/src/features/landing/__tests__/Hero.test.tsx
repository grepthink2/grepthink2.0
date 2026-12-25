import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import Hero from '../components/Hero';
import { PINNED_QUERY } from '../components/spotlights/Trio';
import { endIdle, stubIdle } from './stubIdle';
import { stubMedia } from './stubMedia';

const renderHero = (props: Parameters<typeof Hero>[0] = {}) =>
  render(
    <MemoryRouter>
      <Hero {...props} />
    </MemoryRouter>,
  );

afterEach(() => {
  endIdle();
  vi.restoreAllMocks();
});

describe('Hero', () => {
  it('says what GrepThink is and offers one main action', () => {
    renderHero();
    expect(screen.getByRole('heading', { level: 1, name: "See every team's work" })).toBeInTheDocument();
    expect(screen.getByText('For instructors and student teams')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start a class' })).toHaveAttribute('href', '/instructorsignup');
    expect(screen.getByRole('link', { name: 'See the projects' })).toHaveAttribute('href', '/projects');
    expect(screen.getByText('Free to use')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^New:/ })).not.toBeInTheDocument();
  });

  it('shows a pill that jumps to a section when an announcement is set', () => {
    renderHero({ announcement: { label: 'Connect your own assistant', targetId: 'build' } });
    expect(screen.getByRole('link', { name: /New: Connect your own assistant/ })).toHaveAttribute('href', '/#build');
    expect(screen.queryByText('For instructors and student teams')).not.toBeInTheDocument();
  });

  it('keeps the board decorative', () => {
    const { container } = renderHero();
    const board = container.querySelector('.hero__board');
    expect(board).toHaveAttribute('aria-hidden', 'true');
    expect(board).toHaveAttribute('inert');
    expect(container.querySelector('.float-card')).toBeNull();
  });

  it('puts the cards after the copy, in the flow, and never hides them', () => {
    const { container } = renderHero();
    expect(container.querySelector('.hero__content')?.nextElementSibling).toHaveClass('hero-stack');
    expect(container.querySelector('.hero-stack .hero__board')).not.toBeNull();
    expect(cssRules('.hero__frame')[0].getPropertyValue('flex-direction')).toBe('column');
    for (const card of ['.hero__board', '.hero-stack', '.hero-graph']) {
      expect(cssRules(card)[0].getPropertyValue('position'), card).toBe('relative');
      const everywhere = [...cssRules(card), ...cssRules(card, 'width')];
      expect(everywhere.length, card).toBeGreaterThan(1);
      for (const rule of everywhere) expect(rule.getPropertyValue('display'), card).not.toBe('none');
    }
  });

  it('fills the first screen, and leaves its ground to the page', () => {
    renderHero();
    expect(cssRules('.hero__frame')[0].getPropertyValue('min-height')).toBe('100svh');
    expect(cssRules('.hero::before')).toHaveLength(0);
    for (const rule of [...cssRules('.hero'), ...cssRules('.hero__frame')]) expect(rule.getPropertyValue('background')).toBe('');
  });
});

describe('Hero, held', () => {
  const VIEWPORT = 900;
  let y = 0;

  beforeEach(() => {
    y = 0;
    vi.stubGlobal('innerHeight', VIEWPORT);
    stubIdle();
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
      frame(0);
      return 1;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top: -y, height: 2 * VIEWPORT }) as DOMRect,
    );
  });

  const scrollTo = (next: number) => {
    y = next;
    act(() => void window.dispatchEvent(new Event('scroll')));
  };
  const button = (name: string) => screen.findByRole('button', { name }, { timeout: 5000 });

  it('swaps its cards at the half of the hold, and back', async () => {
    stubMedia({ [PINNED_QUERY]: true });
    const { container } = renderHero();
    const section = container.querySelector('#top')!;
    expect(section).toHaveClass('hero--held');
    // The section itself does not stick, so its top is the page's.
    expect(cssRules('.hero--held .hero__frame', 'min-width: 1080px')[0].getPropertyValue('position')).toBe('sticky');
    expect(cssRules('.hero--held', 'min-width: 1080px')).toHaveLength(0);
    expect(cssRules('.hero--held::after', 'min-width: 1080px')[0].getPropertyValue('height')).toBe('100svh');

    await button('Show the TSR graph');
    scrollTo(449);
    expect(container.querySelector('.hero-stack__card--graph')).toHaveClass('is-behind');
    scrollTo(450);
    expect(container.querySelector('.hero-stack__card--board')).toHaveClass('is-behind');
    await button('Show the board');
    scrollTo(449);
    expect(container.querySelector('.hero-stack__card--graph')).toHaveClass('is-behind');
  });

  it('holds nothing and listens to no scrolling where the query does not match', async () => {
    const media = stubMedia({ [PINNED_QUERY]: false });
    const listen = vi.spyOn(window, 'addEventListener');
    const { container } = renderHero();
    expect(container.querySelector('#top')).not.toHaveClass('hero--held');
    expect(container.querySelector('.hero-stack__marks')).not.toBeNull();
    expect(listen.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(0);
    await button('Show the TSR graph');
    scrollTo(800);
    expect(container.querySelector('.hero-stack__card--graph')).toHaveClass('is-behind');

    act(() => media.set(PINNED_QUERY, true)); // the window grows, part-way down
    expect(container.querySelector('#top')).toHaveClass('hero--held');
    expect(container.querySelector('.hero-stack__marks')).toBeNull();
    expect(container.querySelector('.hero-stack__card--board')).toHaveClass('is-behind');
  });
});
