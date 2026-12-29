/**
 * The Roster page has a tab for the class's students and one for its TAs, and a manually added row has
 * a Delete action of its own.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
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
  ta_projects: ['Beacon', 'Trailhead'],
};
const ta = (id: string, name: string, ta_projects?: string[]): ApiRosterStudent => ({
  ...TARA, id, name, email: `${id}@ucsc.edu`, ta_projects,
});

const studentsTable = () => screen.getByRole('table', { name: 'Students' });
const tasTable = () => screen.getByRole('table', { name: 'TAs' });
const tab = (name: RegExp) => screen.getByRole('tab', { name });
const taNames = () => within(tasTable()).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('link')[0].textContent);

async function openRoster() {
  const user = userEvent.setup();
  render(<Roster />, { wrapper: MemoryRouter });
  await screen.findByRole('table', { name: 'Students' });
  return user;
}

/** Opens the page on its TAs. */
async function openTas() {
  const user = await openRoster();
  await user.click(tab(/^TAs/));
  return user;
}

describe('Roster — the Students and TAs tabs', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    viewer.role = 'instructor';
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [ADA, BEN, TARA], uploaded_at: null });
  });

  it('opens on the students, with a count on each tab, and shows one list at a time', async () => {
    const user = await openRoster();

    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Students 22 students', 'TAs 11 TA']);
    expect(tab(/^Students/)).toHaveAttribute('aria-selected', 'true');
    expect(within(studentsTable()).queryByText('Tara Singh')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'TAs' })).not.toBeInTheDocument();

    await user.click(tab(/^TAs/));
    expect(screen.queryByRole('table', { name: 'Students' })).not.toBeInTheDocument();
    const panel = screen.getByRole('tabpanel', { name: /^TAs/ });
    const tas = within(panel).getByRole('table', { name: 'TAs' });
    expect(within(tas).getByText('Tara Singh')).toBeInTheDocument();
    expect(within(tas).queryByRole('columnheader', { name: /Course Status/ })).not.toBeInTheDocument();
    expect(within(tas).queryByText('Not on Roster')).not.toBeInTheDocument();
    expect(within(tas).getByText('Registered')).toBeInTheDocument();
  });

  it('keeps the status filter, Invite All and Add Student to the Students tab', async () => {
    const user = await openRoster();
    const studentsOnly = () => screen.queryAllByRole('button', { name: /^Status filter|^Invite All|^Add Student/ });
    expect(studentsOnly()).toHaveLength(3);

    await user.click(tab(/^TAs/));
    expect(studentsOnly()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload Roster' })).toBeInTheDocument();
  });

  it('filters the students by status, and leaves the TAs and the tab counts alone', async () => {
    const user = await openRoster();

    await user.click(screen.getByRole('button', { name: 'Status filter: All Students' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Not On Roster' }));
    expect(within(studentsTable()).getByText('Ben Okafor')).toBeInTheDocument();
    expect(within(studentsTable()).queryByText('Ada Lovelace')).not.toBeInTheDocument();
    expect(within(studentsTable()).queryByText('Tara Singh')).not.toBeInTheDocument();
    expect(tab(/^Students/)).toHaveAccessibleName('Students 2 students');

    await user.click(tab(/^TAs/));
    expect(taNames()).toEqual(['Tara Singh']);
  });

  it('searches the open tab, and names it in the field', async () => {
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [ADA, BEN, TARA, ta('t2', 'Theo Park')], uploaded_at: null });
    const user = await openRoster();
    const search = screen.getByRole('searchbox', { name: 'Search students by name or email' });
    expect(search).toHaveAttribute('placeholder', 'Search students…');
    await user.type(search, 'ada');
    expect(within(studentsTable()).getByText('Ada Lovelace')).toBeInTheDocument();
    expect(within(studentsTable()).queryByText('Ben Okafor')).not.toBeInTheDocument();

    await user.click(tab(/^TAs/));
    const taSearch = screen.getByRole('searchbox', { name: 'Search TAs by name or email' });
    expect(taSearch).toHaveAttribute('placeholder', 'Search TAs…');
    const panel = screen.getByRole('tabpanel');
    // Once in the table's place and once in the phone cards', which are hidden at this width.
    expect(within(panel).getAllByText('No TAs match the search.')).toHaveLength(2);
    await user.clear(taSearch);
    await user.type(taSearch, 'theo');
    expect(taNames()).toEqual(['Theo Park']);
    expect(tab(/^TAs/)).toHaveAccessibleName('TAs 2 TAs');
  });

  it('says so when the class has no TAs', async () => {
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [ADA], uploaded_at: null });
    await openTas();

    expect(screen.getByRole('heading', { name: 'No TAs yet' })).toBeInTheDocument();
    expect(screen.getAllByText(/TA Management/)[0]).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows a failed read in either tab, without counts', async () => {
    vi.mocked(api.getClassRoster).mockRejectedValue(new Error('No connection'));
    const user = userEvent.setup();
    render(<Roster />, { wrapper: MemoryRouter });
    expect(await within(screen.getByRole('tabpanel')).findByText('Error: No connection')).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Students', 'TAs']);

    await user.click(tab(/^TAs/));
    expect(within(screen.getByRole('tabpanel')).getByText('Error: No connection')).toBeInTheDocument();
    expect(screen.queryByText('No TAs yet')).not.toBeInTheDocument();
  });

  it('gives a student both tabs and no way to change the roster', async () => {
    viewer.role = 'student';
    const user = await openRoster();
    const actions = () => screen.queryAllByRole('button', { name: /Invite|Remove|Delete|Add|Upload|Timeline/, hidden: true });
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
    expect(actions()).toHaveLength(0);

    await user.click(tab(/^TAs/));
    expect(taNames()).toEqual(['Tara Singh']);
    expect(within(tasTable()).getByRole('button', { name: '2 projects' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
    expect(actions()).toHaveLength(0);
  });

  it('does not send a student to TA Management when the class has no TAs', async () => {
    viewer.role = 'student';
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [ADA], uploaded_at: null });
    await openTas();

    expect(screen.getByRole('heading', { name: 'No TAs yet' })).toBeInTheDocument();
    expect(screen.queryByText(/TA Management/)).not.toBeInTheDocument();
  });
});

describe("Roster — a TA's projects", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    viewer.role = 'instructor';
  });

  it('counts the teams a TA meets, and lists them on hover and on keyboard focus', async () => {
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [ADA, TARA, ta('t2', 'Theo Park', ['Lantern'])], uploaded_at: null });
    const user = await openTas();

    const count = within(tasTable()).getByRole('button', { name: '2 projects' });
    expect(count).toHaveTextContent('2');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    await user.hover(count);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Beacon, Trailhead');
    await user.unhover(count);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    act(() => within(tasTable()).getByRole('button', { name: '1 project' }).focus());
    expect(screen.getByRole('tooltip')).toHaveTextContent('Lantern');
  });

  it('shows a dash for a TA without a team, even one who is a member of a team', async () => {
    vi.mocked(api.getClassRoster).mockResolvedValue({
      students: [ADA, { ...ta('t2', 'Theo Park'), projects: ['Lantern'] }],
      uploaded_at: null,
    });
    await openTas();

    expect(within(tasTable()).getByText('—')).toBeInTheDocument();
    expect(within(tasTable()).queryByText('Lantern')).not.toBeInTheDocument();
  });

  it('sorts by the number, not by its digits or the names', async () => {
    const many = Array.from({ length: 10 }, (_, i) => `Team ${i}`);
    vi.mocked(api.getClassRoster).mockResolvedValue({
      students: [ADA, ta('t1', 'Ann', many), ta('t2', 'Bo', ['Zeta', 'Zulu']), ta('t3', 'Cy', [])],
      uploaded_at: null,
    });
    const user = await openTas();
    const sort = within(tasTable()).getByRole('button', { name: /^Projects/ });

    await user.click(sort);
    expect(taNames()).toEqual(['Cy', 'Bo', 'Ann']);
    await user.click(sort);
    expect(taNames()).toEqual(['Ann', 'Bo', 'Cy']);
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
    const user = await openRoster();

    deleteMia().focus();
    await user.keyboard('{Enter}');

    const question = screen.getByRole('alertdialog', { name: 'Delete Mia Chen from the roster?' });
    // Cancel has focus first, so the Enter that asked cannot answer.
    await waitFor(() => expect(within(question).getByRole('button', { name: 'Cancel' })).toHaveFocus());
    await user.tab();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.deleteManualRosterEntry).toHaveBeenCalledWith('c1', 'entry-1'));
  });

  it('deletes nothing when the confirm is declined', async () => {
    const user = await openRoster();

    await user.click(deleteMia());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(api.deleteManualRosterEntry).not.toHaveBeenCalled();
  });
});
