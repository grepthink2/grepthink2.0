import { assignmentOpensAt, formatDeadline, formatInstant, type AssignmentDates } from '@/lib/dateUtils';

/** An assignment's dates in a sentence, on the reader's clock as its own pages show them. `zone` is the school's. */
export function datesLine(a: AssignmentDates, zone?: string): string {
  const opens = assignmentOpensAt(a, zone);
  return [
    opens ? `Opens ${formatInstant(opens)}` : 'No opening date',
    `due ${formatDeadline(a)}`,
    a.accept_until ? `late work until ${formatInstant(a.accept_until)}` : 'no late window',
  ].join(', ');
}
