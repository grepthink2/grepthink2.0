import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { stubMotion } from '@/test/motion';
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

  it('gives each slice its legend colour, and leaves out a count of 0', () => {
    const { container } = render(<ProjectMembershipChart inProject={3} registeredNoProject={0} notRegistered={1} />);
    const fills = Array.from(container.querySelectorAll('.gt-pie__slice')).map((slice) => slice.getAttribute('fill'));
    expect(fills).toEqual(['var(--gt-chart-1)', 'var(--gt-chart-context)']);
    expect(screen.getByRole('img', {
      name: 'Project Assignment: In a Project 3, Not in a Project, Registered 0, Not Registered in GrepThink 1',
    })).toBeInTheDocument();
  });

  it('is a skeleton until the first counts, draws them once, and keeps them while another class loads', async () => {
    const motion = stubMotion();
    try {
      const drawing = () => container.querySelector('.gt-pie__sweep--drawn') !== null;
      const { container, rerender } = render(<ProjectMembershipChart loading inProject={0} registeredNoProject={0} notRegistered={0} />);
      expect(screen.queryByRole('img')).toBeNull();
      expect(screen.queryByText('0')).toBeNull();
      expect(container.querySelector('.pie-charts__card')).toHaveAttribute('aria-busy', 'true');
      rerender(<ProjectMembershipChart inProject={3} registeredNoProject={2} notRegistered={1} />);
      expect(drawing()).toBe(true);
      await motion.finish();
      rerender(<ProjectMembershipChart loading inProject={3} registeredNoProject={2} notRegistered={1} />);
      expect(container.querySelectorAll('.gt-pie__slice')).toHaveLength(3);
      rerender(<ProjectMembershipChart inProject={1} registeredNoProject={1} notRegistered={1} />);
      expect(drawing()).toBe(false);
    } finally {
      motion.restore();
    }
  });
});
