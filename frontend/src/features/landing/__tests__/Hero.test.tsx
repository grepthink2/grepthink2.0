import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import Hero from '../components/Hero';
import { stubMedia } from './stubMedia';

const renderHero = (props: Parameters<typeof Hero>[0] = {}) =>
  render(
    <MemoryRouter>
      <Hero {...props} />
    </MemoryRouter>,
  );

afterEach(() => vi.unstubAllGlobals());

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

  it('keeps the board decorative, with the moved task in Done', () => {
    const { container } = renderHero();
    const board = container.querySelector('.hero__board');
    expect(board).toHaveAttribute('aria-hidden', 'true');
    expect(board).toHaveAttribute('inert');
    const counts = Array.from(board!.querySelectorAll('.hero-board__col-head'), (head) => head.textContent);
    expect(counts).toEqual(['To do2', 'In progress1', 'Done4']);
    expect(board!.querySelector('.hero-board__col:last-child .hero-board__task')).toHaveTextContent('GT-12Roster APIDone · Jordan · just now');
    expect(container.querySelector('.float-card')).toBeNull();
  });

  it('puts the board after the copy, in the flow, and never hides it', () => {
    const { container } = renderHero();
    expect(container.querySelector('.hero__content')?.nextElementSibling).toHaveClass('hero__board');
    expect(cssRules('.hero')[0].getPropertyValue('flex-direction')).toBe('column');
    expect(cssRules('.hero__board')[0].getPropertyValue('position')).toBe('relative');
    const everywhere = [...cssRules('.hero__board'), ...cssRules('.hero__board', 'width')];
    expect(everywhere.length).toBeGreaterThan(3);
    for (const rule of everywhere) expect(rule.getPropertyValue('display')).not.toBe('none');
  });

  it('zooms the 420px board down in steps so it fits a 320px screen', () => {
    renderHero();
    const width = Number.parseFloat(cssRules('.hero__board', 'max-width: 768px')[0].getPropertyValue('width'));
    expect(width).toBe(420);
    // Each step's board fits the narrowest screen the next step leaves to it.
    const steps: Array<[query: string, narrowest: number]> = [
      ['max-width: 480px', 401],
      ['max-width: 400px', 360],
      ['max-width: 359px', 320],
    ];
    for (const [query, narrowest] of steps) {
      const zoom = Number(cssRules('.hero__board', query)[0].getPropertyValue('zoom'));
      expect(width * zoom).toBeLessThanOrEqual(narrowest);
    }
  });

  it('gives the hero nothing that animates', () => {
    renderHero();
    for (const selector of ['.hero__board', '.hero-board__task', '.hero-board__task--moved']) {
      expect(cssRules(selector).every((rule) => rule.getPropertyValue('animation') === '')).toBe(true);
    }
  });

  it('plays its move once, on wide screens with motion allowed', () => {
    renderHero();
    const [move] = cssRules('.is-seen .hero-board__mover', 'min-width: 768px');
    expect(move.getPropertyValue('animation')).toContain('var(--gt-dur-slow)');
    expect(move.getPropertyValue('animation')).not.toContain('infinite');
    expect(cssRules('.is-seen .hero-board__mover')).toHaveLength(0); // nothing outside the media query
    expect(cssRules('.is-seen .hero-board__mover', 'min-width: 768px')).toEqual(
      cssRules('.is-seen .hero-board__mover', 'prefers-reduced-motion: no-preference'),
    );
  });

  it("moves the task as the grammar's Reorder does, every part of it on the tokens", () => {
    renderHero();
    const wide = 'min-width: 768px';
    const animation = (selector: string) => cssRules(selector, wide)[0].getPropertyValue('animation');
    const mover = animation('.is-seen .hero-board__mover');
    expect(mover).toContain('var(--gt-dur-slow) var(--gt-ease-settle) calc(var(--gt-dur-slow) + var(--gt-stagger-base))');
    const neighbours = animation('.is-seen .hero-board__mover ~ .hero-board__task');
    expect(neighbours).toContain('var(--gt-dur-steady) var(--gt-ease-glide) var(--gt-dur-slow)');
    for (const crossfade of ['.is-seen .hero-board__count[data-was]::before', '.is-seen .hero-board__count[data-was] > span']) {
      expect(animation(crossfade), crossfade).toContain('var(--gt-dur-fast)');
    }
    // Last, once the task has settled: the line arrives as the accent ring leaves.
    const settled = 'var(--gt-dur-fast) linear calc(2 * var(--gt-dur-slow) + var(--gt-stagger-base))';
    expect(animation('.is-seen .hero-board__mover .hero-board__move')).toContain(settled);
    expect(animation('.is-seen .hero-board__mover::after')).toContain(settled);
    expect(cssRules('.is-seen .hero-board__mover::after', wide)[0].getPropertyValue('box-shadow')).toContain('var(--gt-accent)');
  });

  it('rests on the moved task for everyone else', () => {
    const { container } = renderHero();
    const board = container.querySelector('.hero__board');
    expect(board?.textContent).toContain('Done · Jordan · just now');
    // The counts it starts from are for the crossfade alone: text for nobody.
    expect(Array.from(board!.querySelectorAll('[data-was]'), (count) => [count.getAttribute('data-was'), count.textContent])).toEqual([
      ['2', '1'],
      ['3', '4'],
    ]);
  });

  it('has nothing left to play once it has played', () => {
    const { container } = renderHero();
    expect(container.querySelectorAll('.hero-board__mover')).toHaveLength(1);
    // jsdom has no AnimationEvent, so React listens for the prefixed name.
    fireEvent(container.querySelector('.hero-board__move')!, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(container.querySelector('.hero-board__mover, [data-was]')).toBeNull();
    expect(container.querySelector('.hero__board')?.textContent).toContain('In progress1');
    expect(container.querySelector('.hero__board')?.textContent).toContain('Done · Jordan · just now');
  });

  it('holds no move for later where it does not play', () => {
    const MOVES = '(min-width: 768px) and (prefers-reduced-motion: no-preference)';
    const media = stubMedia({ [MOVES]: false });
    const { container } = renderHero();
    expect(container.querySelector('.hero-board__mover, [data-was]')).toBeNull();
    media.set(MOVES, true); // the phone is turned, or the setting is switched off
    expect(container.querySelector('.hero-board__mover, [data-was]')).toBeNull();
  });

  it('plays its move where the stylesheet does', () => {
    stubMedia({ '(min-width: 768px) and (prefers-reduced-motion: no-preference)': true });
    const { container } = renderHero();
    expect(container.querySelectorAll('.hero-board__mover')).toHaveLength(1);
    expect(container.querySelectorAll('[data-was]')).toHaveLength(2);
  });

  it('is the full-size board wherever the move plays', () => {
    renderHero();
    // 768px matches both queries, and the later rule wins.
    const board = (query: string) => cssRules('.hero__board', query).at(-1)?.getPropertyValue('width');
    expect(board('min-width: 768px')).toBe(cssRules('.hero__board')[0].getPropertyValue('width'));
    const columns = (query?: string) => cssRules('.hero-board__cols', query).at(-1)?.getPropertyValue('grid-template-columns');
    expect(columns('min-width: 768px')).toBe(columns());
    expect(columns()).toBe('1fr 1.4fr 1.4fr'); // the two columns the task moves between are as wide as each other
  });
});
