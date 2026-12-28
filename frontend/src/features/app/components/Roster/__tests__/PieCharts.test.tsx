import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import PieCharts from '../PieCharts';
import type { ClassStatus, GrepthinkStatus, UiStudent } from '../rosterTypes';

let nextId = 0;
function student(classStatus: ClassStatus, grepthinkStatus: GrepthinkStatus): UiStudent {
  nextId += 1;
  return {
    id: `s${nextId}`,
    name: `Student ${nextId}`,
    email: `s${nextId}@example.edu`,
    classStatus,
    grepthinkStatus,
    isTa: false,
    projects: [],
    taProjects: [],
  };
}

/** Each legend row's label and the colour its dot is painted with. */
function legendColours(container: HTMLElement): Record<string, string> {
  const rows = Array.from(container.querySelectorAll('.pie-charts__legend-item'));
  return Object.fromEntries(
    rows.map((row) => [
      row.querySelector('.pie-charts__legend-name')?.textContent ?? '',
      row.querySelector<HTMLElement>('.pie-charts__legend-dot')?.style.backgroundColor ?? '',
    ]),
  );
}

describe('PieCharts colours', () => {
  it('paints every slice from a chart or status token, so the charts follow the theme', () => {
    const { container } = render(
      <PieCharts
        students={[
          student('enrolled', 'registered'),
          student('waitlisted', 'not_registered'),
          student('dropped', 'registered'),
          student('not_on_roster', 'registered'),
          student('manual', 'registered'),
        ]}
      />,
    );

    expect(legendColours(container)).toEqual({
      Enrolled: 'var(--gt-chart-1)',
      Waitlisted: 'var(--gt-chart-4)',
      Dropped: 'var(--gt-status-missing)',
      'Not on Roster': 'var(--gt-chart-context)',
      Manual: 'var(--gt-chart-2)',
      Registered: 'var(--gt-chart-1)',
      'Not Registered': 'var(--gt-chart-context)',
    });
  });

  it("separates the slices with the card's surface, not Recharts' own white", async () => {
    const { container } = render(
      <PieCharts
        students={[student('enrolled', 'registered'), student('waitlisted', 'not_registered')]}
      />,
    );

    // Two slices in each of the two charts.
    await waitFor(() => expect(container.querySelectorAll('.recharts-sector')).toHaveLength(4));
    const strokes = Array.from(container.querySelectorAll('.recharts-sector')).map((s) =>
      s.getAttribute('stroke'),
    );
    expect(new Set(strokes)).toEqual(new Set(['var(--gt-surface)']));
  });
});
