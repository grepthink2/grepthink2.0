import { render, screen } from '@testing-library/react';
import { stubMotion } from '@/test/motion';
import AssignmentTurnInRate, { type TurnInRateData } from '../AssignmentTurnInRate';

describe('AssignmentTurnInRate', () => {
  it('counts complete and partial teams', () => {
    render(
      <AssignmentTurnInRate
        data={{
          rate: 50,
          teamsSubmitted: { count: 11, total: 22 },
          partialSubmissions: { count: 10, total: 22 },
          currentAssignment: 'TSR 5',
          dueDate: 'Oct 26, 2026',
        }}
      />,
    );
    expect(screen.getByText('Teams Complete')).toBeInTheDocument();
    expect(screen.getByText('Partial Submissions')).toBeInTheDocument();
    expect(screen.getByText('11/22')).toBeInTheDocument();
  });

  it('is a skeleton until the first answer, then draws its bars from 0, and keeps the answer while it is read again', () => {
    const none: TurnInRateData = {
      rate: 0, teamsSubmitted: { count: 0, total: 0 }, partialSubmissions: { count: 0, total: 0 }, currentAssignment: '—', dueDate: '—',
    };
    const first: TurnInRateData = {
      rate: 50, teamsSubmitted: { count: 2, total: 4 }, partialSubmissions: { count: 1, total: 4 }, currentAssignment: 'TSR 5', dueDate: 'Oct 26, 2026',
    };
    const motion = stubMotion();
    try {
      const widths = () => motion.played.map(({ frames }) => frames.map((frame) => frame.width));
      const { container, rerender } = render(<AssignmentTurnInRate data={none} loading />);
      expect(screen.queryByText('0%')).toBeNull();
      expect(screen.queryByText('0/0')).toBeNull();
      expect(container.querySelector('.turn-in-card')).toHaveAttribute('aria-busy', 'true');
      rerender(<AssignmentTurnInRate data={first} />);
      expect(screen.getByText('50%')).toBeInTheDocument();
      expect(widths()).toEqual([['0%', '50%'], ['0%', '25%']]);
      rerender(<AssignmentTurnInRate data={first} loading />);
      expect(screen.getByText('2/4')).toBeInTheDocument();
      expect(widths()).toHaveLength(2);
      rerender(<AssignmentTurnInRate data={{ ...first, teamsSubmitted: { count: 3, total: 4 } }} />);
      expect(widths()[2]).toEqual(['50%', '75%']);
    } finally {
      motion.restore();
    }
  });
});
