import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import StudentAssignmentsTable, { type StudentAssignment } from '../StudentAssignmentsTable';

function assignment(overrides: Partial<StudentAssignment>): StudentAssignment {
  return {
    id: overrides.name ?? 'a',
    name: 'TSR 1',
    dueDate: 'Oct 12, 2026',
    dueDateIso: '2026-10-12',
    projectName: 'Trailhead',
    status: 'not_started',
    action: 'start',
    type: 'tsrs',
    ...overrides,
  };
}

const open = assignment({ name: 'TSR 2', dueDateIso: '2026-10-19' });
const submitted = assignment({ name: 'TSR 1', status: 'submitted', action: 'edit_submission' });
const closed = assignment({ name: 'Interest form', dueDateIso: '2026-10-01', action: 'closed', type: 'interest_form' });

const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;

describe('StudentAssignmentsTable', () => {
  it("opens a row's form from the button in its first cell, not from the rest of the row", () => {
    const onStart = vi.fn();
    render(<StudentAssignmentsTable assignments={[open]} onStart={onStart} />);
    const row = rowOf('TSR 2');

    fireEvent.click(within(row).getByText('Trailhead'));
    fireEvent.click(within(row).getByText('Not started'));
    expect(onStart).not.toHaveBeenCalled();

    const button = within(row).getByRole('button', { name: 'TSR 2' });
    expect(row.querySelector('td')).toContainElement(button);
    fireEvent.click(button);
    expect(onStart).toHaveBeenCalledWith(open);
  });

  it('opens a submitted form for editing from its name and from Edit', () => {
    const onEditSubmission = vi.fn();
    render(<StudentAssignmentsTable assignments={[submitted]} onEditSubmission={onEditSubmission} />);
    const row = rowOf('TSR 1');

    fireEvent.click(within(row).getByRole('button', { name: 'TSR 1' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
    expect(onEditSubmission).toHaveBeenCalledTimes(2);
    expect(onEditSubmission).toHaveBeenCalledWith(submitted);
  });

  it('gives a closed row no button to open it', () => {
    const onStart = vi.fn();
    render(<StudentAssignmentsTable assignments={[closed]} onStart={onStart} />);
    const row = rowOf('Interest form');

    expect(within(row).queryByRole('button', { name: 'Interest form' })).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Closed' })).toBeDisabled();
    fireEvent.click(row);
    expect(onStart).not.toHaveBeenCalled();
  });

  it.each([
    ['join_team', 'Join a team first'],
    ['students_only', 'Students only'],
  ] as const)('says why a %s row cannot be opened, and gives it no button to open it', (action, label) => {
    const onStart = vi.fn();
    render(<StudentAssignmentsTable assignments={[assignment({ action })]} onStart={onStart} />);
    const row = rowOf('TSR 1');

    expect(within(row).getByRole('button', { name: label })).toBeDisabled();
    expect(within(row.querySelector('td') as HTMLElement).queryByRole('button')).not.toBeInTheDocument();
    fireEvent.click(row);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('keeps that reason on phones, where the other actions are hidden', () => {
    render(<StudentAssignmentsTable assignments={[assignment({ action: 'join_team' }), closed]} />);
    expect(rowOf('TSR 1')).toHaveClass('student-assignments__row--blocked');
    expect(rowOf('Interest form')).not.toHaveClass('student-assignments__row--blocked');
    const actions = (row: string) =>
      cssRules(`.student-assignments__table tbody ${row} td:nth-child(5)`, 'max-width: 768px').map((r) => r.display);
    expect(actions('tr')).toEqual(['none']);
    expect(actions('tr.student-assignments__row--blocked')).toEqual(['block']);
  });

  it("shows each row's status as its Badge", () => {
    render(<StudentAssignmentsTable assignments={[open, submitted]} />);

    expect(within(rowOf('TSR 2')).getByText('Not started')).toHaveClass('gt-badge');
    expect(within(rowOf('TSR 1')).getByText('Submitted')).toHaveClass('gt-badge');
  });
});
