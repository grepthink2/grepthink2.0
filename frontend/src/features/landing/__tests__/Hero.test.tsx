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

  it('keeps the board decorative', () => {
    const { container } = renderHero();
    const board = container.querySelector('.hero__board');
    expect(board).toHaveAttribute('aria-hidden', 'true');
    expect(board).toHaveAttribute('inert');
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
});
