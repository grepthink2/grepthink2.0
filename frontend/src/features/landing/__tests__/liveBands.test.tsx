import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AccountSpotlight from '../components/spotlights/AccountSpotlight';
import BuildSpotlight from '../components/spotlights/BuildSpotlight';
import ObserveSpotlight from '../components/spotlights/ObserveSpotlight';
import { arrive, stubObserver } from './stubObserver';

afterEach(() => vi.unstubAllGlobals());

describe('the live bands', () => {
  it.each([
    { Band: ObserveSpotlight, id: 'observe', eyebrow: 'Observe', name: 'Know where every team stands' },
    { Band: AccountSpotlight, id: 'account', eyebrow: 'Account', name: 'Who did what, on the record' },
    { Band: BuildSpotlight, id: 'build', eyebrow: 'Build', name: 'Their own assistant fills the board' },
  ])('$eyebrow is a region named by its heading, with its pitch word as the eyebrow', ({ Band, id, eyebrow, name }) => {
    render(<MemoryRouter><Band /></MemoryRouter>);
    const band = screen.getByRole('region', { name });
    expect(band).toHaveAttribute('id', id);
    expect(within(band).getByText(eyebrow)).toBeInTheDocument();
    expect(within(band).queryByText('Soon')).not.toBeInTheDocument();
    expect(within(band).getAllByRole('listitem')).toHaveLength(4);
  });

  it('says who reads a self-review', () => {
    render(<MemoryRouter><AccountSpotlight /></MemoryRouter>);
    expect(screen.getByText('Kept with staff')).toBeInTheDocument();
    expect(screen.getByText(/What teammates wrote stays with the instructor and the team's TA\./)).toBeInTheDocument();
  });

  it("splits a self-review's credit into exactly 100%", () => {
    const { container } = render(<MemoryRouter><AccountSpotlight /></MemoryRouter>);
    const shares = Array.from(container.querySelectorAll('.account-review-card b'), (b) => Number.parseInt(b.textContent ?? '', 10));
    expect(shares).toHaveLength(4);
    expect(shares.reduce((sum, share) => sum + share, 0)).toBe(100);
  });

  it("shows no assistant's name on the stage", () => {
    const { container } = render(<MemoryRouter><BuildSpotlight /></MemoryRouter>);
    expect(container.querySelector('.build-stage')?.textContent).toContain('12 items added');
    expect(container.querySelector('.build-stage')?.textContent).not.toMatch(/Claude|ChatGPT/);
  });
  it("plays Observe's burnup, and no other card, while the band's stage is in view", () => {
    stubObserver();
    const { container } = render(<MemoryRouter><ObserveSpotlight /></MemoryRouter>);
    const loops = container.querySelectorAll('.stage-loop');
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveClass('observe-burnup-card');
    expect(loops[0]).not.toHaveClass('stage-loop--playing');
    act(() => arrive('.observe-stage', true));
    expect(loops[0]).toHaveClass('stage-loop--playing');
    act(() => arrive('.observe-stage', false));
    expect(loops[0]).not.toHaveClass('stage-loop--playing');
  });
});
