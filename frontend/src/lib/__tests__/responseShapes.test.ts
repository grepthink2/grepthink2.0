import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiAssignment,
  ApiAssignmentTsrEntry,
  ApiClass,
  ApiProject,
  ApiScrumBoard,
  ApiScrumComment,
  ApiScrumSprint,
  ApiScrumStory,
  ApiScrumTask,
} from '../api/types';

// These calls are checked at the `apiRequest` seam. Each answers its resource as the backend sends it.
const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('../api/client', () => ({ apiRequest }));

import { assignmentsApi } from '../api/assignments';
import { classesApi } from '../api/classes';
import { projectsApi } from '../api/projects';
import { scrumApi } from '../api/scrum';
import { tasApi } from '../api/tas';

const TASK: ApiScrumTask = {
  id: 't1',
  story_id: 's1',
  key: 'GT-1',
  title: 'Search',
  description_md: null,
  points: 3,
  estimate_hours: null,
  status: 'done',
  reporter_id: 'u1',
  assignee_id: null,
  tags: [],
  pr_url: null,
  pr_provider: null,
  pr_state: null,
  moved_by: 'u1',
  moved_by_name: 'Tony Wu',
  moved_at: '2026-10-21T12:00:00Z',
  comment_count: 0,
  depends_on: [],
  blocks: [],
};
/** A single-row story response: no tasks, and so no hours. */
const STORY: ApiScrumStory = {
  id: 's1',
  sprint_id: 'sp1',
  key: 'US-1',
  title: 'Find a ride',
  description_md: null,
  points: 5,
  estimate_hours: null,
  reporter_id: 'u1',
  assignee_id: null,
  archived_at: null,
  rank: null,
  acceptance_criteria: [],
  comment_count: 0,
  tasks: [],
};
const COMMENT: ApiScrumComment = {
  id: 'c1',
  author_id: 'u1',
  author_name: 'Tony Wu',
  body_md: 'Looks good',
  created_at: '2026-10-21T12:00:00Z',
};
const SPRINT: ApiScrumSprint = {
  id: 'sp1',
  name: 'Sprint 1',
  starts_at: '2026-10-19',
  ends_at: '2026-11-01',
  status: 'active',
};
const CLASS: ApiClass = {
  id: 'c1',
  name: 'CSE 115A',
  description: 'Fall term',
  course_code: 'FREE0001',
  created_by: 'u1',
  created_at: '2026-10-23T12:00:00Z',
  term: 'Fall',
  start_date: '2026-09-21',
  end_date: '2026-12-04',
  year: 2026,
  image_url: 'https://cdn.example/class-banner.svg',
  status: 'active',
  sprint_count: 5,
  sprint_frequency: 'biweekly',
  sprints_start_on: '2026-09-21',
};
/** Sprint 1's board, its burnup in hours: one of its two tasks has no points. */
const BOARD: ApiScrumBoard = {
  project: { id: 'p1', name: 'Trailhead', estimate_scale: 'fibonacci', progress_unit: 'points' },
  ai_enabled: false,
  sprints: [{
    ...SPRINT,
    progress: { tasks_done: 1, tasks_total: 2, points_done: 3, points_total: 3, hours_done: 4, hours_total: 9 },
  }],
  sprint_id: 'sp1',
  stories: [],
  backlog: [],
  burnup: {
    unit: 'hours',
    units_available: ['hours'],
    tasks_without_points: 1,
    sprint: { labels: ['Oct 19', 'Oct 20'], scope: [9, 9], completed: [0, 4], subtitle: null },
    cumulative: { labels: ['Sprint 1'], scope: [9], completed: [4], subtitle: null },
  },
  members: [],
  access: 'member',
  task_index: [],
  connector_ready: false,
  import_window_open: true,
  has_imported_stories: false,
};
const PROJECT: ApiProject = {
  id: 'p1',
  class_id: 'c1',
  name: 'Trailhead',
  description: 'Bike sharing',
  created_by: 'u1',
  created_at: '2026-10-23T12:00:00Z',
  team_size: 4,
};
const ASSIGNMENT: ApiAssignment = {
  id: 'a1',
  Title: 'Sponsor check-in',
  open_date: '2026-12-01',
  close_date: '2026-12-10',
  status: 'draft',
  class_id: 'c1',
  assignment_type: 'custom',
};
const ENTRY: ApiAssignmentTsrEntry = {
  tsr_id: 'tsr1',
  evaluator_id: 'u1',
  evaluatee_id: 'u2',
  evaluator_name: 'Tony Wu',
  evaluatee_name: 'Ana Xu',
  percent_contribution: 50,
  positive_feedback: 'Steady work',
};

beforeEach(() => {
  apiRequest.mockReset();
});

describe('moveScrumTask', () => {
  it.each([
    ['the task itself', TASK],
  ])('answers the task when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    await expect(scrumApi.moveScrumTask('t1', 'done')).resolves.toEqual(TASK);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/scrum/tasks/t1/move');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ to_status: 'done' });
  });
});

describe('createStory', () => {
  it.each([
    ['the story itself', STORY],
  ])('answers the story when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    const fields = { title: 'Find a ride', sprint_id: 'sp1', acceptance_criteria: ['Shows rides nearby'] };
    await expect(scrumApi.createStory('p1', fields)).resolves.toEqual(STORY);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/projects/p1/scrum/stories');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(fields);
  });
});

describe('updateStory', () => {
  it.each([
    ['the story itself', STORY],
  ])('answers the story when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    await expect(scrumApi.updateStory('s1', { points: 5 })).resolves.toEqual(STORY);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/scrum/stories/s1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ points: 5 });
  });
});

describe('updateScrumTask', () => {
  it.each([
    ['the task itself', TASK],
  ])('answers the task when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    await expect(scrumApi.updateScrumTask('t1', { points: 3 })).resolves.toEqual(TASK);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/scrum/tasks/t1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ points: 3 });
  });
});

describe('createScrumComment', () => {
  it.each([
    ['the comment itself', COMMENT],
  ])('answers the comment when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    await expect(scrumApi.createScrumComment('tasks', 't1', 'Looks good')).resolves.toEqual(COMMENT);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/scrum/tasks/t1/comments');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ body_md: 'Looks good' });
  });
});

describe('createSprint', () => {
  it.each([
    ['the sprint itself', SPRINT],
  ])('answers the sprint when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    const fields = { name: 'Sprint 1', starts_at: '2026-10-19', ends_at: '2026-11-01' };
    await expect(scrumApi.createSprint('p1', fields)).resolves.toEqual(SPRINT);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/projects/p1/scrum/sprints');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(fields);
  });
});

describe('updateSprint', () => {
  it.each([
    ['the sprint itself', SPRINT],
  ])('answers the sprint when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    await expect(scrumApi.updateSprint('sp1', { name: 'Sprint 1' })).resolves.toEqual(SPRINT);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/scrum/sprints/sp1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ name: 'Sprint 1' });
  });
});

describe('getScrumBoard', () => {
  it('answers the board as the backend sends it, its burnup in the unit asked for', async () => {
    apiRequest.mockResolvedValue(BOARD);
    await expect(scrumApi.getScrumBoard('p1', 'sp1', 'hours')).resolves.toEqual(BOARD);
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/scrum/board?sprint_id=sp1&unit=hours');
  });
});

describe('createClass', () => {
  it.each([
    ['the class itself', CLASS],
  ])('answers the class when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    const fields: Parameters<typeof classesApi.createClass>[0] = {
      name: 'CSE 115A',
      term: 'Fall',
      start_date: '2026-09-21',
      end_date: '2026-12-04',
      sprint_count: 5,
      sprint_frequency: 'biweekly',
    };
    await expect(classesApi.createClass(fields)).resolves.toEqual(CLASS);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/classes');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(fields);
  });
});

describe('updateClassEndDate', () => {
  it.each([
    ['the class itself', CLASS],
  ])('answers the class when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    await expect(classesApi.updateClassEndDate('c1', '2026-12-04')).resolves.toEqual(CLASS);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/classes/c1/end-date');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ end_date: '2026-12-04' });
  });
});

describe('createProject', () => {
  it.each([
    ['the project itself', PROJECT],
  ])('answers the project when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    const fields = { class_id: 'c1', name: 'Trailhead', description: 'Bike sharing', team_size: 4 };
    await expect(projectsApi.createProject(fields)).resolves.toEqual(PROJECT);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/projects');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(fields);
  });
});

describe('createAssignment', () => {
  it('answers the assignment itself', async () => {
    apiRequest.mockResolvedValue(ASSIGNMENT);
    const fields = {
      class_id: 'c1',
      title: 'Sponsor check-in',
      open_date: '2026-12-01',
      close_date: '2026-12-10',
      assignment_type: 'custom' as const,
    };
    await expect(assignmentsApi.createAssignment(fields)).resolves.toEqual(ASSIGNMENT);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/assignments');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(fields);
  });
});

describe('deleteAssignment', () => {
  it('answers nothing: the backend sends 204', async () => {
    apiRequest.mockResolvedValue(undefined);
    await expect(assignmentsApi.deleteAssignment('a1')).resolves.toBeUndefined();
    expect(apiRequest).toHaveBeenCalledWith('/api/assignments/a1', { method: 'DELETE' });
  });
});

describe('updateAssignmentTsr', () => {
  it.each([
    ['the entry itself', ENTRY],
  ])('answers the entry when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    await expect(
      assignmentsApi.updateAssignmentTsr('a1', 'tsr1', { positive_feedback: 'Steady work' }),
    ).resolves.toEqual(ENTRY);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/assignments/a1/tsrs/tsr1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ positive_feedback: 'Steady work' });
  });
});

describe('updateProjectMeetingSlot', () => {
  const SLOT = {
    project_id: 'p1',
    meeting_id: 'm1',
    meeting_in_week: 1,
    meeting_day: 'tuesday',
    meeting_time: '3:00 PM',
    zoom_url: 'https://ucsc.zoom.us/j/1',
  };

  it.each([
    ['the slot itself', SLOT],
  ])('answers the slot when the backend sends %s', async (_shape, body) => {
    apiRequest.mockResolvedValue(body);
    const fields = { meeting_in_week: 1, zoom_url: 'https://ucsc.zoom.us/j/1' };
    await expect(tasApi.updateProjectMeetingSlot('p1', fields)).resolves.toEqual(SLOT);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/projects/p1/meeting');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual(fields);
  });
});
