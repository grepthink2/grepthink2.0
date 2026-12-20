import { fireEvent, render, screen } from '@testing-library/react';
import { cssRules } from '@/test/cssRules';
import AssignmentList, { type Assignment } from '../AssignmentList';
import type { TsrStats } from '../submissionStats';

function stats(
  teamsTotal: number,
  teamsComplete: number,
  teamsPartial: number,
  studentsTotal: number,
  studentsSubmitted: number,
): TsrStats {
  return { teamsTotal, teamsComplete, teamsPartial, studentsTotal, studentsSubmitted };
}

function row(overrides: Partial<Assignment>): Assignment {
  return {
    id: overrides.title ?? 'row',
    title: 'TSR',
    dueDate: 'Oct 12, 2026',
    openDate: '2026-10-06 00:00',
    dueDatetime: '2026-10-12 23:59',
    submitted: 0,
    total: 0,
    status: 'closed',
    assignmentType: 'tsr',
    ...overrides,
  };
}

/** The header's totals come from the latest row, so this one sets them to 22 teams and 103 students. */
const latest = row({ title: 'TSR 8', dueDatetime: '2026-11-30 23:59', tsrStats: stats(22, 13, 8, 103, 90) });

function cellOf(title: string): HTMLElement {
  const tr = screen.getByText(title).closest('tr');
  if (!tr) throw new Error(`no row for ${title}`);
  return tr.querySelector('.assignment-list__td-submissions') as HTMLElement;
}

function segments(cell: HTMLElement): string[] {
  return Array.from(cell.querySelectorAll<HTMLElement>('[class*="tsr-submissions__segment--"]'), (el) => {
    const modifier = /tsr-submissions__segment--(\w+)/.exec(el.className)?.[1];
    return `${modifier} ${el.style.flexGrow}`;
  });
}

describe('AssignmentList TSR submissions', () => {
  it("shows the latest TSR's totals once, in the header", () => {
    render(
      <AssignmentList
        assignments={[row({ title: 'TSR 1', dueDatetime: '2026-10-05 23:59', tsrStats: stats(21, 11, 9, 101, 84) }), latest]}
      />,
    );
    expect(screen.getAllByText('TSRs: 22 teams · 103 students')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'About the TSR totals' })).toBeInTheDocument();
  });

  it('prints complete and partial teams and the students who submitted, and labels the bar with every total', () => {
    render(<AssignmentList assignments={[row({ title: 'TSR 5', tsrStats: stats(22, 11, 10, 103, 88) }), latest]} />);
    const cell = cellOf('TSR 5');
    expect(cell).toHaveTextContent('11 complete');
    expect(cell).toHaveTextContent('10 partial');
    expect(cell).not.toHaveTextContent('of 22 teams');
    expect(cell).toHaveTextContent('88 students (85%)');
    const bar = screen.getByRole('img', {
      name: '11 of 22 teams complete, 10 partial, 1 with no submissions; 88 of 103 students submitted',
    });
    expect(cell).toContainElement(bar);
    expect(segments(cell)).toEqual(['complete 11', 'partial 10', 'none 1']);
    cell.querySelectorAll('.tsr-submissions__swatch').forEach((swatch) => {
      expect(swatch).toHaveAttribute('aria-hidden', 'true');
    });
  });

  it('gives a row its own totals where they differ from the header', () => {
    render(
      <AssignmentList
        assignments={[
          row({ title: 'TSR 1', dueDatetime: '2026-10-05 23:59', tsrStats: stats(21, 11, 9, 101, 84) }),
          row({ title: 'TSR 2', dueDatetime: '2026-10-12 23:59', tsrStats: stats(22, 10, 11, 102, 80) }),
          latest,
        ]}
      />,
    );
    const first = cellOf('TSR 1');
    expect(first).toHaveTextContent('of 21 teams');
    expect(first).toHaveTextContent('84 of 101 students (83%)');
    const second = cellOf('TSR 2');
    expect(second).not.toHaveTextContent('of 22 teams');
    expect(second).toHaveTextContent('80 of 102 students (78%)');
  });

  it('draws one solid segment when every team is complete', () => {
    render(<AssignmentList assignments={[row({ title: 'TSR 3', tsrStats: stats(22, 22, 0, 103, 103) }), latest]} />);
    expect(segments(cellOf('TSR 3'))).toEqual(['complete 22']);
  });

  it('says No submissions yet over a grey bar, and — without teams or stats', () => {
    render(
      <AssignmentList
        assignments={[
          row({ title: 'TSR 9', tsrStats: stats(22, 0, 0, 103, 0) }),
          row({ title: 'TSR 10', tsrStats: stats(0, 0, 0, 0, 0) }),
          row({ title: 'TSR 11' }),
          latest,
        ]}
      />,
    );
    const empty = cellOf('TSR 9');
    expect(empty).toHaveTextContent('No submissions yet');
    expect(segments(empty)).toEqual(['none 22']);
    expect(empty.querySelector('.tsr-submissions__students')).toBeNull();
    expect(cellOf('TSR 10')).toHaveTextContent(/^—$/);
    expect(cellOf('TSR 11')).toHaveTextContent(/^—$/);
  });

  it('leaves the header line out when no TSR counts a team', () => {
    render(<AssignmentList assignments={[row({ title: 'TSR 10', tsrStats: stats(0, 0, 0, 0, 0) }), row({ title: 'TSR 11' })]} />);
    expect(screen.queryByText(/^TSRs:/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'About the TSR totals' })).toBeNull();
  });

  it('keeps feedback rows as they were', () => {
    render(<AssignmentList assignments={[row({ title: 'Feedback', assignmentType: 'feedback', submitted: 3, total: 10 }), latest]} />);
    const cell = cellOf('Feedback');
    expect(cell).toHaveTextContent('3/10');
    expect(cell).toHaveTextContent('(30%)');
    expect(cell.querySelector<HTMLElement>('.submissions__bar-fill')?.style.width).toBe('30%');
    expect(cell.querySelector('.tsr-submissions')).toBeNull();
  });

  it('wraps the counts rather than overflowing a narrow card', () => {
    render(<AssignmentList assignments={[latest]} />);
    expect(cssRules('.tsr-submissions__counts').map((r) => r.getPropertyValue('flex-wrap'))).toContain('wrap');
  });
});

describe('AssignmentList opening a row', () => {
  const answered = row({ title: 'TSR 3', hasTsrResponses: true, tsrStats: stats(22, 11, 10, 103, 88) });
  const feedback = row({ title: 'Feedback 1', assignmentType: 'feedback', hasFeedbackResponses: true, submitted: 3, total: 10 });

  it("opens a TSR's responses from its title button, not from the rest of the row", () => {
    const onViewTsr = vi.fn();
    const onEdit = vi.fn();
    render(<AssignmentList assignments={[answered]} onViewTsr={onViewTsr} onEdit={onEdit} />);

    fireEvent.click(cellOf('TSR 3'));
    fireEvent.click(screen.getByText('Oct 12, 2026'));
    expect(onViewTsr).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'TSR 3' }));
    expect(onViewTsr).toHaveBeenCalledWith(answered);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledWith(answered);
    expect(onViewTsr).toHaveBeenCalledTimes(1);
  });

  it("opens a feedback form's responses from its title button", () => {
    const onViewFeedback = vi.fn();
    render(<AssignmentList assignments={[feedback]} onViewFeedback={onViewFeedback} />);

    fireEvent.click(cellOf('Feedback 1'));
    expect(onViewFeedback).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Feedback 1' }));
    expect(onViewFeedback).toHaveBeenCalledWith(feedback);
  });
});
