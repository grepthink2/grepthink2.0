import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import AssignmentEditorModal from '../AssignmentEditorModal';
import type { Assignment } from '../AssignmentList';

const TSR_1: Assignment = {
  id: 'assignment-1',
  title: 'Team Status Report 1',
  dueDate: 'Oct 12, 2026',
  openDate: '2026-10-05 00:00',
  dueDatetime: '2026-10-12 23:59',
  submitted: 0,
  total: 4,
  status: 'active',
};
const TSR_2: Assignment = { ...TSR_1, id: 'assignment-2', title: 'Team Status Report 2' };

describe('AssignmentEditorModal', () => {
  it('enables Save and Cancel for the next assignment opened after a delete', async () => {
    const user = userEvent.setup();
    let finishDelete: () => void = () => {};
    const onDelete = vi.fn(() => new Promise<void>((resolve) => (finishDelete = resolve)));
    const editor = (assignment: Assignment | null) => (
      <AssignmentEditorModal assignment={assignment} onClose={() => {}} onDelete={onDelete} />
    );

    // Modules loads the editor through lazyModal, which keeps it mounted
    // between opens, so each step rerenders the same instance.
    const { rerender } = render(editor(TSR_1));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(onDelete).toHaveBeenCalledWith('assignment-1');

    // The delete succeeds, and Modules closes the editor by clearing the assignment.
    await act(async () => finishDelete());
    rerender(editor(null));

    rerender(editor(TSR_2));
    const nameInput = screen.getByLabelText('Assignment Name');
    expect(nameInput).toHaveValue('Team Status Report 2');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();

    // Save also waits for an edit.
    await user.clear(nameInput);
    await user.type(nameInput, 'Team Status Report 2 (revised)');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });
});

describe('AssignmentEditorModal — after the deadline', () => {
  const PAST: Assignment = {
    ...TSR_1,
    dueAt: '2026-10-13T07:00:00+00:00',
    acceptUntil: null,
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  it('offers a late-submission window instead of a movable due date, and saves it', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z'), shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onSave = vi.fn(() => Promise.resolve());
    render(<AssignmentEditorModal assignment={PAST} onClose={() => {}} onSave={onSave} />);

    expect(screen.getByText(/the deadline has passed/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Due Date & Time')).toBeDisabled();
    // The backend refuses an unpublish after the deadline, so Draft is not offered.
    expect(screen.getByRole('radio', { name: 'Draft' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Draft' })).toHaveAccessibleDescription(
      'A closed assignment can no longer be unpublished; delete it instead',
    );
    // No window is saved yet, so there is nothing to remove.
    expect(screen.queryByRole('button', { name: 'Remove late window' })).not.toBeInTheDocument();

    // The picker is a calendar popover, not a text box: open it, pick the day, then set the
    // time in its time box (which starts at 08:00).
    await user.click(screen.getByLabelText('Accept late submissions until'));
    await user.click(screen.getByRole('button', { name: /October 22nd, 2026/ }));
    fireEvent.change(screen.getByDisplayValue('08:00'), { target: { value: '23:59' } });
    await user.click(screen.getByRole('button', { name: 'Save' }));

    // The frozen due date and the status go back exactly as loaded: the backend refuses a moved due
    // date or an unpublish once the deadline has passed. 'published' is the editor's value for any
    // non-draft assignment.
    expect(onSave).toHaveBeenCalledWith(
      'assignment-1',
      expect.objectContaining({ acceptUntil: '2026-10-22 23:59', dueDate: PAST.dueDatetime, status: 'published' }),
    );
  });

  it('removes a saved late window', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z'), shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onSave = vi.fn(() => Promise.resolve());
    render(
      <AssignmentEditorModal
        assignment={{ ...PAST, acceptUntil: '2026-10-22T06:59:00+00:00' }}
        onClose={() => {}}
        onSave={onSave}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Remove late window' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith('assignment-1', expect.objectContaining({ acceptUntil: null }));
  });

  it('keeps the open date from passing a frozen due date', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z'), shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onSave = vi.fn(() => Promise.resolve());
    render(<AssignmentEditorModal assignment={PAST} onClose={() => {}} onSave={onSave} />);

    // The open date's calendar starts on its own month, October 2026: move it past the Oct 12 due date.
    await user.click(screen.getByLabelText('Open Date & Time'));
    await user.click(screen.getByRole('button', { name: /October 15th, 2026/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Due date must be on or after open date')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('never freezes a draft, even past its due date', () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z') });
    render(<AssignmentEditorModal assignment={{ ...PAST, status: 'draft' }} onClose={() => {}} />);

    expect(screen.queryByText(/the deadline has passed/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Due Date & Time')).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'Draft' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Remove late window' })).not.toBeInTheDocument();
  });

  it('refuses an incomplete late-submission date & time', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z'), shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onSave = vi.fn(() => Promise.resolve());
    render(<AssignmentEditorModal assignment={PAST} onClose={() => {}} onSave={onSave} />);

    // Clearing the time box after picking the day leaves "2026-10-22 " in the field.
    await user.click(screen.getByLabelText('Accept late submissions until'));
    await user.click(screen.getByRole('button', { name: /October 22nd, 2026/ }));
    fireEvent.change(screen.getByDisplayValue('08:00'), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Late-submission date & time is incomplete')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('leaves an unchanged late window out of the save', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z'), shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onSave = vi.fn<(id: string, data: { acceptUntil?: string | null }) => Promise<void>>(() =>
      Promise.resolve(),
    );
    render(
      <AssignmentEditorModal
        assignment={{ ...PAST, acceptUntil: '2026-10-22T06:59:00+00:00' }}
        onClose={() => {}}
        onSave={onSave}
      />,
    );

    const nameInput = screen.getByLabelText('Assignment Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Team Status Report 1 (late)');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    // An untouched saved window is never re-sent, so its seconds survive and the backend writes nothing.
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.lastCall?.[1].acceptUntil).toBeUndefined();
  });

  it('keeps the due date editable before the deadline', () => {
    vi.useFakeTimers({ now: new Date('2026-10-10T12:00:00Z') });
    render(<AssignmentEditorModal assignment={PAST} onClose={() => {}} />);
    expect(screen.queryByText(/the deadline has passed/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Due Date & Time')).toBeEnabled();
  });
});

describe('AssignmentEditorModal — what moves', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => {
    motion.restore();
    vi.useRealTimers();
  });
  const drawer = () => screen.queryByRole('dialog', { hidden: true });

  it('goes on naming a deleted assignment until it has left', async () => {
    const editor = (assignment: Assignment | null) => (
      <AssignmentEditorModal assignment={assignment} onClose={() => {}} onDelete={() => {}} />
    );
    const { rerender } = render(editor(TSR_1));
    rerender(editor(null));
    expect(drawer()).toHaveAttribute('inert');
    expect(drawer()).toHaveTextContent('Update the details for Team Status Report 1');
    expect(screen.getByLabelText('Assignment Name')).toHaveValue('Team Status Report 1');
    await motion.finish();
    expect(drawer()).not.toBeInTheDocument();
  });

  it('opens the late window when the deadline passes, and leaves focus in the field being typed in', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-13T06:59:45Z'), shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<AssignmentEditorModal assignment={{ ...TSR_1, dueAt: '2026-10-13T07:00:00+00:00' }} onClose={() => {}} />);
    await user.type(screen.getByLabelText('Assignment Name'), ' b');
    expect(screen.queryByText(/the deadline has passed/i)).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByText(/the deadline has passed/i).closest('.gt-fold')).toHaveAttribute('data-folding');
    expect(screen.getByLabelText('Assignment Name')).toHaveFocus();
    expect(screen.getByLabelText('Assignment Name')).toHaveValue('Team Status Report 1 b');
  });

  it('moves focus to the date before "Remove late window" goes', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z'), shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <AssignmentEditorModal
        assignment={{ ...TSR_1, dueAt: '2026-10-13T07:00:00+00:00', acceptUntil: '2026-10-22T06:59:00+00:00' }}
        onClose={() => {}}
      />,
    );
    const remove = screen.getByRole('button', { name: 'Remove late window' });
    await user.click(remove);
    expect(screen.getByLabelText('Accept late submissions until')).toHaveFocus();
    expect(remove.closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(remove).not.toBeInTheDocument();
  });

  it('asks before a delete with focus on the way out, and gives it back; Esc closes the question alone', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<AssignmentEditorModal assignment={TSR_1} onClose={onClose} onDelete={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes an open calendar first on Esc, then the drawer', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<AssignmentEditorModal assignment={TSR_1} onClose={onClose} />);
    await user.click(screen.getByLabelText('Open Date & Time'));
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Open Date & Time')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows why a delete failed, brings it into view and gives focus back', async () => {
    const user = userEvent.setup();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    render(
      <AssignmentEditorModal assignment={TSR_1} onClose={() => {}} onDelete={() => Promise.reject(new Error('No answer'))} />,
    );
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No answer');
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
    await motion.finish();
    expect(scrolled.mock.contexts).toContain(screen.getByRole('alert'));
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });
});

describe('AssignmentEditorModal, a custom assignment', () => {
  const CUSTOM: Assignment = { ...TSR_1, id: 'cf', title: 'Sponsor check-in', status: 'draft', assignmentType: 'custom' };
  const editor = (status: 'none' | 'draft' | 'published') => (
    <MemoryRouter>
      <AssignmentEditorModal assignment={{ ...CUSTOM, form: { status, hasChanges: false, byTeam: false } }} onClose={() => {}} />
    </MemoryRouter>
  );

  it.each(['none', 'draft'] as const)('cannot be published while its form is %s: it says so, and leads to the form', (status) => {
    render(editor(status));
    const published = screen.getByRole('radio', { name: 'Published' });
    expect(published).toBeDisabled();
    expect(published).toHaveAccessibleDescription('Publish the form first');
    expect(screen.getByRole('link', { name: 'Go to the form' })).toHaveAttribute('href', '/app/forms/assignment/cf');
  });

  it('can be published once its form is', () => {
    render(editor('published'));
    expect(screen.getByRole('radio', { name: 'Published' })).toBeEnabled();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
