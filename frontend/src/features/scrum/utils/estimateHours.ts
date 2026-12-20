import type { ApiBoardStatus, ApiProgressUnit, ApiScrumTask } from '@/lib/api';

/** Whole hours, 1 to 15 (a course takes about 15 hours of a student's week). A pattern rather
 *  than Number(), so "1e1", "2.5" or "04" never pass as hours. */
const WHOLE_HOURS = /^(?:[1-9]|1[0-5])$/;

/**
 * Read the task editor's hours box. Empty is no estimate, not an error. `badInput` is the box's
 * `validity.badInput`: Firefox and Safari report text a number box cannot read ("4h") as an empty
 * value, which on its own would pass for "cleared" and wipe the estimate on Save.
 */
export function parseHours(value: string, badInput = false): { hours: number | null; invalid: boolean } {
  if (badInput) return { hours: null, invalid: true };
  const trimmed = value.trim();
  if (trimmed === '') return { hours: null, invalid: false };
  return WHOLE_HOURS.test(trimmed)
    ? { hours: Number(trimmed), invalid: false }
    : { hours: null, invalid: true };
}

/**
 * Whether a move needs an hours estimate first: on a board that counts hours, a task without one
 * cannot go anywhere but To do. The API refuses such a move too (409 `task_needs_hours`).
 */
export function needsHours(
  task: Pick<ApiScrumTask, 'estimate_hours'>,
  to: ApiBoardStatus,
  unit: ApiProgressUnit,
): boolean {
  return unit === 'hours' && to !== 'todo' && task.estimate_hours == null;
}
