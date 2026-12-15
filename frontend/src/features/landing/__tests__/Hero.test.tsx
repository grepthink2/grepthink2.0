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
  it('announces the launch with a pill that jumps to the scrum board band', () => {
    renderHero();
    const pill = screen.getByRole('link', { name: /New: Scrum boards and team channels/ });
    expect(pill).toHaveAttribute('href', '/#scrum-board');
    expect(screen.queryByText('For instructors and student teams')).not.toBeInTheDocument();
    expect(screen.getByText(/helps instructors and student teams form balanced teams/)).toBeInTheDocument();
  });

  it('goes back to the plain eyebrow and subtitle without an announcement', () => {
    renderHero({ announcement: null });
    expect(screen.queryByRole('link', { name: /^New:/ })).not.toBeInTheDocument();
    expect(screen.getByText('For instructors and student teams')).toBeInTheDocument();
    expect(screen.getByText(/grepthink helps classes form balanced teams/)).toBeInTheDocument();
  });

  it('keeps the floating cards decorative', () => {
    const { container } = renderHero();
    const cards = container.querySelector('.hero__cards');
    expect(cards).toHaveAttribute('aria-hidden', 'true');
    expect(cards?.querySelectorAll('.float-card')).toHaveLength(4);
  });

  it('gathers three cards into a cluster under the buttons at 768px and below, instead of hiding them', () => {
    renderHero();
    const phone = (selector: string) => cssRules(selector, 'max-width: 768px')[0];
    // In the flow, after the copy: not the desktop's absolute layer, and never display: none.
    expect(phone('.hero__cards').getPropertyValue('position')).toBe('relative');
    expect(phone('.hero__cards').getPropertyValue('order')).toBe('2');
    expect(phone('.hero__cards').getPropertyValue('display')).toBe('');
    expect(phone('.hero').getPropertyValue('flex-direction')).toBe('column');
    // Milestones comes back (the 1080px rule drops it beside the headline); the roster stays out.
    expect(phone('.float-card--tasks').getPropertyValue('display')).toBe('block');
    expect(cssRules('.float-card--roster', 'max-width: 1080px')[0].getPropertyValue('display')).toBe('none');
  });

  it('zooms the 420px cluster down in steps so it fits a 320px screen', () => {
    renderHero();
    const width = Number.parseFloat(cssRules('.hero__cards', 'max-width: 768px')[0].getPropertyValue('width'));
    expect(width).toBe(420);
    // Each step's cluster fits the narrowest screen the next step leaves to it.
    const steps: Array<[query: string, narrowest: number]> = [
      ['max-width: 480px', 401],
      ['max-width: 400px', 360],
      ['max-width: 359px', 320],
    ];
    for (const [query, narrowest] of steps) {
      const zoom = Number(cssRules('.hero__cards', query)[0].getPropertyValue('zoom'));
      expect(width * zoom).toBeLessThanOrEqual(narrowest);
    }
  });
});
