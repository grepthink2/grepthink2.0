import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import ProjectMembershipChart from '../ProjectMembershipChart';

describe('ProjectMembershipChart colours', () => {
  it('paints each legend dot from a chart token, so the chart follows the theme', () => {
    const { container } = render(
      <ProjectMembershipChart inProject={3} registeredNoProject={2} notRegistered={1} />,
    );

    const rows = Array.from(container.querySelectorAll('.pie-charts__legend-item'));
    const colours = Object.fromEntries(
      rows.map((row) => [
        row.querySelector('.pie-charts__legend-name')?.textContent ?? '',
        row.querySelector<HTMLElement>('.pie-charts__legend-dot')?.style.backgroundColor ?? '',
      ]),
    );

    expect(colours).toEqual({
      'In a Project': 'var(--gt-chart-1)',
      'Not in a Project, Registered': 'var(--gt-chart-4)',
      'Not Registered in GrepThink': 'var(--gt-chart-context)',
    });
  });

  it("separates the slices with the card's surface, not Recharts' own white", async () => {
    const { container } = render(
      <ProjectMembershipChart inProject={3} registeredNoProject={2} notRegistered={1} />,
    );

    await waitFor(() => expect(container.querySelectorAll('.recharts-sector')).toHaveLength(3));
    const strokes = Array.from(container.querySelectorAll('.recharts-sector')).map((s) =>
      s.getAttribute('stroke'),
    );
    expect(new Set(strokes)).toEqual(new Set(['var(--gt-surface)']));
  });
});
