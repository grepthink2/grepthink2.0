import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { stubMotion } from '@/test/motion';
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
    sections: [],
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

  it('gives each slice its legend colour, and names both charts with their values', () => {
    const { container } = render(
      <PieCharts
        students={[student('enrolled', 'registered'), student('enrolled', 'registered'), student('waitlisted', 'not_registered')]}
      />,
    );
    const fills = Array.from(container.querySelectorAll('.gt-pie__slice')).map((slice) => slice.getAttribute('fill'));
    expect(fills).toEqual(['var(--gt-chart-1)', 'var(--gt-chart-4)', 'var(--gt-chart-1)', 'var(--gt-chart-context)']);
    expect(screen.getByRole('img', { name: 'Class Roster Status: Enrolled 2, Waitlisted 1' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'GrepThink Registration: Registered 2, Not Registered 1' })).toBeInTheDocument();
  });

  it('names both charts after the section they count', () => {
    render(<PieCharts students={[student('enrolled', 'registered')]} scope="Section 01" />);
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Section 01 Roster Status', 'Section 01 Registration']);
    expect(screen.getByRole('img', { name: 'Section 01 Roster Status: Enrolled 1' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Section 01 Registration: Registered 1' })).toBeInTheDocument();
  });

  it('is two full circles for a class of one, and two empty rings for a class of none', () => {
    const { container, rerender } = render(<PieCharts students={[student('enrolled', 'registered')]} />);
    expect(Array.from(container.querySelectorAll('.gt-pie__slice')).map((slice) => slice.tagName)).toEqual(['circle', 'circle']);
    rerender(<PieCharts students={[]} />);
    expect(container.querySelectorAll('.gt-pie__slice')).toHaveLength(0);
    expect(container.querySelectorAll('.gt-pie__empty')).toHaveLength(2);
  });

  it('draws once the students are there, and not on a reload', async () => {
    const motion = stubMotion();
    try {
      const drawing = () => container.querySelectorAll('.gt-pie__sweep--drawn').length;
      const { container, rerender } = render(<PieCharts students={[]} />);
      expect(drawing()).toBe(0);
      rerender(<PieCharts students={[student('enrolled', 'registered')]} />);
      expect(drawing()).toBe(2);
      await motion.finish();
      rerender(<PieCharts students={[student('enrolled', 'registered'), student('waitlisted', 'registered')]} />);
      expect(drawing()).toBe(0);
    } finally {
      motion.restore();
    }
  });
});
