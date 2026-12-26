import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AiSpotlight from '../components/spotlights/AiSpotlight';
import { arrive, stubObserver } from './stubObserver';

const renderBand = () => render(<MemoryRouter><AiSpotlight /></MemoryRouter>);

afterEach(() => vi.unstubAllGlobals());

describe('AiSpotlight', () => {
  it('is the one band marked Soon, on a preview stage', () => {
    const { container } = renderBand();
    const band = screen.getByRole('region', { name: 'Prompting and praying is not a process' });
    expect(band).toHaveAttribute('id', 'building-with-ai');
    expect(within(band).getByText('Soon')).toBeInTheDocument();
    expect(container.querySelector('.spotlight__stage--preview.ai-stage')).not.toBeNull();
    expect(within(band).getByRole('link', { name: /Want early access/ })).toHaveAttribute('href', '/contact');
  });

  it('speaks of what is planned in the future tense', () => {
    renderBand();
    const points = screen.getAllByRole('listitem');
    expect(points).toHaveLength(5);
    for (const item of points) expect(item.textContent).toMatch(/\bwill\b/);
  });

  it('draws its switches as pictures', () => {
    const { container } = renderBand();
    const controls = '.ai-plan-card button, .ai-plan-card input, .ai-policy-card button, .ai-policy-card input';
    expect(container.querySelectorAll(controls)).toHaveLength(0);
    expect(container.querySelectorAll('.ai-policy__switch')).toHaveLength(4);
    expect(container.querySelectorAll('.ai-policy__switch--on')).toHaveLength(3);
    expect(container.querySelector('.ai-stage')).toHaveAttribute('inert');
  });
  it('plays a moment on each card while its stage is in view, and pauses all three when it leaves', () => {
    stubObserver();
    const { container } = renderBand();
    const cards = Array.from(container.querySelectorAll('.ai-stage > .stage-card'));
    const playing = () => cards.map((card) => card.classList.contains('stage-loop--playing'));
    expect(cards).toHaveLength(3);
    for (const card of cards) expect(card).toHaveClass('stage-loop');
    expect(playing()).toEqual([false, false, false]);
    act(() => arrive('.ai-stage', true));
    expect(playing()).toEqual([true, true, true]);
    act(() => arrive('.ai-stage', false));
    expect(playing()).toEqual([false, false, false]);
  });

  it('has what each moment moves: two gaps, one switch that is on at the end, one row to look at', () => {
    const { container } = renderBand();
    const gaps = Array.from(container.querySelectorAll('.ai-plan__item--gap .stage-pill'), (pill) => pill.textContent);
    expect(gaps).toEqual(['not built', 'not planned']);
    const turning = container.querySelectorAll('.ai-policy__switch--turns');
    expect(turning).toHaveLength(1);
    expect(turning[0]).toHaveClass('ai-policy__switch--on');
    expect(container.querySelectorAll('.ai-report-card .gt-asst-report__row')).toHaveLength(2);
    expect(container.querySelectorAll('.ai-report-card .gt-asst-report__row--review')).toHaveLength(1);
  });

  it('is at its last frame, with nothing to play, without IntersectionObserver', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { container } = renderBand();
    expect(container.querySelector('.stage-loop')).toBeNull();
  });
});
