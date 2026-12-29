import type { ApiAssignment } from '@/lib/api';
import { assignmentKind } from '@features/app/assignmentKind';

/** One TSR's submissions: teams and students counted at its due date, and who submitted. */
export interface TsrStats {
  teamsTotal: number;
  teamsComplete: number;
  teamsPartial: number;
  studentsTotal: number;
  studentsSubmitted: number;
}

/** The team and student totals the list's header shows once. */
export interface TsrTotals {
  teams: number;
  students: number;
}

/** A TSR's counts, or undefined when the row carries none: only the TSRs of the instructor's list have them. */
export function tsrStatsOf(a: ApiAssignment): TsrStats | undefined {
  if (assignmentKind(a.assignment_type) !== 'tsr' || a.teams_total === undefined) return undefined;
  return {
    teamsTotal: a.teams_total,
    teamsComplete: a.teams_complete ?? 0,
    teamsPartial: a.teams_partial ?? 0,
    studentsTotal: a.students_total ?? 0,
    studentsSubmitted: a.students_submitted ?? 0,
  };
}

/** Who submitted, of how many: teams for a TSR, students or teams for a custom form. 0 of 0 where nothing is counted. */
export function submissionCounts(a: ApiAssignment): { submitted: number; total: number } {
  switch (assignmentKind(a.assignment_type)) {
    case 'tsr':
      return { submitted: a.teams_complete ?? 0, total: a.teams_total ?? 0 };
    case 'feedback':
      return { submitted: a.feedback_submitted ?? 0, total: a.feedback_total ?? 0 };
    case 'custom':
      return { submitted: a.form_submitted ?? 0, total: a.form_total ?? 0 };
    case 'interest_form':
    case 'unknown':
      return { submitted: 0, total: 0 };
  }
}

/**
 * The totals of the latest TSR that counts any team, or null when none does. Rows are ordered by
 * dueDatetime ("yyyy-MM-dd HH:mm", from close_date); on a tie, the later row in the list wins.
 */
export function headerTotals(
  rows: ReadonlyArray<{ dueDatetime: string; tsrStats?: TsrStats }>,
): TsrTotals | null {
  let latest: { dueDatetime: string; stats: TsrStats } | null = null;
  for (const row of rows) {
    const stats = row.tsrStats;
    if (!stats || stats.teamsTotal <= 0) continue;
    if (latest === null || row.dueDatetime >= latest.dueDatetime) {
      latest = { dueDatetime: row.dueDatetime, stats };
    }
  }
  return latest ? { teams: latest.stats.teamsTotal, students: latest.stats.studentsTotal } : null;
}

/** "1 team", "22 teams". */
export function countOf(n: number, noun: string): string {
  return `${n} ${n === 1 ? noun : `${noun}s`}`;
}

/** The bar's accessible label: every total of the row, whatever the header shows. */
export function submissionsSummary(s: TsrStats): string {
  const none = Math.max(0, s.teamsTotal - s.teamsComplete - s.teamsPartial);
  return (
    `${s.teamsComplete} of ${countOf(s.teamsTotal, 'team')} complete, ${s.teamsPartial} partial, ` +
    `${none} with no submissions; ${s.studentsSubmitted} of ${countOf(s.studentsTotal, 'student')} submitted`
  );
}
