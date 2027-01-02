import { mapDashboardAssignment, summarizeRoster } from '../dashboardData';
import type { ApiAssignment, ApiRosterStudent } from '@/lib/api';

function makeRosterStudent(overrides: Partial<ApiRosterStudent> = {}): ApiRosterStudent {
  return {
    id: 'id',
    name: 'Ada Lovelace',
    email: 'ada@ucsc.edu',
    class_status: 'enrolled',
    grepthink_status: 'registered',
    projects: [],
    ...overrides,
  };
}

describe('summarizeRoster', () => {
  it('excludes TAs from every bucket and the total', () => {
    const students: ApiRosterStudent[] = [
      makeRosterStudent({ id: 'a', class_status: 'enrolled', grepthink_status: 'registered' }),
      makeRosterStudent({ id: 'b', class_status: 'waitlisted', grepthink_status: 'registered' }),
      // TA who is enrolled + registered + would otherwise be "not on roster" — ignored entirely.
      makeRosterStudent({
        id: 'ta',
        enrollment_role: 'ta',
        class_status: 'not_on_roster',
        grepthink_status: 'registered',
      }),
    ];

    const result = summarizeRoster(students);

    expect(result).toEqual({
      registered: 2,
      enrolled: 1,
      waitlisted: 1,
      notOnRoster: 0,
      total: 2,
    });
  });

  it('treats a missing enrollment_role as a student', () => {
    const students = [makeRosterStudent({ id: 'a' })];
    expect(summarizeRoster(students).total).toBe(1);
  });

  it('counts registered students who are not on the roster', () => {
    const students = [
      makeRosterStudent({ id: 'a', class_status: 'not_on_roster', grepthink_status: 'registered' }),
    ];
    expect(summarizeRoster(students).notOnRoster).toBe(1);
  });

  it('returns all-zero buckets for an empty roster', () => {
    expect(summarizeRoster([])).toEqual({
      registered: 0,
      enrolled: 0,
      waitlisted: 0,
      notOnRoster: 0,
      total: 0,
    });
  });
});

describe('mapDashboardAssignment', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps an assignment active through its late-submission window', () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z') });
    const lateWindow: ApiAssignment = {
      id: 'assignment-1',
      Title: 'Team Status Report 1',
      open_date: '2026-10-05',
      close_date: '2026-10-12',
      status: 'publish',
      class_id: 'class-1',
      due_at: '2026-10-13T07:00:00+00:00',
      accept_until: '2026-10-22T06:59:00+00:00',
    };

    expect(mapDashboardAssignment(lateWindow).status).toBe('active');
    // ...and closed once the window has ended.
    expect(mapDashboardAssignment({ ...lateWindow, accept_until: '2026-10-19T06:59:00+00:00' }).status).toBe('closed');
  });

  it('counts a TSR\'s complete teams as submitted', () => {
    const tsr: ApiAssignment = {
      id: 'assignment-2',
      Title: 'Team Status Report 5',
      open_date: '2026-10-20',
      close_date: '2026-10-26',
      status: 'publish',
      class_id: 'class-1',
      assignment_type: 'tsr',
      teams_total: 22,
      teams_complete: 11,
      teams_partial: 10,
    };

    const row = mapDashboardAssignment(tsr);
    expect(row.submitted).toBe(11);
    expect(row.total).toBe(22);
  });
});

describe('mapDashboardAssignment, by kind', () => {
  const row = (rest: object) =>
    mapDashboardAssignment({ id: 'a', Title: 'A', open_date: '2026-10-01', close_date: '2026-10-20', status: 'publish', class_id: 'c', has_tsr_responses: true, teams_total: 9, ...rest } as ApiAssignment);

  it('counts a custom assignment by its own totals and opens its responses', () => {
    expect(row({ assignment_type: 'custom', form_submitted: 3, form_total: 12 })).toMatchObject({
      submitted: 3, total: 12, responsesPath: '/app/modules/custom/a',
    });
  });

  it("opens a feedback form's answers when only a TA has given any, who is not counted", () => {
    const feedback = { assignment_type: 'feedback', feedback_submitted: 0, feedback_total: 4 };
    expect(row({ ...feedback, has_feedback_responses: true })).toMatchObject({
      submitted: 0, total: 4, responsesPath: '/app/modules/feedback/a',
    });
    expect(row({ ...feedback, has_feedback_responses: false }).responsesPath).toBeNull();
  });

  it('opens nothing for a type it does not know, and a TSR for a row with none', () => {
    expect(row({ assignment_type: 'quiz' })).toMatchObject({ submitted: 0, total: 0, responsesPath: null });
    expect(row({}).responsesPath).toBe('/app/modules/tsr/a');
  });
});
