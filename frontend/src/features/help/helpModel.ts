import type { Guide, GuideSet, HelpRole } from './guideTypes';

const ROLE_LABELS: Record<HelpRole, string> = { student: 'Student', ta: 'TA', instructor: 'Instructor' };

/**
 * Whose guides a reader gets: their role in the selected class (`useSelectedClassRole()`, which answers
 * `student` in "View class as student"). With no class selected the account decides. Undefined while the
 * classes load.
 */
export function setFor(role: HelpRole | null | undefined, canCreateClasses: boolean): HelpRole | undefined {
  if (role !== null) return role;
  return canCreateClasses ? 'instructor' : 'student';
}

/** "Student · CSE 115A", or "Student" with no class. */
export function readerLabel(role: HelpRole, className: string | null | undefined): string {
  return className ? `${ROLE_LABELS[role]} · ${className}` : ROLE_LABELS[role];
}

/** One role's guides, in order. */
export interface ListedGuides {
  startHere: Guide[];
  more: Guide[];
}

/** The guides of a set that are written: an id with no guide yet, or with no steps, is left out. */
export function listed(set: GuideSet, guides: Record<string, Guide>): ListedGuides {
  const written = (ids: string[]) =>
    ids.flatMap((id) => (Object.hasOwn(guides, id) && guides[id].steps.length > 0 ? [guides[id]] : []));
  return { startHere: written(set.start_here), more: written(set.more) };
}

/** The guide an address names, when it is one of the reader's own. */
export function guideIn({ startHere, more }: ListedGuides, id: string | undefined): Guide | null {
  return [...startHere, ...more].find((guide) => guide.id === id) ?? null;
}

/** The step in `?step=`, from 0: the address counts from 1. No number is the first step, one too high the last. */
export function stepFromQuery(query: string | null, count: number): number {
  if (query === null || !/^\d+$/.test(query)) return 0;
  return Math.max(0, Math.min(Number(query), count) - 1);
}

export const HELP_CENTER_PATH = '/app/help-center';

/** A guide's address at a step, from 0. The first step has no `?step=`. */
export function guidePath(id: string, step = 0): string {
  return `${HELP_CENTER_PATH}/${id}${step > 0 ? `?step=${step + 1}` : ''}`;
}
