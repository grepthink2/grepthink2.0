import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import Hero from '../components/Hero';

const renderHero = (props: Parameters<typeof Hero>[0] = {}) =>
  render(
    <MemoryRouter>
      <Hero {...props} />
    </MemoryRouter>,
  );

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
});
