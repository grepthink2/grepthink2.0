import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAssignment, ApiInstitution } from '@/lib/api';
import { formatDeadline, formatInstant } from '@/lib/dateUtils';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({
  getAssignments: vi.fn(),
  getProjects: vi.fn(),
  getMySubmissions: vi.fn(),
  getInstitutions: vi.fn(),
}));
vi.mock('@/lib/api', () => ({
  api,
  emptyMySubmissions: () => ({ tsrs: [], feedback_assignment_ids: [] }),
}));

// A class at a school in Istanbul (UTC+3, no daylight saving), whose zone the schools list gives as
// that fixed offset.
const classContext = vi.hoisted(() => ({
  selectedClass: {
    id: 'c1',
    name: 'SE 101',
    institution: { id: 'istinye', name: 'İstinye University', slug: 'istinye' },
  },
}));
const viewer = vi.hoisted(() => ({ role: 'student', isPreviewing: false }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => classContext,
  useSelectedClassRole: () => viewer.role,
}));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: viewer.isPreviewing }) }));

import { clearInstitutionsCache } from '@/lib/institutions';
import Assignments from '../Assignments';

const ISTINYE: ApiInstitution = {
  id: 'istinye',
  name: 'İstinye University',
  slug: 'istinye',
  email_domains: ['istinye.edu.tr'],
  timezone: 'Etc/GMT-3',
};

// Opens at midnight on Oct 5 in Istanbul (Oct 4 21:00Z), ten hours before midnight in Pacific.
const OPENING: ApiAssignment = {
  id: 'a-opening',
  Title: 'TSR Week 2',
  open_date: '2026-10-05',
  close_date: '2026-10-11',
  due_at: '2026-10-11T21:00:00+00:00',
  status: 'publish',
  class_id: 'c1',
  assignment_type: 'tsr',
};

// Past its deadline (Oct 3 21:00Z) but inside a late window that ends Oct 6 21:00Z.
const LATE: ApiAssignment = {
  id: 'a-late',
  Title: 'TSR Week 1',
  open_date: '2026-09-28',
  close_date: '2026-10-03',
  due_at: '2026-10-03T21:00:00+00:00',
  accept_until: '2026-10-06T21:00:00+00:00',
  status: 'publish',
  class_id: 'c1',
  assignment_type: 'tsr',
};

function LocationState() {
  return <pre data-testid="location-state">{JSON.stringify(useLocation().state)}</pre>;
}

function renderAssignments() {
  return render(
    <MemoryRouter initialEntries={['/app/assignments']}>
      <Routes>
        <Route path="/app/assignments" element={<Assignments />} />
        <Route path="/app/assignments/:assignmentId" element={<LocationState />} />
      </Routes>
    </MemoryRouter>,
  );
}

const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;

beforeEach(() => {
  clearInstitutionsCache();
  vi.resetAllMocks();
  viewer.role = 'student';
  viewer.isPreviewing = false;
  // 00:30 on Oct 5 in Istanbul; still 14:30 on Oct 4 in Pacific.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-04T21:30:00Z'));
  api.getInstitutions.mockResolvedValue([ISTINYE]);
  api.getAssignments.mockResolvedValue({ assignments: [OPENING, LATE] });
  api.getProjects.mockResolvedValue({ projects: [{ id: 'p1', name: 'Team Kestrel' }] });
  api.getMySubmissions.mockResolvedValue({ tsrs: [], feedback_assignment_ids: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Assignments', () => {
  it("opens an assignment at midnight in the school's zone", async () => {
    renderAssignments();
    await waitFor(() =>
      expect(within(rowOf('TSR Week 2')).getByRole('button', { name: 'Start' })).toBeInTheDocument(),
    );
    expect(within(rowOf('TSR Week 2')).getByText(formatDeadline(OPENING))).toBeInTheDocument();
    // The zone arrives after the load starts; the rows are rebuilt, not loaded again.
    expect(api.getAssignments).toHaveBeenCalledTimes(1);
  });

  it('keeps an assignment open in its late window and says until when', async () => {
    renderAssignments();
    await waitFor(() =>
      expect(within(rowOf('TSR Week 1')).getByRole('button', { name: 'Start' })).toBeInTheDocument(),
    );
    const row = rowOf('TSR Week 1');
    expect(within(row).getByText(formatDeadline(LATE))).toBeInTheDocument();
    expect(
      within(row).getByText(`Late submissions until ${formatInstant('2026-10-06T21:00:00+00:00')}`),
    ).toBeInTheDocument();
    expect(within(rowOf('TSR Week 2')).queryByText(/Late submissions until/)).not.toBeInTheDocument();
  });

  it('passes the deadline instant to the assignment page', async () => {
    renderAssignments();
    await waitFor(() =>
      expect(within(rowOf('TSR Week 1')).getByRole('button', { name: 'Start' })).toBeInTheDocument(),
    );
    fireEvent.click(within(rowOf('TSR Week 1')).getByRole('button', { name: 'Start' }));
    const state = JSON.parse((await screen.findByTestId('location-state')).textContent ?? 'null');
    expect(state).toMatchObject({
      projectId: 'p1',
      dueAt: '2026-10-03T21:00:00+00:00',
      openDate: '2026-09-28',
      acceptUntil: '2026-10-06T21:00:00+00:00',
    });
  });
});

describe('Assignments, the arrival of its rows', () => {
  it('plays once for a class: not when the zone rebuilds the rows, nor on a sort, but again for another class', async () => {
    const motion = stubMotion();
    let bringZone: (schools: ApiInstitution[]) => void = () => {};
    api.getInstitutions.mockReturnValue(new Promise((resolve) => (bringZone = resolve)));
    const page = () => (
      <MemoryRouter initialEntries={['/app/assignments']}>
        <Assignments />
      </MemoryRouter>
    );
    const { rerender } = render(page());
    await screen.findByText('TSR Week 1');
    expect(motion.played.map(({ el }) => el.tagName)).toEqual(['TR', 'TR']);
    await act(async () => bringZone([ISTINYE]));
    expect(within(rowOf('TSR Week 2')).getByRole('button', { name: 'Start' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Name/ }));
    expect(motion.played).toHaveLength(2);

    const first = classContext.selectedClass;
    classContext.selectedClass = { ...first, id: 'c2' };
    api.getAssignments.mockResolvedValue({ assignments: [{ ...OPENING, id: 'a-other', Title: 'TSR of c2' }] });
    rerender(page());
    await screen.findByText('TSR of c2');
    expect(motion.played.slice(2).map(({ el }) => el.textContent)).toEqual([expect.stringContaining('TSR of c2')]);
    classContext.selectedClass = first;
    motion.restore();
  });
});

describe('Assignments with no team', () => {
  const PICTURE = { name: 'What a TSR looks like' };
  const INTEREST: ApiAssignment = { ...OPENING, id: 'a-interest', Title: 'Interest form', assignment_type: 'interest_form' };

  beforeEach(() => {
    api.getProjects.mockResolvedValue({ projects: [] });
  });

  /** Both TSRs' rows end up with this action. */
  async function expectBothRows(action: string) {
    for (const name of ['TSR Week 1', 'TSR Week 2']) {
      expect(await within(await rowNamed(name)).findByRole('button', { name: action })).toBeInTheDocument();
    }
  }
  const rowNamed = async (name: string) => (await screen.findByText(name)).closest('tr') as HTMLElement;

  /** The picture loads on its own: give a wrongly shown one the time to arrive. */
  async function expectNoPicture() {
    await import('../../components/TSRS/TsrPicture');
    await act(async () => {});
    expect(screen.queryByRole('complementary', PICTURE)).not.toBeInTheDocument();
  }

  it('tells a student to join a team first and shows what a TSR looks like', async () => {
    renderAssignments();
    await expectBothRows('Join a team first');
    expect(await screen.findByRole('complementary', PICTURE)).toBeInTheDocument();
  });

  it("counts only the student's own teams in this class", async () => {
    // The class has a team, and the student has one in another class.
    api.getProjects.mockImplementation(async (classId?: string) => ({
      projects: classId ? [{ id: 'p1', name: 'Team Kestrel' }] : [{ id: 'p9', name: 'Elsewhere' }],
    }));
    renderAssignments();
    await expectBothRows('Join a team first');
    expect(await screen.findByRole('complementary', PICTURE)).toBeInTheDocument();
  });

  it('tells a TA that TSRs are for students only, with no picture', async () => {
    viewer.role = 'ta';
    renderAssignments();
    await expectBothRows('Students only');
    await expectNoPicture();
  });

  it('leaves "View class as student" as it was, with no picture', async () => {
    viewer.isPreviewing = true;
    renderAssignments();
    await expectBothRows('Start');
    expect(screen.getAllByText('Preview Mode')).toHaveLength(2);
    await expectNoPicture();
  });

  it('shows no picture in a class with no TSR', async () => {
    api.getAssignments.mockResolvedValue({ assignments: [INTEREST] });
    renderAssignments();
    expect(await within(await rowNamed('Interest form')).findByRole('button', { name: 'Start' })).toBeInTheDocument();
    await expectNoPicture();
  });

  it('shows no picture to a student with a team', async () => {
    api.getProjects.mockResolvedValue({ projects: [{ id: 'p1', name: 'Team Kestrel' }] });
    renderAssignments();
    await expectBothRows('Start');
    await expectNoPicture();
  });
});

describe('Assignments, custom forms', () => {
  const FORM: ApiAssignment = { ...OPENING, id: 'a-form', Title: 'Check-in', assignment_type: 'custom', form_filled_in_by: 'each_student' };
  const TEAM_FORM: ApiAssignment = { ...FORM, id: 'a-team', Title: 'Team form', form_filled_in_by: 'team' };
  const TEAMS = [{ id: 'p1', name: 'Team Kestrel' }, { id: 'p2', name: 'Team Osprey' }];
  const rows = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
  const serve = (assignments: ApiAssignment[], projects = TEAMS) => {
    api.getAssignments.mockResolvedValue({ assignments });
    api.getProjects.mockResolvedValue({ projects });
  };
  const seen = async (name: string) => expect((await screen.findAllByText(name)).length).toBeGreaterThan(0);

  it('a student on two teams has a row per team, one submitted and one not, each opening its own', async () => {
    serve([FORM]);
    api.getMySubmissions.mockResolvedValue({ tsrs: [], feedback_assignment_ids: [], custom: [{ assignment_id: 'a-form', project_id: 'p1' }] });
    renderAssignments();
    await seen('Check-in');
    await waitFor(() => expect(rows().map(([, , team, status, action]) => [team, status, action])).toEqual([
      ['Team Kestrel', 'Submitted', 'Edit'], ['Team Osprey', 'Not started', 'Start'],
    ]));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(JSON.parse((await screen.findByTestId('location-state')).textContent ?? 'null')).toMatchObject({ projectId: 'p2', projectName: 'Team Osprey' });
  });

  it('a student on no team: a row for an each-student form, a blocked row for a team form', async () => {
    serve([FORM, TEAM_FORM], []);
    renderAssignments();
    await seen('Check-in');
    await waitFor(() => expect(within(rowOf('Check-in')).getByRole('button', { name: 'Start' })).toBeEnabled());
    expect(within(rowOf('Team form')).getByRole('button', { name: 'Join a team to fill this in' })).toBeDisabled();
    // The picture beside the list is of a TSR.
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('a submission with no team is the row of a student on none', async () => {
    serve([FORM], []);
    api.getMySubmissions.mockResolvedValue({ tsrs: [], feedback_assignment_ids: [], custom: [{ assignment_id: 'a-form', project_id: null }] });
    renderAssignments();
    await seen('Check-in');
    expect(within(rowOf('Check-in')).getByText('Submitted')).toBeInTheDocument();
  });

  it('a missing custom key in my-submissions means nothing submitted', async () => {
    serve([FORM]);
    renderAssignments();
    await seen('Check-in');
    expect(screen.getAllByText('Not started')).toHaveLength(2);
  });

  it('a TA has one row to read, never submitted or late, whatever the time', async () => {
    viewer.role = 'ta';
    serve([{ ...FORM, open_date: LATE.open_date, close_date: LATE.close_date, due_at: LATE.due_at, accept_until: LATE.accept_until }, { ...TEAM_FORM, open_date: '2026-11-05' }]);
    renderAssignments();
    await seen('Check-in');
    expect(rows().map(([, , team, status, action]) => [team, status, action])).toEqual([['—', '—', 'Read'], ['—', '—', 'Read']]);
    expect(screen.queryByText(/Late submissions/)).not.toBeInTheDocument();
    fireEvent.click(within(rowOf('Team form')).getByRole('button', { name: 'Read' }));
    expect(await screen.findByTestId('location-state')).toBeInTheDocument();
  });

  it('"View class as student" opens a team form that nobody is on', async () => {
    viewer.isPreviewing = true;
    serve([TEAM_FORM], []);
    renderAssignments();
    await seen('Team form');
    await waitFor(() => expect(within(rowOf('Team form')).getByRole('button', { name: 'Start' })).toBeEnabled());
    expect(screen.getByText('Preview Mode')).toBeInTheDocument();
  });

  it('a type this client does not know has one row that opens nothing', async () => {
    serve([{ ...FORM, Title: 'Quiz 1', assignment_type: 'quiz' as never }]);
    renderAssignments();
    await seen('Quiz 1');
    expect(rows()).toEqual([['Quiz 1', formatDeadline(FORM), '—', '—', '']]);
    expect(within(rowOf('Quiz 1')).queryByRole('button')).not.toBeInTheDocument();
  });
});
