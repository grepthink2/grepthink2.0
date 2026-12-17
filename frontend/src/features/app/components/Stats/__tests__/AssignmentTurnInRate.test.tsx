import { render, screen } from '@testing-library/react';
import AssignmentTurnInRate from '../AssignmentTurnInRate';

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
});
