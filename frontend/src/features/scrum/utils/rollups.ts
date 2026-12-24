import type { ApiProgressUnit, ApiScrumStory, ApiScrumTask } from '@/lib/api';
import type { BoardStatus } from '../config/scrumTags';

/** What a board counts progress in: a board payload without one is a points board. */
export type ProgressUnit = ApiProgressUnit;

/** Story rollup shown under a StoryCard — always derived, never stored. */
export interface StoryRollup {
  tasksDone: number;
  tasksTotal: number;
  /** Points of DONE child tasks. */
  pointsDone: number;
  /** The story's own estimate, used as the rollup denominator. */
  points: number;
  /** Estimated hours of DONE child tasks, and of all of them: only in an hours rollup. */
  hoursDone?: number;
  hoursTotal?: number;
  /** 0-100, drives the progress bar width: hours done over hours, or tasks done over tasks. */
  percent: number;
}

const percentOf = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);

/**
 * A story's progress. On a points board the bar fills by tasks done; on an hours board by the
 * estimated hours of done tasks over those of all its tasks (a task without hours counts zero, and
 * nothing estimated is an empty bar).
 */
export function storyRollup(story: ApiScrumStory, unit: ProgressUnit = 'points'): StoryRollup {
  const tasks = story.tasks ?? [];
  const tasksTotal = tasks.length;
  const tasksDone = tasks.filter((t) => t.status === 'done').length;
  const pointsDone = tasks.reduce((sum, t) => (t.status === 'done' ? sum + (t.points ?? 0) : sum), 0);
  const base = { tasksDone, tasksTotal, pointsDone, points: story.points ?? 0 };
  if (unit !== 'hours') return { ...base, percent: percentOf(tasksDone, tasksTotal) };
  const hoursTotal = tasks.reduce((sum, t) => sum + (t.estimate_hours ?? 0), 0);
  const hoursDone = tasks.reduce((sum, t) => (t.status === 'done' ? sum + (t.estimate_hours ?? 0) : sum), 0);
  return { ...base, hoursDone, hoursTotal, percent: percentOf(hoursDone, hoursTotal) };
}

/** The line under a story's title: "1/2 tasks · 3/8 pts", or on an hours board "1/2 tasks · 6/14h". */
export function storyProgressLabel(rollup: StoryRollup, unit: ProgressUnit): string {
  const { tasksDone, tasksTotal, pointsDone, points } = rollup;
  const tasks = `${tasksDone}/${tasksTotal} tasks`;
  if (unit !== 'hours') return `${tasks}${points ? ` · ${pointsDone}/${points} pts` : ''}`;
  if (tasksTotal === 0) return 'No tasks yet';
  const hoursTotal = rollup.hoursTotal ?? 0;
  return hoursTotal > 0 ? `${tasks} · ${rollup.hoursDone ?? 0}/${hoursTotal}h` : `${tasks} · no estimates yet`;
}

/** A story's hours: the sum of its tasks' estimates; null when no task has one. */
export function storyHours(story: Pick<ApiScrumStory, 'tasks'>): number | null {
  const hours = story.tasks.reduce((sum, t) => sum + (t.estimate_hours ?? 0), 0);
  return story.tasks.some((t) => t.estimate_hours != null) ? hours : null;
}

/** Point total for one board column header ("n pts"). */
export function columnPoints(tasks: ApiScrumTask[], status: BoardStatus): number {
  return tasks.reduce((sum, t) => (t.status === status ? sum + (t.points ?? 0) : sum), 0);
}

/** Hours total for one board column header ("n h") on an hours board. */
export function columnHours(tasks: ApiScrumTask[], status: BoardStatus): number {
  return tasks.reduce((sum, t) => (t.status === status ? sum + (t.estimate_hours ?? 0) : sum), 0);
}

export function tasksIn(tasks: ApiScrumTask[], status: BoardStatus): ApiScrumTask[] {
  return tasks.filter((t) => t.status === status);
}

/** Every task across the sprint's stories, optionally narrowed to one story (the board's story filter). */
export function collectTasks(stories: ApiScrumStory[], storyId?: string | null): ApiScrumTask[] {
  const scoped = storyId ? stories.filter((s) => s.id === storyId) : stories;
  return scoped.flatMap((s) => s.tasks ?? []);
}

/**
 * Points already committed to this story's tasks. A story estimate can never
 * drop below this: the work is on the board, so shrinking the parent would
 * silently lose points. Reducing means deleting or re-pointing a task first.
 */
export function assignedTaskPoints(story: ApiScrumStory): number {
  return (story.tasks ?? []).reduce((sum, t) => sum + (t.points ?? 0), 0);
}

/**
 * Points on a story not yet carved into tasks — what the task editor suggests
 * next. Floored at 0: once children exceed the parent estimate there is
 * nothing left to suggest, and a negative number would read as a penalty.
 * Returns null when the story carries no estimate, so callers can stay quiet
 * rather than claim "0 pts unassigned".
 */
export function remainingStoryPoints(story: ApiScrumStory): number | null {
  if (story.points == null) return null;
  return Math.max(0, story.points - assignedTaskPoints(story));
}
