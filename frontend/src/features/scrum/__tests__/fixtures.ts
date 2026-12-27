import type {
  ApiScrumBoard, ApiScrumBoardSprint, ApiScrumBurnup, ApiScrumMember, ApiScrumStory, ApiScrumSummary,
  ApiScrumTask, ApiTaskRef,
} from '@/lib/api';

/**
 * Shared board fixtures. Every field of the API shapes is spelled out once
 * here, so a backend contract change breaks one file instead of five.
 */

export const makeTask = (over: Partial<ApiScrumTask> = {}): ApiScrumTask => ({
  id: 'a', story_id: 's1', key: 'T-1', title: 'Task', description_md: null,
  points: null, estimate_hours: null, status: 'todo', reporter_id: 'u1',
  assignee_id: null, tags: [], pr_url: null, pr_provider: null, pr_state: null,
  moved_by: null, moved_by_name: null, moved_at: null, comment_count: 0,
  depends_on: [], blocks: [], ...over,
});

/** A task as another task names it: makeTask()'s task, on makeStory()'s story in Sprint 1. */
export const makeRef = (over: Partial<ApiTaskRef> = {}): ApiTaskRef => ({
  id: 'a', key: 'T-1', title: 'Task', status: 'todo', story_id: 's1', story_key: 'US-1',
  sprint_id: 'sp1', ...over,
});

export const makeStory = (over: Partial<ApiScrumStory> = {}): ApiScrumStory => ({
  id: 's1', sprint_id: 'sp1', key: 'US-1', title: 'Story', description_md: null,
  points: null, estimate_hours: null, reporter_id: 'u1', assignee_id: null,
  archived_at: null, rank: null, acceptance_criteria: [], comment_count: 0, tasks: [], ...over,
});

export const makeMembers = (): ApiScrumMember[] => [
  { user_id: 'u1', name: 'Tony Wu', image_url: null, project_role: 'owner' },
];

/** Sprint 1 under way, with makeBoard()'s progress: one 8-point story, one task to do. */
export const makeSprint = (over: Partial<ApiScrumBoardSprint> = {}): ApiScrumBoardSprint => ({
  id: 'sp1', name: 'Sprint 1', starts_at: '2026-08-10', ends_at: '2026-08-23', status: 'active',
  progress: { tasks_done: 0, tasks_total: 1, points_done: 0, points_total: 8, hours_done: 0, hours_total: 0 },
  ...over,
});

/**
 * makeBoard()'s burnup: its one task has no points, so the sprint draws in hours only.
 * A board whose tasks all have points passes `{ ...makeBurnup(), unit: 'points', units_available:
 * ['points', 'hours'], tasks_without_points: 0 }`.
 */
export const makeBurnup = (over: Partial<ApiScrumBurnup> = {}): ApiScrumBurnup => ({
  unit: 'hours',
  units_available: ['hours'],
  tasks_without_points: 1,
  sprint: null,
  cumulative: { labels: [], scope: [], completed: [], subtitle: null },
  ...over,
});

export const makeBoard = (over: Partial<ApiScrumBoard> = {}): ApiScrumBoard => ({
  project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: 'points' },
  ai_enabled: false,
  sprints: [makeSprint()],
  sprint_id: 'sp1',
  stories: [makeStory({ points: 8, tasks: [makeTask()] })],
  backlog: [],
  burnup: makeBurnup(),
  members: makeMembers(),
  access: 'member',
  task_index: [],
  connector_ready: false,
  import_window_open: true,
  has_imported_stories: false,
  ...over,
});

/** The summary of makeBoard()'s board: Sprint 1 under way, one task to do, an empty backlog. */
export const makeSummary = (over: Partial<ApiScrumSummary> = {}): ApiScrumSummary => ({
  sprint: { id: 'sp1', name: 'Sprint 1', starts_at: '2026-08-10', ends_at: '2026-08-23', status: 'active' },
  counts: { todo: 1, in_progress: 0, done: 0 },
  backlog_stories: 0,
  story_count: 1,
  connector_ready: false,
  progress_unit: 'points',
  hours_done: 0,
  hours_total: 0,
  ...over,
});
