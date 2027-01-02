/**
 * A class whose roster names two sections or more: its instructor and TAs see who is in which, and can look at one
 * section at a time. Nobody else sees sections, and a class of one section looks as it always did.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRosterStudent } from '@/lib/api';
import { cssRules } from '@/test/cssRules';

const state = vi.hoisted(() => ({
  classId: 'c1',
  role: 'instructor' as 'instructor' | 'ta' | 'student',
}));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: { id: state.classId, name: 'CSE 115A', created_by: 'me', created_at: '' } }),
  useSelectedClassRole: () => state.role,
}));
vi.mock('@/lib/api', async () => {
  const { ApiError } = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ApiError, api: { getClassRoster: vi.fn(), removeStudentFromClass: vi.fn() } };
});

import { api } from '@/lib/api';
import Roster from '../Roster';

type Sections = NonNullable<ApiRosterStudent['sections']>;
const enrolled = (name: string): Sections[number] => ({ name, status: 'enrolled' });
const waitlisted = (name: string): Sections[number] => ({ name, status: 'waitlisted' });

const person = (name: string, sections: Sections, rest: Partial<ApiRosterStudent> = {}): ApiRosterStudent => ({
  id: name,
  name,
  email: `${name.split(' ')[0].toLowerCase()}@example.edu`,
  class_status: 'enrolled',
  grepthink_status: 'registered',
  enrollment_role: 'student',
  projects: [],
  sections,
  ...rest,
});
const ANN = person('Ann Bell', [enrolled('01')]);
const WU = person('Wu Chen', [waitlisted('01'), enrolled('02')]);
const CY = person('Cy Dale', [enrolled('02')]);
const DI = person('Di Eng', [waitlisted('02')], { class_status: 'waitlisted' });
const TA = person('Tara Singh', [], { class_status: 'not_on_roster', enrollment_role: 'ta' });
const BY_HAND = person('Hana Ives', [], { class_status: 'manual', roster_entry_id: 'entry-1' });
const NOT_LISTED = person('Noor Jain', [], { class_status: 'not_on_roster' });
const TWO_SECTIONS = [ANN, WU, CY, DI, TA];

const table = () => screen.getByRole('table', { name: 'Students' });
const headers = () => within(table()).getAllByRole('columnheader').map((th) => th.textContent);
const rows = () => within(table()).getAllByRole('row').slice(1);
const names = () => rows().map((row) => within(row).getAllByRole('cell')[0].textContent);
/** Someone's cells after their name and email: their sections first, when those show. */
const cellsOf = (name: string) =>
  within(rows().find((row) => row.textContent?.includes(name))!).getAllByRole('cell').slice(2).map((cell) => cell.textContent);
const sectionFilter = () => screen.queryByRole('button', { name: /^Section filter/ });

async function openRoster(students: ApiRosterStudent[] = TWO_SECTIONS) {
  vi.mocked(api.getClassRoster).mockResolvedValue({ students, uploaded_at: null });
  const user = userEvent.setup();
  const view = render(<Roster />, { wrapper: MemoryRouter });
  await screen.findByRole('table', { name: 'Students' });
  const choose = async (filter: 'Section' | 'Status', option: string) => {
    await user.click(screen.getByRole('button', { name: new RegExp(`^${filter} filter`) }));
    await user.click(screen.getByRole('menuitemradio', { name: option }));
  };
  const openClass = async (id: string) => {
    state.classId = id;
    view.rerender(<Roster />);
    await screen.findByRole('table', { name: 'Students' });
  };
  return { user, choose, openClass, container: view.container };
}

beforeEach(() => {
  vi.resetAllMocks();
  state.classId = 'c1';
  state.role = 'instructor';
});

describe('Roster — a class with sections', () => {
  it('has a Section column after Email, and a filter with each section', async () => {
    const { user, container } = await openRoster();
    expect(headers().slice(0, 4)).toEqual(['Name', 'Email', 'Section', 'Course Status']);
    expect(cellsOf('Ann Bell')[0]).toBe('01');
    expect(cellsOf('Wu Chen').slice(0, 2)).toEqual(['01, 02', 'Enrolled']);
    const cards = [...container.querySelectorAll<HTMLElement>('.roster-list__mobile-card')];
    const card = (name: string) => within(cards.find((c) => c.textContent?.includes(name))!);
    expect(card('Ann Bell').getByText('Section 01')).toBeInTheDocument();
    expect(card('Wu Chen').getByText('Sections 01, 02')).toBeInTheDocument();

    await user.click(sectionFilter()!);
    expect(screen.getAllByRole('menuitemradio').map((option) => option.textContent)).toEqual(['All Sections', 'Section 01', 'Section 02']);
  });

  it('sorts by section', async () => {
    const { user } = await openRoster([CY, WU, ANN, BY_HAND]);
    await user.click(within(table()).getByRole('button', { name: /Section/ }));
    expect(names()).toEqual(['Hana Ives', 'Ann Bell', 'Wu Chen', 'Cy Dale']);
  });

  it('gives a TA the column and the filter, without the charts', async () => {
    state.role = 'ta';
    const { choose } = await openRoster();
    expect(headers()).toContain('Section');
    await choose('Section', 'Section 01');
    expect(names()).toEqual(['Ann Bell', 'Wu Chen']);
    expect(screen.queryByRole('img', { name: /Roster Status/ })).not.toBeInTheDocument();
  });

  it.each([
    ['in a class of one section', 'instructor', [ANN, BY_HAND, TA]],
    // The instructor's own data, sections and all: only the role they look with is a student's.
    ['to a student, or to the instructor who views the class as one', 'student', TWO_SECTIONS],
  ] as const)('shows neither %s', async (_, role, students) => {
    state.role = role;
    const { container } = await openRoster([...students]);
    expect(headers()).not.toContain('Section');
    expect(sectionFilter()).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent(/Section/);
  });

  it('has neither on the TAs tab', async () => {
    const { user } = await openRoster();
    await user.click(screen.getByRole('tab', { name: /^TAs/ }));
    expect(sectionFilter()).not.toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'TAs' })).queryByRole('columnheader', { name: /Section/ })).not.toBeInTheDocument();
  });

  it('lists whoever is in none under No Section', async () => {
    const { choose } = await openRoster([...TWO_SECTIONS, BY_HAND, NOT_LISTED]);
    expect(cellsOf('Hana Ives')[0]).toBe('—');
    await choose('Section', 'No Section');
    expect(names()).toEqual(['Hana Ives', 'Noor Jain']);
    expect(screen.getByRole('heading', { name: 'No Section Roster Status' })).toBeInTheDocument();
  });

  it('shows the status someone has in the section chosen, and filters by it', async () => {
    const { choose } = await openRoster();
    await choose('Section', 'Section 01');
    expect(cellsOf('Wu Chen').slice(0, 2)).toEqual(['01, 02', 'Waitlisted']);

    await choose('Status', 'Waitlisted – In GrepThink');
    expect(names()).toEqual(['Wu Chen']);
    await choose('Section', 'All Sections');
    expect(names()).toEqual(['Di Eng']);
  });

  it('narrows together with the search, and leaves the count on the tab alone', async () => {
    const { user, choose } = await openRoster();
    await choose('Section', 'Section 02');
    expect(names()).toEqual(['Cy Dale', 'Di Eng', 'Wu Chen']);
    await user.type(screen.getByRole('searchbox'), 'n'); // Ann Bell has one too, in Section 01
    expect(names()).toEqual(['Di Eng', 'Wu Chen']);
    expect(screen.getByRole('tab', { name: 'Students 4 students' })).toBeInTheDocument();
  });

  it('starts on its first page for a section', async () => {
    const many = Array.from({ length: 30 }, (_, i) => person(`P${String(i).padStart(2, '0')} Quist`, [enrolled(i < 28 ? '01' : '02')]));
    const { user, choose } = await openRoster(many);
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    expect(names()).not.toContain('P00 Quist');
    await choose('Section', 'Section 01');
    expect(names()).toContain('P00 Quist');
  });

  it('is back to All Sections in another class', async () => {
    const { choose, openClass } = await openRoster();
    await choose('Section', 'Section 01');
    await openClass('c2');
    expect(sectionFilter()).toHaveAccessibleName('Section filter: All Sections');
    expect(names()).toHaveLength(4);
  });

  it('is back to All Sections once nobody is in the one chosen', async () => {
    const { user, choose } = await openRoster([ANN, CY, person('Pia Roe', [enrolled('03')])]);
    await choose('Section', 'Section 03');
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [ANN, CY], uploaded_at: null });
    await user.click(within(table()).getByRole('button', { name: 'Remove' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(names()).toEqual(['Ann Bell', 'Cy Dale']));
    expect(sectionFilter()).toHaveAccessibleName('Section filter: All Sections');
  });

  it('lets the table scroll sideways when its card is narrower', async () => {
    await openRoster();
    expect(cssRules('.roster-list__table-wrapper').map((rule) => rule.overflowX)).toEqual(['auto']);
  });
});

describe('Roster — the charts of a class with sections', () => {
  it.each([
    ['All Sections', 'Class Roster Status: Enrolled 3, Waitlisted 1', 'GrepThink Registration: Registered 4'],
    ['Section 01', 'Section 01 Roster Status: Enrolled 1, Waitlisted 1', 'Section 01 Registration: Registered 2'],
    ['Section 02', 'Section 02 Roster Status: Enrolled 2, Waitlisted 1', 'Section 02 Registration: Registered 3'],
  ])('count the students of %s', async (section, status, registration) => {
    const { user, choose } = await openRoster();
    await choose('Section', section);
    const charts = () => screen.getAllByRole('img', { name: /Roster Status|Registration/ }).map((chart) => chart.getAttribute('aria-label'));
    expect(charts()).toEqual([status, registration]);

    // The search and the status filter narrow the list alone.
    await user.type(screen.getByRole('searchbox'), 'ann');
    await choose('Status', 'Not Registered');
    expect(charts()).toEqual([status, registration]);
  });
});
