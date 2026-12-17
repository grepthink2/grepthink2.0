import type { ApiAssignment } from '@/lib/api';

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

/** A TSR's counts from the instructor list, or undefined when the row carries none (a TA, an older backend). */
export function tsrStatsOf(a: ApiAssignment): TsrStats | undefined {
  if (a.teams_total === undefined) return undefined;
  return {
    teamsTotal: a.teams_total,
    teamsComplete: a.teams_complete ?? 0,
    teamsPartial: a.teams_partial ?? 0,
    studentsTotal: a.students_total ?? 0,
    studentsSubmitted: a.students_submitted ?? 0,
  };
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
