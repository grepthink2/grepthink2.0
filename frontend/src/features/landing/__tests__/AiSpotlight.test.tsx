import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import AiSpotlight from '../components/spotlights/AiSpotlight';

const renderBand = () => render(<MemoryRouter><AiSpotlight /></MemoryRouter>);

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
});
