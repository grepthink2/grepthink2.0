/**
 * The Roster page lists the class's TAs apart from its students, and a manually added row has a
 * Delete action of its own.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRosterStudent } from '@/lib/api';

const CLASS = vi.hoisted(() => ({
  id: 'c1',
  name: 'CSE 115C',
  course_code: 'ABC123',
  created_by: 'me',
  created_at: '2026-01-01',
}));
const viewer = vi.hoisted(() => ({ role: 'instructor' as 'instructor' | 'student' }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: CLASS }),
  useSelectedClassRole: () => viewer.role,
}));
vi.mock('@/lib/api', async () => {
  const { ApiError } = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ApiError, api: { getClassRoster: vi.fn(), deleteManualRosterEntry: vi.fn() } };
});
// Charts are not what is under test, and recharts needs a layout engine.
vi.mock('@features/app/components/Roster/PieCharts', () => ({ default: () => null }));

import { api } from '@/lib/api';
import Roster from '../Roster';

const ADA: ApiRosterStudent = {
  id: 's1',
  name: 'Ada Lovelace',
  email: 'ada@ucsc.edu',
  class_status: 'enrolled',
  grepthink_status: 'registered',
  enrollment_role: 'student',
  projects: ['Trailhead'],
};
const BEN: ApiRosterStudent = {
  id: 's2',
  name: 'Ben Okafor',
  email: 'bokafor@ucsc.edu',
  class_status: 'not_on_roster',
  grepthink_status: 'registered',
  enrollment_role: 'student',
  projects: [],
};
// A TA is enrolled, so always registered, and rarely on the registrar's list.
const TARA: ApiRosterStudent = {
  id: 't1',
  name: 'Tara Singh',
  email: 'tsingh@ucsc.edu',
  class_status: 'not_on_roster',
  grepthink_status: 'registered',
  enrollment_role: 'ta',
  projects: [],
};

const studentsTable = () => screen.getByRole('table', { name: 'Students' });
const tasTable = () => screen.queryByRole('table', { name: 'TAs' });

async function openRoster() {
  const user = userEvent.setup();
  render(<Roster />, { wrapper: MemoryRouter });
  await screen.findByRole('table', { name: 'Students' });
  return user;
}

describe('Roster — the TA list', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    viewer.role = 'instructor';
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [ADA, BEN, TARA], uploaded_at: null });
  });

  it('lists TAs apart from the students, without a course status', async () => {
    await openRoster();

    expect(within(studentsTable()).queryByText('Tara Singh')).not.toBeInTheDocument();
    const tas = tasTable()!;
    expect(within(tas).getByText('Tara Singh')).toBeInTheDocument();
    expect(within(tas).queryByRole('columnheader', { name: /Course Status/ })).not.toBeInTheDocument();
    expect(within(tas).queryByText('Not on Roster')).not.toBeInTheDocument();
    expect(within(tas).getByRole('columnheader', { name: /GrepThink Status/ })).toBeInTheDocument();
    expect(within(tas).getByText('Registered')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'TAs' })).toBeInTheDocument();
  });

  it('keeps TAs out of a filtered student list, and shows the TA list under All Students only', async () => {
    const user = await openRoster();

    await user.click(screen.getByRole('button', { name: 'All Students' }));
    await user.click(screen.getByRole('button', { name: 'Not On Roster' }));

    expect(within(studentsTable()).getByText('Ben Okafor')).toBeInTheDocument();
    expect(within(studentsTable()).queryByText('Tara Singh')).not.toBeInTheDocument();
    expect(tasTable()).not.toBeInTheDocument();
  });

  it('searches the students only: the TA list always shows in full', async () => {
    const user = await openRoster();
    const search = screen.getByRole('textbox', { name: 'Search students by name or email' });
    expect(search).toHaveAttribute('placeholder', 'Search students…');

    await user.type(search, 'ada');
    expect(within(studentsTable()).getByText('Ada Lovelace')).toBeInTheDocument();
    expect(within(studentsTable()).queryByText('Ben Okafor')).not.toBeInTheDocument();
    expect(within(tasTable()!).getByText('Tara Singh')).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'singh');
    expect(screen.queryByRole('table', { name: 'Students' })).not.toBeInTheDocument();
    expect(within(tasTable()!).getByText('Tara Singh')).toBeInTheDocument();
  });

  it('lists TAs apart in the read-only roster too', async () => {
    viewer.role = 'student';
    await openRoster();

    expect(within(studentsTable()).queryByText('Tara Singh')).not.toBeInTheDocument();
    expect(within(tasTable()!).getByText('Tara Singh')).toBeInTheDocument();
    expect(within(tasTable()!).queryByRole('columnheader', { name: /Course Status/ })).not.toBeInTheDocument();
  });

  it('gives a student no way to change the roster', async () => {
    viewer.role = 'student';
    await openRoster();

    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Invite|Remove|Delete|Add|Upload/, hidden: true })).not.toBeInTheDocument();
  });
});

// A row the instructor added by hand, not on the registrar's list and not yet signed up.
const MIA: ApiRosterStudent = {
  id: 'm1',
  name: 'Mia Chen',
  email: 'mchen@ucsc.edu',
  class_status: 'manual',
  grepthink_status: 'not_registered',
  enrollment_role: 'student',
  projects: [],
  roster_entry_id: 'entry-1',
};

describe('Roster — deleting a manually added row', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    viewer.role = 'instructor';
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [ADA, MIA], uploaded_at: null });
    vi.mocked(api.deleteManualRosterEntry).mockResolvedValue({ message: 'ok', entry_id: 'entry-1' });
  });
  afterEach(() => vi.restoreAllMocks());

  const deleteMia = () => within(studentsTable()).getByRole('button', { name: 'Delete Mia Chen from the roster' });

  it('shows a Delete button on the manual row only, on its own line under Invite', async () => {
    await openRoster();

    const miaRow = within(studentsTable()).getByText('Mia Chen').closest('tr')!;
    const del = within(miaRow).getByRole('button', { name: 'Delete Mia Chen from the roster' });
    const invite = within(miaRow).getByRole('button', { name: /Invite/ });
    // Stacked in a block of its own, so the Actions column stays one button wide.
    expect(del.parentElement!.tagName).toBe('DIV');
    expect(del.parentElement!.contains(invite)).toBe(false);
    expect(del.closest('td')).toBe(invite.closest('td'));
    const adaRow = within(studentsTable()).getByText('Ada Lovelace').closest('tr')!;
    expect(within(adaRow).queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();
    // The phone card, hidden at this width, carries the same button.
    expect(screen.getAllByRole('button', { name: 'Delete Mia Chen from the roster', hidden: true })).toHaveLength(2);
  });

  it('deletes the row from the keyboard, after the confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = await openRoster();

    deleteMia().focus();
    await user.keyboard('{Enter}');

    expect(confirm).toHaveBeenCalledWith('Delete Mia Chen from the roster? This cannot be undone.');
    await waitFor(() => expect(api.deleteManualRosterEntry).toHaveBeenCalledWith('c1', 'entry-1'));
  });

  it('deletes nothing when the confirm is declined', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = await openRoster();

    await user.click(deleteMia());

    expect(api.deleteManualRosterEntry).not.toHaveBeenCalled();
  });
});
