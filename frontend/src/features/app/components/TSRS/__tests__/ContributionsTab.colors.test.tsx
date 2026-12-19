import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ContributionsTab from '../ContributionsTab';
import type { ContributionMap, TeamMember } from '../tsrsTypes';

const NAMES = ['Ana Lopez', 'Ben Okafor', 'Cai Nguyen', 'Dee Park', 'Eli Moss', 'Fay Chen', 'Gus Ward'];

const MEMBERS: TeamMember[] = NAMES.map((name, i) => ({
  id: `u-${i}`,
  name,
  role: 'member',
  isCurrentUser: i === 0,
}));

const EXPECTED = [
  'var(--gt-chart-1)',
  'var(--gt-chart-2)',
  'var(--gt-chart-4)',
  'var(--gt-status-missing)',
  'var(--gt-chart-3)',
  'var(--gt-chart-context-line)',
  // The seventh member starts the palette again.
  'var(--gt-chart-1)',
];

function renderTab(contributions: ContributionMap = {}) {
  return render(
    <ContributionsTab
      members={MEMBERS}
      contributions={contributions}
      onContributionChange={vi.fn()}
      onNext={vi.fn()}
    />,
  );
}

describe('ContributionsTab colours', () => {
  it('paints each legend dot from a chart or status token, so the chart follows the theme', () => {
    const { container } = renderTab();
    const dots = Array.from(container.querySelectorAll<HTMLElement>('.contributions-tab__legend-dot'));
    expect(dots.map((dot) => dot.style.backgroundColor)).toEqual(EXPECTED);
  });

  it('gives each slider thumb the same token as its legend dot', () => {
    const { container } = renderTab();
    const sliders = Array.from(container.querySelectorAll<HTMLElement>('.contributions-tab__slider'));
    expect(sliders.map((slider) => slider.style.getPropertyValue('--thumb-color'))).toEqual(EXPECTED);
  });

  it("separates the slices with the theme's surface, not Recharts' own white", async () => {
    const { container } = renderTab({ 'u-0': 40, 'u-1': 35, 'u-2': 25 });

    await waitFor(() => expect(container.querySelectorAll('.recharts-sector')).toHaveLength(3));
    const strokes = Array.from(container.querySelectorAll('.recharts-sector')).map((s) =>
      s.getAttribute('stroke'),
    );
    expect(new Set(strokes)).toEqual(new Set(['var(--gt-surface)']));
  });
});
