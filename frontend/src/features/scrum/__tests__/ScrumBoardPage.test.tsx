import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Profiler } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import type { ApiBurnupSeries, ApiScrumBoard, ApiScrumBurnupUnit } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import type { ClassRole } from '@/lib/classContext';
import ScrumBoardPage, { ScrumBoardSkeleton } from '../pages/ScrumBoardPage';
import { BOARD_VIEWS } from '../config/boardViews';
import { makeBoard, makeBurnup, makeRef, makeSprint, makeStory, makeTask } from './fixtures';

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { email: 'tony@ucsc.edu', user_metadata: { full_name: 'Tony Wu' } } }),
}));
/** The viewer's role in the selected class: what the empty board's copy reads. */
const viewer = vi.hoisted(() => ({ classRole: 'student' as ClassRole | null | undefined }));
vi.mock('@/lib/classContext', () => ({ useSelectedClassRole: () => viewer.classRole }));
/** The move-in nudge switch, read through a getter so a test can turn it off. */
const nudge = vi.hoisted(() => ({ on: true }));
vi.mock('@features/connector/config/moveInNudge', () => ({
  get MOVE_IN_NUDGE_ON() {
    return nudge.on;
  },
}));
vi.mock('@/lib/api', () => ({
  api: {
    getScrumBoard: vi.fn(),
    moveScrumTask: vi.fn(),
    updateScrumTask: vi.fn(),
    refreshScrumPrStates: vi.fn(),
    updateStory: vi.fn(),
    createStory: vi.fn(),
    createScrumTask: vi.fn(),
    deleteScrumTask: vi.fn(),
    deleteScrumStory: vi.fn(),
    getScrumComments: vi.fn(),
    createScrumComment: vi.fn(),
    getScrumRepos: vi.fn(),
    addScrumRepo: vi.fn(),
    deleteScrumRepo: vi.fn(),
    updateScrumSettings: vi.fn(),
    createSprint: vi.fn(),
    addTaskDependency: vi.fn(),
    removeTaskDependency: vi.fn(),
    setStoryOrder: vi.fn(),
    getProjectDocuments: vi.fn(),
    createDocument: vi.fn(),
  },
}));
const { api } = await import('@/lib/api');

const TWO_SPRINTS = [
  makeSprint(),
  makeSprint({ id: 'sp2', name: 'Sprint 2', starts_at: '2026-08-24', ends_at: '2026-09-06' }),
];

const boardFixture = (over: Partial<ApiScrumBoard> = {}) => makeBoard({
  stories: [
    makeStory({
      id: 's1', key: 'US-1', title: 'Login flow', points: 8,
      tasks: [
        makeTask({ id: 'a', key: 'T-1', title: 'Build form', status: 'todo' }),
        makeTask({ id: 'b', key: 'T-2', title: 'Wire session', status: 'done' }),
      ],
    }),
    makeStory({ id: 's2', key: 'US-2', title: 'Roster import', tasks: [
      makeTask({ id: 'c', story_id: 's2', key: 'T-3', title: 'Parse CSV', status: 'in_progress' }),
    ] }),
  ],
  backlog: [makeStory({ id: 's9', key: 'US-9', title: 'Old idea', sprint_id: null })],
  ...over,
});

/** getScrumBoard for a board on Sprint 1 of two, with one story in Sprint 2 when that is asked for. */
const answerForSprintTwo = async (_projectId: string, sprintId?: string) =>
  sprintId === 'sp2'
    ? boardFixture({
        sprint_id: 'sp2',
        sprints: TWO_SPRINTS,
        stories: [makeStory({ id: 's3', key: 'US-3', title: 'Sprint two story', tasks: [] })],
      })
    : boardFixture({ sprints: TWO_SPRINTS });

/** Location probe: the URL the page has navigated to, query included. */
function Where() {
  const loc = useLocation();
  return <output data-testid="path">{loc.pathname + loc.search}</output>;
}

const renderAt = (entry = '/app/projects/p1/board') =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/app/projects/:projectId/board" element={<ScrumBoardPage />} />
      </Routes>
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  // Every mocked api method starts each test with no answer and no calls, so none leaks between tests.
  vi.resetAllMocks();
  viewer.classRole = 'student';
  vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture());
  vi.mocked(api.refreshScrumPrStates).mockResolvedValue({ updated: {} });
  vi.mocked(api.getScrumComments).mockResolvedValue({ comments: [] });
  vi.mocked(api.getScrumRepos).mockResolvedValue({ repos: [] });
});

describe('ScrumBoardPage tabs', () => {
  it('renders the full-width sub-views, the documents among them', async () => {
    renderAt();
    await screen.findByRole('tab', { name: 'Board' });
    expect(BOARD_VIEWS).toEqual(['board', 'backlog', 'burnup', 'documents']);
    ['Board', 'Backlog', 'Burnup', 'Documents'].forEach((label) => {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    });
  });

  it('defaults to Board and follows ?view=', async () => {
    renderAt('/app/projects/p1/board?view=burnup');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Burnup' })).toHaveAttribute('aria-selected', 'true'));
  });

  it('falls back to Board for an unknown view', async () => {
    renderAt('/app/projects/p1/board?view=nonsense');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Board' })).toHaveAttribute('aria-selected', 'true'));
  });

  it('switches tabs and shows that tab’s content', async () => {
    renderAt();
    await screen.findByText('Login flow');

    await userEvent.click(screen.getByRole('tab', { name: 'Backlog' }));
    expect(await screen.findByText('Old idea')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Burnup' }));
    expect(await screen.findByText('Cumulative burnup')).toBeInTheDocument();
  });

  it("lists the team's documents on ?view=documents, with Start for a team member", async () => {
    vi.mocked(api.getProjectDocuments).mockResolvedValue({
      documents: [{ kind: 'release_summary', title: 'Release summary', sprint: null, document: null }],
    });
    renderAt('/app/projects/p1/board?view=documents');
    const panel = await screen.findByRole('tabpanel', { name: 'Documents' });
    expect(await within(panel).findByRole('rowheader', { name: 'Release summary' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Start Release summary' })).toBeInTheDocument();
    expect(api.getProjectDocuments).toHaveBeenCalledWith('p1');
  });

  it('offers staff no Start', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({ access: 'staff' }));
    vi.mocked(api.getProjectDocuments).mockResolvedValue({
      documents: [{ kind: 'release_summary', title: 'Release summary', sprint: null, document: null }],
    });
    renderAt('/app/projects/p1/board?view=documents');
    const panel = await screen.findByRole('tabpanel', { name: 'Documents' });
    await within(panel).findByRole('rowheader', { name: 'Release summary' });
    expect(within(panel).queryByRole('button', { name: /Start/ })).not.toBeInTheDocument();
  });
});

describe('ScrumBoardPage board view', () => {
  it('shows the story strip and every sprint task on the columns', async () => {
    renderAt();
    expect(await screen.findByText('Login flow')).toBeInTheDocument();
    expect(screen.getByText('Roster import')).toBeInTheDocument();
    expect(screen.getByText('Build form')).toBeInTheDocument();
    expect(screen.getByText('Parse CSV')).toBeInTheDocument();
  });

  it('counts progress in hours on an hours board', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({
      project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: 'hours' },
      stories: [makeStory({ id: 's1', key: 'US-1', title: 'Login flow', points: 8, tasks: [
        makeTask({ id: 'a', key: 'T-1', title: 'Build form', status: 'todo', estimate_hours: 3 }),
        makeTask({ id: 'b', key: 'T-2', title: 'Wire session', status: 'done', estimate_hours: 5, points: 3 }),
      ] })],
    }));
    renderAt();
    expect(await screen.findByText('1/2 tasks · 5/8h')).toBeInTheDocument();
    const head = screen.getByRole('region', { name: 'Done column' }).querySelector('.gt-board__pts');
    expect(head).toHaveTextContent(/^5h$/);
  });

  it('renders the points labels for a board that counts points', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({
      stories: [makeStory({ id: 's1', key: 'US-1', title: 'Login flow', points: 8, tasks: [
        makeTask({ id: 'b', key: 'T-2', title: 'Wire session', status: 'done', estimate_hours: 5, points: 3 }),
      ] })],
    }));
    renderAt();
    expect(await screen.findByText('1/1 tasks · 3/8 pts')).toBeInTheDocument();
    const head = screen.getByRole('region', { name: 'Done column' }).querySelector('.gt-board__pts');
    expect(head).toHaveTextContent(/^3 pts$/);
  });

  it('filters the columns to one story and clears again', async () => {
    renderAt();
    await screen.findByText('Login flow');

    await userEvent.click(screen.getByRole('button', { name: /Login flow/ }));
    expect(screen.queryByText('Parse CSV')).not.toBeInTheDocument();  // other story's task hidden
    expect(screen.getByText('Build form')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /show all/i }));
    expect(await screen.findByText('Parse CSV')).toBeInTheDocument();
  });
});

describe('ScrumBoardPage story detail', () => {
  it('opens the task itself, not its story, and goes back to the story', async () => {
    renderAt();
    await userEvent.click(await screen.findByText('Build form'));

    // The task's own editor, with the parent story only as a back reference.
    const editor = await screen.findByRole('dialog');
    expect(within(editor).getByRole('heading', { name: /edit t-1/i })).toBeInTheDocument();
    expect(within(editor).getByLabelText('Title')).toHaveValue('Build form');
    // Never both at once.
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    await userEvent.click(within(editor).getByRole('button', { name: /back to US-1 Login flow/i }));
    const story = await screen.findByRole('dialog');
    expect(within(story).getByText('Login flow')).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    await userEvent.click(within(story).getByRole('button', { name: /close story/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens a story from its card without opening any task', async () => {
    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'Open US-1' }));

    const story = await screen.findByRole('dialog');
    expect(within(story).getByText('TODO')).toBeInTheDocument();      // T-1's status, as text
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('opens the task straight from a ?task= deep link (mention notifications)', async () => {
    renderAt('/app/projects/p1/board?task=c');
    const dialog = await screen.findByRole('dialog');
    // The task, with its story carried only as the back reference.
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Parse CSV');
    expect(within(dialog).getByRole('button', { name: /back to US-2 Roster import/i })).toBeInTheDocument();
  });

  it("moves a task from the task editor's status select", async () => {
    vi.mocked(api.moveScrumTask).mockResolvedValue(makeTask({ id: 'a', status: 'done' }));
    renderAt();
    await userEvent.click(await screen.findByText('Build form'));
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });

    // The keyboard path for drag and drop.
    await userEvent.selectOptions(within(editor).getByLabelText('Status'), 'done');
    expect(api.moveScrumTask).toHaveBeenCalledWith('a', 'done');
  });

  it("gives staff no Status select in the task editor", async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue({ ...boardFixture(), access: 'staff' });
    renderAt('/app/projects/p1/board?task=a');
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });
    expect(within(editor).queryByLabelText('Status')).toBeNull();
  });

  it('offers no Status select for a task of a backlog story', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({
      backlog: [makeStory({
        id: 's9', key: 'US-9', title: 'Old idea', sprint_id: null,
        tasks: [makeTask({ id: 'z', story_id: 's9', key: 'T-9', title: 'Sketch it' })],
      })],
    }));
    renderAt('/app/projects/p1/board?task=z');
    const editor = await screen.findByRole('dialog', { name: /edit t-9/i });
    expect(within(editor).queryByLabelText('Status')).toBeNull();
  });

  it('moves a backlog story to the shown sprint', async () => {
    vi.mocked(api.updateStory).mockResolvedValue(makeStory({ id: 's9', sprint_id: 'sp1' }));
    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('tab', { name: 'Backlog' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Move US-9 to Sprint 1' }));
    expect(api.updateStory).toHaveBeenCalledWith('s9', { sprint_id: 'sp1' });
  });

  it('deletes a backlog story and closes it', async () => {
    vi.mocked(api.deleteScrumStory).mockResolvedValue(undefined);
    renderAt('/app/projects/p1/board?view=backlog&story=s9');
    const story = await screen.findByRole('dialog');
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({ backlog: [] }));   // the refetch

    await userEvent.click(within(story).getByRole('button', { name: 'Delete story' }));
    const confirm = within(story).getByRole('alertdialog');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete story' }));

    expect(api.deleteScrumStory).toHaveBeenCalledWith('s9');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(screen.getByTestId('path').textContent).toBe('/app/projects/p1/board?view=backlog'));
  });

  it('deleting a story also drops a stale ?task=', async () => {
    vi.mocked(api.deleteScrumStory).mockResolvedValue(undefined);
    // ?task= names no task on this board (else its editor, not the story, would be open).
    renderAt('/app/projects/p1/board?view=backlog&story=s9&task=gone');
    const story = await screen.findByRole('dialog');
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({ backlog: [] }));

    await userEvent.click(within(story).getByRole('button', { name: 'Delete story' }));
    await userEvent.click(within(within(story).getByRole('alertdialog')).getByRole('button', { name: 'Delete story' }));

    await waitFor(() =>
      expect(screen.getByTestId('path').textContent).toBe('/app/projects/p1/board?view=backlog'));
  });

  it('offers no Delete story for a sprint story', async () => {
    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'Open US-1' }));
    const story = await screen.findByRole('dialog');
    expect(within(story).queryByRole('button', { name: 'Delete story' })).toBeNull();
  });

  it('a refused delete keeps the story open and explains', async () => {
    vi.mocked(api.deleteScrumStory).mockRejectedValue(
      new Error('Move the story to the backlog before deleting it'),
    );
    renderAt('/app/projects/p1/board?view=backlog&story=s9');
    const story = await screen.findByRole('dialog');

    await userEvent.click(within(story).getByRole('button', { name: 'Delete story' }));
    await userEvent.click(within(within(story).getByRole('alertdialog')).getByRole('button', { name: 'Delete story' }));

    expect(await screen.findByText('Move the story to the backlog before deleting it')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText('Old idea')).toBeInTheDocument();
  });

  it('adds a task to the open story through the task editor', async () => {
    vi.mocked(api.createScrumTask).mockResolvedValue({ message: 'ok', task: makeTask() });
    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'Open US-1' }));
    const story = await screen.findByRole('dialog');

    await userEvent.click(within(story).getByRole('button', { name: /add task/i }));
    const editor = await screen.findByRole('dialog', { name: /new task in US-1/i });
    // The story detail is gone, not merely covered.
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await userEvent.type(within(editor).getByLabelText('Title'), 'Write docs');
    await userEvent.click(within(editor).getByRole('button', { name: 'Add task' }));

    expect(api.createScrumTask).toHaveBeenCalledWith('s1', { title: 'Write docs' });
  });
});

describe('ScrumBoardPage create story', () => {
  it('opens the editor from the header button', async () => {
    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'New Story' }));
    expect(await screen.findByRole('dialog', { name: /new story/i })).toBeInTheDocument();
  });

  it('creates the story and lands in it so tasks can be added next', async () => {
    const created = makeStory({ id: 'new1', key: 'US-9', title: 'Weather overlay', tasks: [] });
    vi.mocked(api.createStory).mockResolvedValue(created);
    vi.mocked(api.getScrumBoard).mockResolvedValue({
      ...boardFixture(), stories: [...boardFixture().stories, created],
    });

    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'New Story' }));
    await userEvent.type(screen.getByLabelText('Title'), 'Weather overlay');
    await userEvent.click(screen.getByRole('button', { name: 'Create story' }));

    expect(api.createStory).toHaveBeenCalledWith('p1', { title: 'Weather overlay', sprint_id: 'sp1' });
    // The editor closes and the new story's detail opens — the flow continues.
    const dialog = await screen.findByRole('dialog', { name: /weather overlay/i });
    expect(within(dialog).getByRole('button', { name: /add task/i })).toBeInTheDocument();
  });

  it('keeps the editor open when creation fails', async () => {
    vi.mocked(api.createStory).mockRejectedValue(new Error('offline'));
    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'New Story' }));
    await userEvent.type(screen.getByLabelText('Title'), 'Doomed');
    await userEvent.click(screen.getByRole('button', { name: 'Create story' }));

    expect(await screen.findByRole('dialog', { name: /new story/i })).toBeInTheDocument();
  });
});

describe('ScrumBoardPage story order', () => {
  /** The sprint's story cards, by key, in the order the strip shows them. */
  const strip = () => screen.getAllByRole('button', { name: /^Open US-/ }).map((b) => b.getAttribute('aria-label')!.slice(5));
  /** The backlog's rows, by key, in order. */
  const backlogRows = () => screen.getAllByRole('button', { name: /^Move US-\d+ to / }).map((b) => b.getAttribute('aria-label')!.split(' ')[1]);
  const backlogOfTwo = () => boardFixture({
    backlog: [
      makeStory({ id: 's9', key: 'US-9', title: 'Old idea', sprint_id: null }),
      makeStory({ id: 's10', key: 'US-10', title: 'Newer idea', sprint_id: null }),
    ],
  });

  it("moves a story down at once, saves the sprint's new order, and keeps focus on the story", async () => {
    let save: (v: { story_ids: string[] }) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((res) => { save = res; }));
    renderAt();
    await screen.findByText('Login flow');
    expect(strip()).toEqual(['US-1', 'US-2']);
    expect(screen.getByRole('button', { name: 'Move US-1 up' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Move US-1 down' }));

    expect(api.setStoryOrder).toHaveBeenCalledWith('p1', 'sp1', ['s2', 's1']);
    expect(strip()).toEqual(['US-2', 'US-1']);                    // before the save lands
    // Last now, so its Move down is off: focus is on its Move up, which waits for the save.
    const up = screen.getByRole('button', { name: 'Move US-1 up' });
    expect(up).toHaveFocus();
    expect(up).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(up);
    expect(api.setStoryOrder).toHaveBeenCalledTimes(1);

    await act(async () => { save({ story_ids: ['s2', 's1'] }); });
    expect(up).not.toHaveAttribute('aria-disabled');
    expect(up).toHaveFocus();
    expect(strip()).toEqual(['US-2', 'US-1']);
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
  });

  it('puts the order back when the save is refused, says why, and reloads the board', async () => {
    vi.mocked(api.setStoryOrder).mockRejectedValue(
      new ApiError(409, 'Stories changed; reload and try again', 'Request failed'),
    );
    renderAt();
    await screen.findByText('Login flow');

    await userEvent.click(screen.getByRole('button', { name: 'Move US-2 up' }));

    expect(await screen.findByText('Stories changed; reload and try again')).toBeInTheDocument();
    expect(strip()).toEqual(['US-1', 'US-2']);
    await waitFor(() => expect(api.getScrumBoard).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'Move US-2 up' })).toHaveFocus();
  });

  it("orders the backlog with a null sprint", async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(backlogOfTwo());
    vi.mocked(api.setStoryOrder).mockResolvedValue({ story_ids: ['s10', 's9'] });
    renderAt('/app/projects/p1/board?view=backlog');

    await userEvent.click(await screen.findByRole('button', { name: 'Move US-10 up' }));

    expect(api.setStoryOrder).toHaveBeenCalledWith('p1', null, ['s10', 's9']);
    expect(backlogRows()).toEqual(['US-10', 'US-9']);
    expect(screen.getByRole('button', { name: 'Move US-10 down' })).toHaveFocus();
  });

  it('leaves focus in a story the user opened while the order saved', async () => {
    let save: (v: { story_ids: string[] }) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((res) => { save = res; }));
    renderAt();
    await screen.findByText('Login flow');

    await userEvent.click(screen.getByRole('button', { name: 'Move US-1 down' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open US-2' }));
    const close = await screen.findByRole('button', { name: 'Close story' });
    await waitFor(() => expect(close).toHaveFocus());

    await act(async () => { save({ story_ids: ['s2', 's1'] }); });
    expect(close).toHaveFocus();
  });

  it('lets a keyboard user tab on while the order saves', async () => {
    let save: (v: { story_ids: string[] }) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((res) => { save = res; }));
    renderAt();
    await screen.findByText('Login flow');

    screen.getByRole('button', { name: 'Move US-2 up' }).focus();
    await userEvent.keyboard('{Enter}');                      // US-2 moves to the top
    expect(screen.getByRole('button', { name: 'Move US-2 down' })).toHaveFocus();
    await userEvent.tab();
    const next = document.activeElement;
    expect(next).not.toBe(document.body);

    await act(async () => { save({ story_ids: ['s2', 's1'] }); });
    expect(document.activeElement).toBe(next);
  });

  it('announces a saved move to screen readers, and nothing for a refused one', async () => {
    let save: (v: { story_ids: string[] }) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValueOnce(new Promise((res) => { save = res; }));
    const { container } = renderAt();
    await screen.findByText('Login flow');
    const live = container.querySelector('.scrum-board__order-status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('');

    await userEvent.click(screen.getByRole('button', { name: 'Move US-1 down' }));
    expect(live).toHaveTextContent('');                         // not before it is saved
    await act(async () => { save({ story_ids: ['s2', 's1'] }); });
    expect(live).toHaveTextContent('US-1 moved to 2 of 2');

    vi.mocked(api.setStoryOrder).mockRejectedValueOnce(
      new ApiError(409, 'Stories changed; reload and try again', 'Request failed'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Move US-1 up' }));
    expect(await screen.findByText('Stories changed; reload and try again')).toBeInTheDocument();
    expect(live).toHaveTextContent('US-1 moved to 2 of 2');     // the last saved move, unchanged
  });

  it('gives staff no order buttons, on the board or in the backlog', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue({ ...backlogOfTwo(), access: 'staff' });
    renderAt();
    await screen.findByText('Login flow');
    expect(screen.queryByRole('button', { name: /^Move US-\d+ (up|down)$/ })).toBeNull();

    await userEvent.click(screen.getByRole('tab', { name: 'Backlog' }));
    await screen.findByText('Newer idea');
    expect(screen.queryByRole('button', { name: /^Move US-\d+ (up|down)$/ })).toBeNull();
  });
});

describe('ScrumBoardPage states', () => {
  it('renders a skeleton while loading', () => {
    render(<ScrumBoardSkeleton />);
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('explains an empty sprint rather than showing bare columns', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(makeBoard({ sprints: [], sprint_id: null, stories: [] }));
    renderAt();
    expect(await screen.findByText('No sprints yet')).toBeInTheDocument();
  });

  describe('a team with no sprints: the class has no sprint schedule yet', () => {
    const MEMBER_LINE = 'This class has no sprint schedule yet. Your instructor sets it in Class Settings, or your team can create a sprint now.Create a sprint';
    const STAFF_LINE = 'This class has no sprint schedule yet. Your instructor sets it in Class Settings.';
    const INSTRUCTOR_LINE = "Set the sprint schedule in Class Settings to create this team's sprints.";
    const noSprints = (access: ApiScrumBoard['access']) =>
      makeBoard({ sprints: [], sprint_id: null, stories: [], access });
    const emptyBoardText = async () =>
      (await screen.findByRole('heading', { name: 'No sprints yet' })).parentElement!.textContent;

    it('tells the team that their instructor sets it, in Class Settings', async () => {
      vi.mocked(api.getScrumBoard).mockResolvedValue(noSprints('member'));
      renderAt();
      expect(await emptyBoardText()).toBe(`No sprints yet${MEMBER_LINE}`);
    });

    it('tells staff who cannot set it the same: a TA, the meeting TA, an instructor previewing as a student', async () => {
      vi.mocked(api.getScrumBoard).mockResolvedValue(noSprints('staff'));
      viewer.classRole = 'ta';
      const { unmount } = renderAt();
      expect(await emptyBoardText()).toBe(`No sprints yet${STAFF_LINE}`);
      unmount();

      viewer.classRole = 'student';   // previewing: the selected class reads as a student's
      renderAt();
      expect(await emptyBoardText()).toBe(`No sprints yet${STAFF_LINE}`);
    });

    it("tells the class's instructor to set it in Class Settings", async () => {
      vi.mocked(api.getScrumBoard).mockResolvedValue(noSprints('staff'));
      viewer.classRole = 'instructor';
      renderAt();
      expect(await emptyBoardText()).toBe(`No sprints yet${INSTRUCTOR_LINE}`);
    });

    it('needs the board’s staff access as well: a team member sees the team’s line in a class they teach', async () => {
      // The board names no class, so the role is the selected class's; the board says they are on the team.
      vi.mocked(api.getScrumBoard).mockResolvedValue(noSprints('member'));
      viewer.classRole = 'instructor';
      renderAt();
      expect(await emptyBoardText()).toBe(`No sprints yet${MEMBER_LINE}`);
    });
  });

  it('surfaces a load failure', async () => {
    vi.mocked(api.getScrumBoard).mockRejectedValue(new Error('backend unreachable'));
    renderAt();
    expect(await screen.findByText('Unable to load the board')).toBeInTheDocument();
    expect(screen.getByText('backend unreachable')).toBeInTheDocument();
  });

  it('hides write affordances from staff viewers', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue({ ...boardFixture(), access: 'staff' });
    renderAt();
    await screen.findByText('Login flow');
    expect(screen.getByRole('button', { name: 'New Story' })).toBeDisabled();
    // Switching sprints is a read: staff keep the picker.
    expect(screen.getByRole('button', { name: 'Sprint: Sprint 1' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Sprint: Sprint 1' }));
    expect(screen.queryByRole('menuitem', { name: 'New sprint' })).not.toBeInTheDocument();
  });
});

describe('ScrumBoardPage move-in notice', () => {
  const NOTICE = 'Already running sprints somewhere else?';
  const INVITED = { connector_ready: true, import_window_open: true, has_imported_stories: false };
  /** Whether the connector's ⓘ is pulsing: ConnectAssistant marks the trigger's wrapper while it does. */
  const pulsing = () =>
    screen.getByRole('button', { name: 'Connect an AI assistant' }).closest('.connect-assistant-trigger--pulse') !==
    null;

  beforeEach(() => {
    localStorage.clear();
    nudge.on = true;
  });

  it("pulses the connector's ⓘ while the connector is ready, window or not", async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({ ...INVITED, import_window_open: false }));
    renderAt();

    await screen.findByRole('tab', { name: 'Board' });
    expect(pulsing()).toBe(true);
  });

  it("doesn't pulse the ⓘ while the connector isn't ready", async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({ ...INVITED, connector_ready: false }));
    renderAt();

    await screen.findByRole('tab', { name: 'Board' });
    expect(pulsing()).toBe(false);
  });

  it('shows neither the notice nor the pulse with the nudge turned off', async () => {
    nudge.on = false;
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture(INVITED));
    renderAt();

    await screen.findByRole('tab', { name: 'Board' });
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    expect(pulsing()).toBe(false);
  });

  it('invites a team member while the connector is ready and the window is open', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture(INVITED));
    renderAt();

    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
  });

  it.each<[string, Partial<ApiScrumBoard>]>([
    ['the connector is not ready', { ...INVITED, connector_ready: false }],
    ['the window has closed', { ...INVITED, import_window_open: false }],
    ['the team has already imported', { ...INVITED, has_imported_stories: true }],
    ['the viewer is staff', { ...INVITED, access: 'staff' }],
  ])('stays away when %s', async (_why, over) => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture(over));
    renderAt();

    await screen.findByRole('tab', { name: 'Board' });
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('opens the connector popover with focus on its button, and Enter leaves it open', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture(INVITED));
    renderAt();

    const connect = await screen.findByRole('button', { name: 'Connect your assistant' });
    expect(pulsing()).toBe(true);
    await user.click(connect);

    expect(screen.getByRole('dialog', { name: 'Fill this board from your AI assistant' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect an AI assistant' })).toHaveFocus();
    expect(pulsing()).toBe(false); // opening it from the notice counts as the click

    connect.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('dialog', { name: 'Fill this board from your AI assistant' })).toBeInTheDocument();
  });
});

describe('ScrumBoardPage new sprint', () => {
  const NO_SPRINTS = () => boardFixture({ sprints: [], sprint_id: null, stories: [] });
  const SPRINT_1 = makeSprint({ id: 'sp-new', status: 'planned' });

  it('creates the first sprint from the empty board and shows it', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(async (_p: string, sprintId?: string) =>
      sprintId === 'sp-new' || vi.mocked(api.createSprint).mock.calls.length > 0
        ? boardFixture({ sprints: [SPRINT_1], sprint_id: 'sp-new', stories: [] })
        : NO_SPRINTS());
    vi.mocked(api.createSprint).mockResolvedValue(SPRINT_1);
    renderAt();

    await userEvent.click(await screen.findByRole('button', { name: 'Create a sprint' }));
    const dialog = screen.getByRole('dialog', { name: 'New sprint' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Sprint 1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create sprint' }));

    expect(api.createSprint).toHaveBeenCalledWith('p1', expect.objectContaining({ name: 'Sprint 1' }));
    const [, body] = vi.mocked(api.createSprint).mock.calls[0];
    expect(body.starts_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.ends_at > body.starts_at).toBe(true);
    await waitFor(() => expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp-new', undefined));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New sprint' })).not.toBeInTheDocument());
    expect(screen.queryByText('No sprints yet')).not.toBeInTheDocument();
  });

  it("offers no New sprint once the team holds all of its class's sprints", async () => {
    const atLimit = boardFixture();
    vi.mocked(api.getScrumBoard).mockResolvedValue({
      ...atLimit, project: { ...atLimit.project, sprint_limit: atLimit.sprints.length },
    });
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Sprint: Sprint 1' }));
    expect(screen.queryByRole('menuitem', { name: 'New sprint' })).not.toBeInTheDocument();
  });

  it('still offers New sprint below the class limit', async () => {
    const belowLimit = boardFixture();
    vi.mocked(api.getScrumBoard).mockResolvedValue({
      ...belowLimit, project: { ...belowLimit.project, sprint_limit: belowLimit.sprints.length + 1 },
    });
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Sprint: Sprint 1' }));
    expect(screen.getByRole('menuitem', { name: 'New sprint' })).toBeInTheDocument();
  });

  it("opens from the sprint picker's menu and refuses a blank name", async () => {
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Sprint: Sprint 1' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'New sprint' }));
    const dialog = screen.getByRole('dialog', { name: 'New sprint' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Sprint 2');   // after the board's one sprint
    await userEvent.clear(within(dialog).getByLabelText('Name'));

    expect(within(dialog).getByText('Give the sprint a name.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Create sprint' })).toBeDisabled();
    expect(api.createSprint).not.toHaveBeenCalled();
  });

  it('keeps the form open when the sprint is refused', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(NO_SPRINTS());
    vi.mocked(api.createSprint).mockRejectedValue(new Error('A sprint ends on or after it starts'));
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Create a sprint' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create sprint' }));

    expect(await screen.findByText('A sprint ends on or after it starts')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'New sprint' })).toBeInTheDocument();
  });

  it('offers staff no way to create a sprint on an empty board', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue({ ...NO_SPRINTS(), access: 'staff' });
    renderAt();
    expect(await screen.findByText('No sprints yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create a sprint' })).not.toBeInTheDocument();
  });
});

describe('ScrumBoardPage sprint picker', () => {
  it('switches sprints from the picker and hands focus back to it', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(answerForSprintTwo);
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Sprint: Sprint 1' }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: /^Sprint 2/ }));

    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp2', undefined);
    expect(await screen.findByText('Sprint two story')).toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'Sprint: Sprint 2' });
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('ScrumBoardPage burnup unit', () => {
  const series = (scope: number[], completed: number[]): ApiBurnupSeries => ({
    labels: scope.map((_, i) => `Day ${i + 1}`), scope, completed, subtitle: null,
  });
  /** A sprint whose tasks all have points: it draws in either unit, points by default. */
  const bothUnits = (unit: ApiScrumBurnupUnit) => makeBurnup({
    unit, units_available: ['points', 'hours'], tasks_without_points: 0,
    sprint: unit === 'hours' ? series([20, 20], [4, 12]) : series([8, 8], [0, 3]),
  });
  /** Sprint 1 draws in either unit and Sprint 2 in hours only; each answers in the unit asked for. */
  const answerByUnit = async (_projectId: string, sprintId?: string, unit?: ApiScrumBurnupUnit) =>
    sprintId === 'sp2'
      ? boardFixture({ sprint_id: 'sp2', sprints: TWO_SPRINTS, burnup: makeBurnup({ tasks_without_points: 2 }) })
      : boardFixture({ sprints: TWO_SPRINTS, burnup: bothUnits(unit ?? 'points') });
  const NUDGE = 'Burnup in hours · Add points to tasks for a points burnup';
  const sprintStat = (container: HTMLElement) => container.querySelector('.gt-burnup__stat');

  it('says why the burnup is in hours, and how many tasks have no points', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({ burnup: makeBurnup({ tasks_without_points: 7 }) }));
    renderAt('/app/projects/p1/board?view=burnup');
    expect(await screen.findByText(`${NUDGE} (7 tasks without points)`)).toBeInTheDocument();
    // Points can't be drawn: nothing to toggle.
    expect(screen.queryByRole('radiogroup', { name: 'Burnup unit' })).toBeNull();
  });

  it('counts one task without points in the singular, and leaves the count out when there is none', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({ burnup: makeBurnup({ tasks_without_points: 1 }) }));
    const { unmount } = renderAt('/app/projects/p1/board?view=burnup');
    expect(await screen.findByText(`${NUDGE} (1 task without points)`)).toBeInTheDocument();
    unmount();

    // A sprint with no tasks yet draws in hours too.
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({ burnup: makeBurnup({ tasks_without_points: 0 }) }));
    renderAt('/app/projects/p1/board?view=burnup');
    expect(await screen.findByText(NUDGE)).toBeInTheDocument();
  });

  it('offers Points and Hours when the sprint can draw both, and redraws in hours with focus back on the toggle', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(answerByUnit);
    const { container } = renderAt('/app/projects/p1/board?view=burnup');
    const toggle = await screen.findByRole('radiogroup', { name: 'Burnup unit' });
    expect(within(toggle).getByRole('radio', { name: 'Points' })).toHaveAttribute('aria-checked', 'true');
    expect(sprintStat(container)).toHaveTextContent(/^3\/8 pts$/);
    expect(screen.queryByText(new RegExp(`^${NUDGE}`))).toBeNull();

    await userEvent.click(within(toggle).getByRole('radio', { name: 'Hours' }));
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', 'hours');
    const hours = await screen.findByRole('radio', { name: 'Hours', checked: true });
    expect(sprintStat(container)).toHaveTextContent(/^12\/20 h$/);
    // The user chose hours; every task has points, so there is nothing to nudge about.
    expect(screen.queryByText(new RegExp(`^${NUDGE}`))).toBeNull();
    // The reload put the skeleton where the toggle was: focus comes back to it.
    await waitFor(() => expect(hours).toHaveFocus());

    await userEvent.click(screen.getByRole('radio', { name: 'Points' }));
    // Points is the server's default on a project that counts points.
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', undefined);
    expect(await screen.findByRole('radio', { name: 'Points', checked: true })).toBeInTheDocument();
  });

  it('draws points on a project that counts hours, once Points is pressed', async () => {
    // As the server answers there: hours unless the request names points.
    vi.mocked(api.getScrumBoard).mockImplementation(async (_projectId, _sprintId, unit) => boardFixture({
      project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: 'hours' },
      burnup: bothUnits(unit ?? 'hours'),
    }));
    const { container } = renderAt('/app/projects/p1/board?view=burnup');
    await screen.findByRole('radio', { name: 'Hours', checked: true });
    expect(sprintStat(container)).toHaveTextContent(/^12\/20 h$/);

    await userEvent.click(screen.getByRole('radio', { name: 'Points' }));
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', 'points');
    expect(await screen.findByRole('radio', { name: 'Points', checked: true })).toBeInTheDocument();
    expect(sprintStat(container)).toHaveTextContent(/^3\/8 pts$/);
  });

  it('asks for the next sprint without the unit chosen for the last one', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(answerByUnit);
    renderAt('/app/projects/p1/board?view=burnup');
    await userEvent.click(await screen.findByRole('radio', { name: 'Hours' }));
    await screen.findByRole('radio', { name: 'Hours', checked: true });

    await userEvent.click(screen.getByRole('button', { name: 'Sprint: Sprint 1' }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: /^Sprint 2/ }));
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp2', undefined);
    expect(await screen.findByText(`${NUDGE} (2 tasks without points)`)).toBeInTheDocument();
  });

  it("counts the sprint picker's rows in the burnup's unit", async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({
      sprints: [makeSprint({
        progress: { tasks_done: 3, tasks_total: 5, points_done: 0, points_total: 0, hours_done: 12, hours_total: 20 },
      })],
    }));
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Sprint: Sprint 1' }));
    expect(screen.getByRole('menuitemradio', { name: /^Sprint 1/ })).toHaveTextContent('3/5 tasks · 12/20 h');
  });

  it('shows no points note on an hours board, whose burnup is in hours by default', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({
      project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: 'hours' },
      burnup: makeBurnup({ tasks_without_points: 3 }),
    }));
    renderAt('/app/projects/p1/board?view=burnup');
    await screen.findByText('Cumulative burnup');
    expect(screen.queryByText(new RegExp(`^${NUDGE}`))).toBeNull();
  });

  it.each([
    { sprint: false, cumulative: false, notes: 0 },
    { sprint: false, cumulative: true, notes: 1 },
    { sprint: true, cumulative: true, notes: 2 },
  ])('notes imported work on the charts it rebuilt: $notes', async ({ sprint, cumulative, notes }) => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({
      burnup: makeBurnup({
        sprint: { ...series([8, 8], [0, 3]), imported: sprint },
        cumulative: { ...series([8], [3]), imported: cumulative },
      }),
    }));
    renderAt('/app/projects/p1/board?view=burnup');
    await screen.findByText('Cumulative burnup');
    expect(screen.queryAllByText('Includes imported work')).toHaveLength(notes);
  });
});

describe('ScrumBoardPage starting a task without hours', () => {
  const ALERT = 'Estimate this task before it starts';
  const TASK_BLOCKED = 'Finish the tasks this one depends on first';
  /** An hours board: T-1 (task a) in To do with no hours, T-3 (task c) under way with 2. */
  const hoursBoard = () => boardFixture({
    project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: 'hours' },
    stories: [makeStory({ id: 's1', key: 'US-1', title: 'Login flow', points: 8, tasks: [
      makeTask({ id: 'a', key: 'T-1', title: 'Build form', status: 'todo', estimate_hours: null }),
      makeTask({ id: 'c', key: 'T-3', title: 'Parse CSV', status: 'in_progress', estimate_hours: 2 }),
    ] })],
  });
  const column = (label: string) => screen.getByRole('region', { name: `${label} column` });
  /** Drag the card titled `title` onto the `label` column, as ScrumBoard's own tests do. */
  const drag = (title: string, label: string) => {
    const store: Record<string, string> = {};
    const dataTransfer = {
      setData: (k: string, v: string) => { store[k] = v; },
      getData: (k: string) => store[k] ?? '',
      effectAllowed: '',
    };
    const card = screen.getByText(title).closest('.gt-board__drag')!;
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(column(label), { dataTransfer });
    fireEvent.drop(column(label), { dataTransfer });
  };

  beforeEach(() => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(hoursBoard());
  });

  it('opens the editor on the hours field when an unestimated task is dropped outside TODO', async () => {
    renderAt();
    await screen.findByText('Build form');
    drag('Build form', 'In Progress');

    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });
    expect(within(editor).getByText(ALERT)).toBeInTheDocument();
    expect(within(editor).getByLabelText('Status')).toHaveValue('in_progress');
    const box = within(editor).getByLabelText('Time estimate');
    await waitFor(() => expect(box).toHaveFocus());
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(api.moveScrumTask).not.toHaveBeenCalled();
    expect(within(column('TODO')).getByText('Build form')).toBeInTheDocument();
  });

  it('saves the hours, then moves', async () => {
    vi.mocked(api.updateScrumTask).mockResolvedValue(
      makeTask({ id: 'a', key: 'T-1', title: 'Build form', status: 'todo', estimate_hours: 3 }),
    );
    const moved = makeTask({ id: 'a', key: 'T-1', title: 'Build form', status: 'in_progress', estimate_hours: 3 });
    vi.mocked(api.moveScrumTask).mockImplementation(async () => {
      // The board loads again once the move is in: from then on the server has the task under way.
      const next = hoursBoard();
      next.stories[0].tasks[0] = moved;
      vi.mocked(api.getScrumBoard).mockResolvedValue(next);
      return moved;
    });
    renderAt();
    await screen.findByText('Build form');
    drag('Build form', 'In Progress');
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });

    await userEvent.type(within(editor).getByLabelText('Time estimate'), '3');
    await userEvent.click(within(editor).getByRole('button', { name: 'Save task' }));

    await waitFor(() => expect(api.moveScrumTask).toHaveBeenCalledWith('a', 'in_progress'));
    expect(api.updateScrumTask).toHaveBeenCalledWith('a', expect.objectContaining({ estimate_hours: 3 }));
    expect(vi.mocked(api.updateScrumTask).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(api.moveScrumTask).mock.invocationCallOrder[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(column('In Progress')).getByText('Build form')).toBeInTheDocument();
  });

  it('leaves the task in TODO when the editor is cancelled', async () => {
    renderAt();
    await screen.findByText('Build form');
    drag('Build form', 'Done');
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });

    await userEvent.click(within(editor).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.updateScrumTask).not.toHaveBeenCalled();
    expect(api.moveScrumTask).not.toHaveBeenCalled();
    expect(within(column('TODO')).getByText('Build form')).toBeInTheDocument();
  });

  it('opens a fresh editor, with no alert, when the task is opened again after a cancel', async () => {
    renderAt();
    await screen.findByText('Build form');
    drag('Build form', 'Done');
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));

    await userEvent.click(screen.getByText('Build form'));
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });
    expect(within(editor).queryByText(ALERT)).toBeNull();
    expect(within(editor).getByLabelText('Status')).toHaveValue('todo');
  });

  it('keeps the hours when the move is then refused', async () => {
    vi.mocked(api.updateScrumTask).mockResolvedValue(
      makeTask({ id: 'a', key: 'T-1', title: 'Build form', status: 'todo', estimate_hours: 3 }),
    );
    vi.mocked(api.moveScrumTask).mockRejectedValue(
      new ApiError(409, TASK_BLOCKED, 'Request failed with status 409', 'task_blocked'),
    );
    renderAt();
    await screen.findByText('Build form');
    // The reload behind the refusal: the server's copy, hours saved.
    vi.mocked(api.getScrumBoard).mockResolvedValue(boardFixture({
      project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: 'hours' },
      stories: [makeStory({ id: 's1', key: 'US-1', title: 'Login flow', points: 8, tasks: [
        makeTask({ id: 'a', key: 'T-1', title: 'Build form', status: 'todo', estimate_hours: 3 }),
      ] })],
    }));
    drag('Build form', 'In Progress');
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });
    await userEvent.type(within(editor).getByLabelText('Time estimate'), '3');
    await userEvent.click(within(editor).getByRole('button', { name: 'Save task' }));

    expect(await screen.findByText(TASK_BLOCKED)).toBeInTheDocument();
    const todo = column('TODO');
    expect(within(todo).getByText('Build form')).toBeInTheDocument();
    expect(within(todo).getByText('3h', { selector: '.gt-estimate' })).toBeInTheDocument();
  });

  it('moves an estimated task at once', async () => {
    vi.mocked(api.moveScrumTask).mockResolvedValue(
      makeTask({ id: 'c', key: 'T-3', title: 'Parse CSV', status: 'done', estimate_hours: 2 }),
    );
    renderAt();
    await screen.findByText('Parse CSV');
    drag('Parse CSV', 'Done');
    await waitFor(() => expect(api.moveScrumTask).toHaveBeenCalledWith('c', 'done'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('ScrumBoardPage deep links (global search)', () => {
  it('opens the story named by ?story= once the board has loaded', async () => {
    renderAt('/app/projects/p1/board?story=s2');
    const story = await screen.findByRole('dialog');
    expect(within(story).getByText('Roster import')).toBeInTheDocument();
  });

  it('opens a backlog story from ?view=backlog&story=', async () => {
    renderAt('/app/projects/p1/board?view=backlog&story=s9');
    const story = await screen.findByRole('dialog');
    expect(within(story).getByText('Old idea')).toBeInTheDocument();
  });

  it('switches to the sprint named by ?sprint=, drops the param, and then opens the story', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(answerForSprintTwo);
    renderAt('/app/projects/p1/board?sprint=sp2&story=s3');
    const story = await screen.findByRole('dialog');
    expect(within(story).getByText('Sprint two story')).toBeInTheDocument();
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp2', undefined);
    // The picker names the sprint, but nothing had focus to give back to it.
    expect(screen.getByRole('button', { name: 'Sprint: Sprint 2' })).not.toHaveFocus();
  });

  it('ignores an unknown ?sprint= and keeps the default board', async () => {
    renderAt('/app/projects/p1/board?sprint=nope');
    await screen.findByRole('tab', { name: 'Board' });
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/app/projects/p1/board'));
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Login flow')).toBeInTheDocument();
  });

  it('drops a ?sprint= naming the sprint already shown, without fetching the board again', async () => {
    renderAt('/app/projects/p1/board?sprint=sp1&story=s1');
    const story = await screen.findByRole('dialog');
    expect(within(story).getByText('Login flow')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('path').textContent).toBe('/app/projects/p1/board?story=s1'));
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
  });

  it('closing the story clears ?story= and leaves the view alone', async () => {
    renderAt('/app/projects/p1/board?view=backlog&story=s9');
    const story = await screen.findByRole('dialog');
    await userEvent.click(within(story).getByRole('button', { name: /close story/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('tab', { name: 'Backlog' })).toHaveAttribute('aria-selected', 'true');
  });

  // Left in the URL, ?sprint= would pull the board back to that sprint whenever the user
  // picked another one in the sprint picker.
  it('consumes ?sprint= once: one sprint switch, then the param leaves the URL', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(answerForSprintTwo);
    renderAt('/app/projects/p1/board?sprint=sp2&story=s3');
    await screen.findByRole('dialog');
    await waitFor(() =>
      expect(screen.getByTestId('path').textContent).toBe('/app/projects/p1/board?story=s3'));
    expect(api.getScrumBoard).toHaveBeenCalledTimes(2);
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp2', undefined);
  });
});

describe('ScrumBoardPage dependencies', () => {
  // T-1 (Sprint 1) depends on T-8, in Sprint 2, and on T-9, in the backlog.
  const IN_SPRINT_TWO = makeRef({
    id: 'x', key: 'T-8', title: 'Sprint two task', story_id: 's3', story_key: 'US-3', sprint_id: 'sp2',
  });
  const IN_BACKLOG = makeRef({
    id: 'z', key: 'T-9', title: 'Sketch it', story_id: 's9', story_key: 'US-9', sprint_id: null,
  });
  /** In the index only: what the picker can still offer T-1. */
  const SPARE = makeRef({
    id: 'w', key: 'T-7', title: 'Spare', story_id: 's3', story_key: 'US-3', sprint_id: 'sp2',
  });
  const backlog = [makeStory({
    id: 's9', key: 'US-9', title: 'Old idea', sprint_id: null,
    tasks: [makeTask({ id: 'z', story_id: 's9', key: 'T-9', title: 'Sketch it' })],
  })];
  const answer = async (_projectId: string, sprintId?: string) =>
    sprintId === 'sp2'
      ? boardFixture({
          sprint_id: 'sp2', sprints: TWO_SPRINTS, backlog,
          stories: [makeStory({
            id: 's3', key: 'US-3', title: 'Sprint two story', sprint_id: 'sp2',
            tasks: [makeTask({ id: 'x', story_id: 's3', key: 'T-8', title: 'Sprint two task' })],
          })],
        })
      : boardFixture({
          sprints: TWO_SPRINTS, backlog, task_index: [SPARE, IN_SPRINT_TWO, IN_BACKLOG],
          stories: [makeStory({
            id: 's1', key: 'US-1', title: 'Login flow', points: 8,
            tasks: [makeTask({
              id: 'a', key: 'T-1', title: 'Build form', depends_on: [IN_SPRINT_TWO, IN_BACKLOG],
            })],
          })],
        });

  it('opens a dependency in another sprint by switching the board to it', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(answer);
    renderAt('/app/projects/p1/board?task=a');
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });

    await userEvent.click(within(editor).getByRole('button', { name: 'T-8' }));
    const next = await screen.findByRole('dialog', { name: /edit t-8/i });
    expect(within(next).getByLabelText('Title')).toHaveValue('Sprint two task');
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp2', undefined);
    // ?sprint= did its job and left: the picker is free to move on.
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/app/projects/p1/board?task=x'));
  });

  it('opens a backlog dependency in place, without reloading the board', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(answer);
    renderAt('/app/projects/p1/board?task=a');
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });

    await userEvent.click(within(editor).getByRole('button', { name: 'T-9' }));
    const next = await screen.findByRole('dialog', { name: /edit t-9/i });
    expect(within(next).getByLabelText('Title')).toHaveValue('Sketch it');
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('path').textContent).toBe('/app/projects/p1/board?task=z');
  });

  it('adds and removes dependencies from the task editor, reloading the board', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(answer);
    vi.mocked(api.addTaskDependency).mockResolvedValue({ message: 'Dependency added', depends_on: [] });
    vi.mocked(api.removeTaskDependency).mockResolvedValue(undefined);
    renderAt('/app/projects/p1/board?task=a');
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });

    await userEvent.selectOptions(within(editor).getByLabelText('Add a dependency'), 'w');
    await userEvent.click(within(editor).getByRole('button', { name: 'Add' }));
    expect(api.addTaskDependency).toHaveBeenCalledWith('a', 'w');
    await waitFor(() => expect(api.getScrumBoard).toHaveBeenCalledTimes(2));

    await userEvent.click(within(editor).getByRole('button', { name: 'Remove dependency on T-9' }));
    expect(api.removeTaskDependency).toHaveBeenCalledWith('a', 'z');
    await waitFor(() => expect(api.getScrumBoard).toHaveBeenCalledTimes(3));
  });

  it('gives staff the lists without the controls', async () => {
    vi.mocked(api.getScrumBoard).mockImplementation(async (projectId, sprintId) => ({ ...await answer(projectId, sprintId), access: 'staff' }));
    renderAt('/app/projects/p1/board?task=a');
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });
    expect(within(editor).getByRole('button', { name: 'T-8' })).toBeInTheDocument();
    expect(within(editor).queryByLabelText('Add a dependency')).toBeNull();
    expect(within(editor).queryByRole('button', { name: /^Remove dependency/ })).toBeNull();
  });
});

// setSearchParams does not queue like setState: two calls in one event both start from that
// render's params and the last one wins. These handlers change two params at once.
describe('ScrumBoardPage URL params: one navigation per event', () => {
  it('opening a task from its story, then closing the editor, returns to the board', async () => {
    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'Open US-1' }));
    const story = await screen.findByRole('dialog');
    await userEvent.click(within(story).getByRole('button', { name: 'Build form' }));
    const editor = await screen.findByRole('dialog', { name: /edit t-1/i });
    await userEvent.click(within(editor).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('cancelling a new task returns to the board, not the story', async () => {
    renderAt();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'Open US-1' }));
    const story = await screen.findByRole('dialog');
    await userEvent.click(within(story).getByRole('button', { name: /add task/i }));
    const editor = await screen.findByRole('dialog', { name: /new task in US-1/i });
    await userEvent.click(within(editor).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closing a story also drops a ?task= that names no task on this board', async () => {
    renderAt('/app/projects/p1/board?task=gone');
    await screen.findByText('Roster import');
    await userEvent.click(screen.getByRole('button', { name: 'Open US-2' }));
    const story = await screen.findByRole('dialog');
    await userEvent.click(within(story).getByRole('button', { name: /close story/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('path').textContent).toBe('/app/projects/p1/board');
  });
});

/**
 * The board at `/app/projects/p1/board`, recording how many dialogs are on screen after each
 * commit (a Profiler reports a commit once the DOM is updated).
 */
function renderCountingDialogs() {
  const dialogsPerCommit: number[] = [];
  render(
    <Profiler id="board" onRender={() => { dialogsPerCommit.push(document.querySelectorAll('[role="dialog"]').length); }}>
      <MemoryRouter initialEntries={['/app/projects/p1/board']}>
        <Routes>
          <Route path="/app/projects/:projectId/board" element={<ScrumBoardPage />} />
        </Routes>
      </MemoryRouter>
    </Profiler>,
  );
  return dialogsPerCommit;
}

// A swap that closes one modal with local state and opens the next through the URL commits in two
// steps unless both share a transition (the router navigates in one): one commit with no modal.
describe('ScrumBoardPage modal swaps never commit an empty screen', () => {
  it('back from a new task closes the editor and opens the story in one commit', async () => {
    const dialogsPerCommit = renderCountingDialogs();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'Open US-1' }));
    const story = await screen.findByRole('dialog');
    await userEvent.click(within(story).getByRole('button', { name: /add task/i }));
    const editor = await screen.findByRole('dialog', { name: /new task in US-1/i });

    dialogsPerCommit.length = 0;
    await userEvent.click(within(editor).getByRole('button', { name: 'Back to US-1 Login flow' }));
    expect(await screen.findByRole('button', { name: /close story/i })).toBeInTheDocument();
    expect(dialogsPerCommit.length).toBeGreaterThan(0);
    expect(dialogsPerCommit).not.toContain(0);
  });

  it('a created story replaces the new-story editor in one commit', async () => {
    const created = makeStory({ id: 'new1', key: 'US-9', title: 'Weather overlay', tasks: [] });
    vi.mocked(api.createStory).mockResolvedValue(created);
    vi.mocked(api.getScrumBoard).mockResolvedValue({
      ...boardFixture(), stories: [...boardFixture().stories, created],
    });
    const dialogsPerCommit = renderCountingDialogs();
    await screen.findByText('Login flow');
    await userEvent.click(screen.getByRole('button', { name: 'New Story' }));
    await userEvent.type(screen.getByLabelText('Title'), 'Weather overlay');

    dialogsPerCommit.length = 0;
    await userEvent.click(screen.getByRole('button', { name: 'Create story' }));
    expect(await screen.findByRole('dialog', { name: /weather overlay/i })).toBeInTheDocument();
    expect(dialogsPerCommit.length).toBeGreaterThan(0);
    expect(dialogsPerCommit).not.toContain(0);
  });
});
