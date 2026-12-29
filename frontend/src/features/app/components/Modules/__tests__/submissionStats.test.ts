import type { ApiAssignment } from '@/lib/api';
import { countOf, headerTotals, submissionCounts, submissionsSummary, tsrStatsOf, type TsrStats } from '../submissionStats';

function stats(
  teamsTotal: number,
  teamsComplete: number,
  teamsPartial: number,
  studentsTotal: number,
  studentsSubmitted: number,
): TsrStats {
  return { teamsTotal, teamsComplete, teamsPartial, studentsTotal, studentsSubmitted };
}

describe('headerTotals', () => {
  it('takes the totals of the latest TSR that counts a team', () => {
    const rows = [
      { dueDatetime: '2026-10-05 23:59', tsrStats: stats(21, 11, 9, 101, 84) },
      { dueDatetime: '2026-10-12 23:59', tsrStats: stats(22, 10, 11, 103, 80) },
      { dueDatetime: '2026-12-01 23:59', tsrStats: stats(0, 0, 0, 0, 0) },
    ];
    expect(headerTotals(rows)).toEqual({ teams: 22, students: 103 });
  });

  it('takes the later row in the list on a tie', () => {
    const rows = [
      { dueDatetime: '2026-10-12 23:59', tsrStats: stats(21, 0, 0, 101, 0) },
      { dueDatetime: '2026-10-12 23:59', tsrStats: stats(22, 0, 0, 103, 0) },
    ];
    expect(headerTotals(rows)).toEqual({ teams: 22, students: 103 });
  });

  it('is null when no row counts a team, or no row has stats', () => {
    expect(headerTotals([{ dueDatetime: '2026-10-12 23:59', tsrStats: stats(0, 0, 0, 0, 0) }])).toBeNull();
    expect(headerTotals([{ dueDatetime: '2026-10-12 23:59' }])).toBeNull();
    expect(headerTotals([])).toBeNull();
  });
});

describe('submissionsSummary', () => {
  it('names every total', () => {
    expect(submissionsSummary(stats(22, 11, 10, 103, 88))).toBe(
      '11 of 22 teams complete, 10 partial, 1 with no submissions; 88 of 103 students submitted',
    );
  });
});

describe('countOf', () => {
  it('agrees the noun with the number', () => {
    expect(countOf(1, 'team')).toBe('1 team');
    expect(countOf(2, 'student')).toBe('2 students');
    expect(countOf(0, 'team')).toBe('0 teams');
  });
});

describe('tsrStatsOf', () => {
  const base: ApiAssignment = {
    id: 'a1',
    Title: 'TSR 5',
    open_date: '2026-10-20',
    close_date: '2026-10-26',
    status: 'publish',
    class_id: 'c1',
    assignment_type: 'tsr',
  };

  it('maps the five counts', () => {
    expect(
      tsrStatsOf({
        ...base,
        teams_total: 22,
        teams_complete: 11,
        teams_partial: 10,
        students_total: 103,
        students_submitted: 88,
      }),
    ).toEqual(stats(22, 11, 10, 103, 88));
  });

  it('is undefined for a row without teams_total', () => {
    expect(tsrStatsOf(base)).toBeUndefined();
  });
});

describe('what a kind counts', () => {
  const row = (rest: Partial<ApiAssignment>) => ({ teams_total: 9, teams_complete: 4, ...rest }) as ApiAssignment;

  it('counts a custom form by its own totals, and nothing for a type it does not know', () => {
    expect(submissionCounts(row({ assignment_type: 'tsr' }))).toEqual({ submitted: 4, total: 9 });
    expect(submissionCounts(row({ assignment_type: 'custom', form_submitted: 3, form_total: 12 }))).toEqual({ submitted: 3, total: 12 });
    expect(submissionCounts(row({ assignment_type: 'quiz' as never }))).toEqual({ submitted: 0, total: 0 });
  });

  it('keeps TSR counts to TSRs', () => {
    expect(tsrStatsOf(row({ assignment_type: 'custom' }))).toBeUndefined();
    expect(tsrStatsOf(row({ assignment_type: 'quiz' as never }))).toBeUndefined();
    expect(tsrStatsOf(row({}))?.teamsTotal).toBe(9);
  });
});
