import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useScrumBoard } from '../hooks/useScrumBoard';
import { findTask } from '../utils/boardReducer';
import { isBlocked } from '../utils/dependencies';
import { storyHours } from '../utils/rollups';
import { ApiError } from '@/lib/api/client';
import { ReadOnlyPreviewError } from '@/lib/previewGuard';
import type { ApiBoardStatus, ApiScrumBoard, ApiScrumBurnupUnit, ApiScrumStory, ApiScrumTask } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { makeBoard, makeBurnup, makeRef, makeSprint, makeStory, makeTask } from './fixtures';

vi.mock('@/lib/api', () => ({
  api: {
    getScrumBoard: vi.fn(),
    moveScrumTask: vi.fn(),
    refreshScrumPrStates: vi.fn(),
    updateStory: vi.fn(),
    updateScrumTask: vi.fn(),
    deleteScrumStory: vi.fn(),
    deleteScrumTask: vi.fn(),
    addTaskDependency: vi.fn(),
    removeTaskDependency: vi.fn(),
    setStoryOrder: vi.fn(),
  },
}));
const { api } = await import('@/lib/api');


beforeEach(() => {
  // Every mocked api method starts each test with no answer and no calls, so none leaks between tests.
  vi.resetAllMocks();
  vi.mocked(api.getScrumBoard).mockResolvedValue(makeBoard());
  vi.mocked(api.refreshScrumPrStates).mockResolvedValue({ updated: {} });
});

/** The server's detail for a refused move (backend TASK_BLOCKED). */
const TASK_BLOCKED = 'Finish the tasks this one depends on first';

/**
 * GT-2 (task a, in To do, three comments) depends on GT-1 (task b), which is `blocker` on this copy
 * of the board: under way by default, so GT-2 is blocked.
 */
const dependencyBoard = (blocker: ApiBoardStatus = 'in_progress') => makeBoard({
  stories: [makeStory({
    points: 8,
    tasks: [
      makeTask({
        id: 'a', key: 'GT-2', status: 'todo', comment_count: 3, moved_by: 'u1', moved_by_name: 'Tony Wu',
        moved_at: '2026-08-20T12:00:00Z', depends_on: [makeRef({ id: 'b', key: 'GT-1', status: blocker })],
      }),
      makeTask({
        id: 'b', key: 'GT-1', status: blocker,
        blocks: [makeRef({ id: 'a', key: 'GT-2', status: 'todo' })],
      }),
    ],
  })],
});

/** One sprint story whose tasks carry `first` (3 unless given) and 2 hours. */
const hoursBoard = (first = 3) => makeBoard({
  stories: [makeStory({
    points: 8,
    tasks: [makeTask({ id: 't1', estimate_hours: first }), makeTask({ id: 't2', estimate_hours: 2 })],
  })],
});

/** What the task editor sends on Save: every field, the unchanged ones included. */
const editorBody = (task: ApiScrumTask) => ({
  title: task.title,
  description_md: task.description_md,
  tags: task.tags,
  points: task.points ?? undefined,
  estimate_hours: task.estimate_hours,
  assignee_id: task.assignee_id,
  pr_url: task.pr_url,
});

describe('useScrumBoard', () => {
  it('loads the board and reports member write access', async () => {
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.board?.project.name).toBe('GrepThink');
    expect(result.current.canWrite).toBe(true);
  });

  it('denies write access to staff viewers', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(makeBoard({ access: 'staff' }));
    const { result } = renderHook(() => useScrumBoard('p1', 'TA'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.canWrite).toBe(false);
  });

  it('moves optimistically then reconciles with the server row', async () => {
    const serverTask = makeTask({ status: 'done', moved_by_name: 'Tony W.', moved_at: '2026-08-28T12:00:00Z' });
    let resolveMove: (v: ApiScrumTask) => void = () => {};
    vi.mocked(api.moveScrumTask).mockReturnValue(
      new Promise((res) => { resolveMove = res; }) as ReturnType<typeof api.moveScrumTask>,
    );

    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => { void result.current.moveTask('a', 'done'); });
    // optimistic: card already reads as done, attributed to the viewer
    await waitFor(() => expect(result.current.board!.stories[0].tasks[0].status).toBe('done'));
    expect(result.current.board!.stories[0].tasks[0].moved_by_name).toBe('Tony Wu');

    await act(async () => { resolveMove(serverTask); });
    expect(result.current.board!.stories[0].tasks[0].moved_by_name).toBe('Tony W.');
  });

  it('attributes the optimistic move to the board member name, not the auth fallback', async () => {
    vi.mocked(api.moveScrumTask).mockReturnValue(new Promise(() => {}) as ReturnType<typeof api.moveScrumTask>);
    // What the auth token actually carries for a student with no full_name set.
    const { result } = renderHook(() => useScrumBoard('p1', 'qa.student@grepthink.dev', 'u1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => { void result.current.moveTask('a', 'done'); });
    await waitFor(() => expect(result.current.board!.stories[0].tasks[0].status).toBe('done'));
    expect(result.current.board!.stories[0].tasks[0].moved_by_name).toBe('Tony Wu');
  });

  it('falls back to the given name when the viewer is not a project member', async () => {
    vi.mocked(api.moveScrumTask).mockReturnValue(new Promise(() => {}) as ReturnType<typeof api.moveScrumTask>);
    const { result } = renderHook(() => useScrumBoard('p1', 'Dr. Instructor', 'staff-9'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => { void result.current.moveTask('a', 'done'); });
    await waitFor(() => expect(result.current.board!.stories[0].tasks[0].status).toBe('done'));
    expect(result.current.board!.stories[0].tasks[0].moved_by_name).toBe('Dr. Instructor');
  });

  it('a slow earlier points write cannot overwrite a newer one', async () => {
    // The reported bug: pick 13, then 5 before the first PATCH lands. The 13
    // response arrives last and used to snap the picker back to 13.
    const resolvers: Array<(v: ApiScrumStory) => void> = [];
    vi.mocked(api.updateStory).mockImplementation(
      () => new Promise((res) => { resolvers.push(res); }) as ReturnType<typeof api.updateStory>,
    );

    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => { void result.current.updateStory('s1', { points: 13 }); });
    act(() => { void result.current.updateStory('s1', { points: 5 }); });
    // Optimistically the newest choice is on screen.
    expect(result.current.board!.stories[0].points).toBe(5);

    // Server answers out of order: the stale 13 lands last.
    await act(async () => { resolvers[1](makeStory({ points: 5 })); });
    await act(async () => { resolvers[0](makeStory({ points: 13 })); });

    expect(result.current.board!.stories[0].points).toBe(5);
  });

  it('a superseded failed write does not roll back the newer value', async () => {
    const resolvers: Array<{ rej: (e: Error) => void }> = [];
    vi.mocked(api.updateStory).mockImplementation(
      () => new Promise((_res, rej) => { resolvers.push({ rej }); }) as ReturnType<typeof api.updateStory>,
    );

    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => { void result.current.updateStory('s1', { points: 13 }); });
    act(() => { void result.current.updateStory('s1', { points: 5 }); });
    await act(async () => { resolvers[0].rej(new Error('network down')); });

    // The stale failure must not restore the pre-13 snapshot over the live 5.
    expect(result.current.board!.stories[0].points).toBe(5);
  });

  it('a task save that changes its hours changes the story sum at once, before the board reloads', async () => {
    // The reload behind the save answers the server's sum.
    vi.mocked(api.getScrumBoard).mockResolvedValueOnce(hoursBoard()).mockResolvedValue(hoursBoard(8));
    let resolveSave: (v: ApiScrumTask) => void = () => {};
    vi.mocked(api.updateScrumTask).mockReturnValue(
      new Promise((res) => { resolveSave = res; }) as ReturnType<typeof api.updateScrumTask>,
    );

    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(storyHours(result.current.board!.stories[0])).toBe(5);

    act(() => { void result.current.updateTask('t1', { estimate_hours: 8 }); });
    expect(storyHours(result.current.board!.stories[0])).toBe(10);   // optimistic
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);               // nothing waits for a reload

    await act(async () => { resolveSave(makeTask({ id: 't1', estimate_hours: 8 })); });
    expect(storyHours(result.current.board!.stories[0])).toBe(10);
    expect(api.getScrumBoard).toHaveBeenCalledTimes(2);   // then one quiet reload, for the burnup
  });

  it('reloads the board quietly once after a task save that changes its points, for the burnup', async () => {
    const before = makeTask();   // makeBoard()'s task: no points, no hours
    vi.mocked(api.updateScrumTask).mockResolvedValue(makeTask({ points: 3 }));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(api.getScrumBoard).mockClear();   // count the reload only

    await act(async () => { await result.current.updateTask('a', { ...editorBody(before), points: 3 }); });

    // The burnup, its unit and the points nudge come from the board load alone.
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', undefined);
    expect(result.current.loading).toBe(false);   // no skeleton
  });

  it('reloads nothing after a task save that leaves its points and hours as they were', async () => {
    // One task with both estimates, one with neither: the editor sends no points for that one.
    const estimated = makeTask({ id: 'a', points: 3, estimate_hours: 4 });
    const bare = makeTask({ id: 'b', key: 'T-2' });
    vi.mocked(api.getScrumBoard).mockResolvedValue(makeBoard({ stories: [makeStory({ tasks: [estimated, bare] })] }));
    vi.mocked(api.updateScrumTask).mockImplementation(async (id, body) => ({
      ...(id === 'a' ? estimated : bare), title: body.title!,
    }));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(api.getScrumBoard).mockClear();

    await act(async () => { await result.current.updateTask('a', { ...editorBody(estimated), title: 'Renamed' }); });
    await act(async () => { await result.current.updateTask('b', { ...editorBody(bare), title: 'Also renamed' }); });
    expect(findTask(result.current.board!.stories, 'a')!.title).toBe('Renamed');
    expect(findTask(result.current.board!.stories, 'b')!.title).toBe('Also renamed');
    expect(api.getScrumBoard).not.toHaveBeenCalled();
  });

  it('reloads nothing after a failed save that would have changed the points', async () => {
    vi.mocked(api.updateScrumTask).mockRejectedValue(new Error('network down'));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(api.getScrumBoard).mockClear();

    await act(async () => { await result.current.updateTask('a', { points: 3 }); });
    expect(findTask(result.current.board!.stories, 'a')!.points).toBeNull();   // rolled back
    expect(api.getScrumBoard).not.toHaveBeenCalled();
  });

  it('saves an edit to a task on a backlog story', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(makeBoard({
      stories: [],
      backlog: [makeStory({ id: 's9', sprint_id: null, tasks: [makeTask({ id: 't9', story_id: 's9', title: 'Old' })] })],
    }));
    vi.mocked(api.updateScrumTask).mockResolvedValue(makeTask({ id: 't9', story_id: 's9', title: 'New' }));

    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.updateTask('t9', { title: 'New' }); });
    expect(api.updateScrumTask).toHaveBeenCalledWith('t9', { title: 'New' });
    expect(findTask(result.current.board!.backlog, 't9')?.title).toBe('New');
  });

  it('rolls a backlog task back and says so when its save fails', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(makeBoard({
      stories: [],
      backlog: [makeStory({ id: 's9', sprint_id: null, tasks: [makeTask({ id: 't9', key: 'GT-9', story_id: 's9', title: 'Old' })] })],
    }));
    vi.mocked(api.updateScrumTask).mockRejectedValue(new Error('boom'));

    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.updateTask('t9', { title: 'New' }); });
    expect(findTask(result.current.board!.backlog, 't9')?.title).toBe('Old');
    expect(result.current.notice).toEqual({ kind: 'error', message: 'boom' });
  });

  it('a story points change keeps the story sum', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(hoursBoard());
    // A single-row story response: no tasks, and so no hours.
    vi.mocked(api.updateStory).mockResolvedValue(makeStory({ points: 13, estimate_hours: null }));

    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.updateStory('s1', { points: 13 }); });
    expect(result.current.board!.stories[0].points).toBe(13);
    expect(storyHours(result.current.board!.stories[0])).toBe(5);
  });

  it('ends loading when a background refresh overtakes a sprint switch', async () => {
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let finishSwitch: (board: ApiScrumBoard) => void = () => {};
    vi.mocked(api.getScrumBoard)
      .mockReturnValueOnce(new Promise((res) => { finishSwitch = res; }))  // the switch: slow
      .mockResolvedValueOnce(makeBoard());                                  // the refresh: fast
    act(() => { void result.current.selectSprint('sp1'); });
    expect(result.current.loading).toBe(true);

    await act(async () => { await result.current.refresh(); });
    await act(async () => { finishSwitch(makeBoard()); });
    // Background refreshes used to leave loading alone, so this stayed true for good.
    expect(result.current.loading).toBe(false);
  });

  it('clears the previous project\'s board while the next one loads', async () => {
    const { result, rerender } = renderHook(
      ({ pid }) => useScrumBoard(pid, 'Tony Wu'),
      { initialProps: { pid: 'p1' } },
    );
    await waitFor(() => expect(result.current.board).not.toBeNull());

    vi.mocked(api.getScrumBoard).mockReturnValueOnce(new Promise(() => {}));  // p2 never arrives
    rerender({ pid: 'p2' });
    expect(result.current.board).toBeNull();
    expect(result.current.loading).toBe(true);
  });

  it('rolls the card back and explains when the move fails', async () => {
    vi.mocked(api.moveScrumTask).mockRejectedValue(new Error('network down'));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.moveTask('a', 'done'); });

    expect(result.current.board!.stories[0].tasks[0].status).toBe('todo');
    expect(result.current.notice).toEqual({ kind: 'error', message: 'network down' });
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);   // an ordinary failure reloads nothing
    act(() => result.current.clearNotice());
    expect(result.current.notice).toBeNull();
  });

  it('surfaces read-only preview as a calm notice, not an error', async () => {
    vi.mocked(api.moveScrumTask).mockRejectedValue(new ReadOnlyPreviewError());
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.moveTask('a', 'done'); });

    expect(result.current.notice?.kind).toBe('info');
    expect(result.current.notice?.message).toMatch(/read-only preview/i);
    expect(result.current.board!.stories[0].tasks[0].status).toBe('todo');
  });

  it('ignores a stale load that resolves after a newer one', async () => {
    const slow = makeBoard({ project: { id: 'p1', name: 'STALE', estimate_scale: 'fibonacci', progress_unit: 'points' } });
    const fresh = makeBoard({ project: { id: 'p1', name: 'FRESH', estimate_scale: 'fibonacci', progress_unit: 'points' } });
    let resolveSlow: (b: ApiScrumBoard) => void = () => {};
    vi.mocked(api.getScrumBoard)
      .mockReturnValueOnce(new Promise((res) => { resolveSlow = res; }))
      .mockResolvedValueOnce(fresh);

    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await act(async () => { await result.current.selectSprint('sp2'); });
    expect(result.current.board?.project.name).toBe('FRESH');

    // the first request finally lands — it must not overwrite the newer board
    await act(async () => { resolveSlow(slow); });
    expect(result.current.board?.project.name).toBe('FRESH');
  });

  describe('a switch with the old board still on screen', () => {
    const open = async () => {
      const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
      await waitFor(() => expect(result.current.loading).toBe(false));
      return result;
    };

    it('keeps the old board and names the new sprint until its board is here', async () => {
      const result = await open();
      const next = deferred<ApiScrumBoard>();
      vi.mocked(api.getScrumBoard).mockReturnValueOnce(next.promise);
      act(() => { void result.current.selectSprint('sp2'); });
      expect(result.current.board?.sprint_id).toBe('sp1');
      expect(result.current.selectedSprint).toBe('sp2');
      await act(async () => { next.resolve(makeBoard({ sprint_id: 'sp2' })); });
      expect(result.current.board?.sprint_id).toBe('sp2');
      expect(result.current.loading).toBe(false);
    });

    it('two quick picks: the last wins, and the first never shows on the way', async () => {
      const result = await open();
      const [first, last] = [deferred<ApiScrumBoard>(), deferred<ApiScrumBoard>()];
      vi.mocked(api.getScrumBoard).mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise);
      act(() => { void result.current.selectSprint('sp2'); });
      act(() => { void result.current.selectSprint('sp3'); });
      await act(async () => { first.resolve(makeBoard({ sprint_id: 'sp2' })); });
      expect(result.current.board?.sprint_id).toBe('sp1');
      expect(result.current.loading).toBe(true);
      await act(async () => { last.resolve(makeBoard({ sprint_id: 'sp3' })); });
      expect(result.current.board?.sprint_id).toBe('sp3');
    });

    it('that fails leaves the sprint and the unit as they were, for the next refresh too', async () => {
      const result = await open();
      await act(async () => { await result.current.setBurnupUnit('hours'); });
      vi.mocked(api.getScrumBoard).mockRejectedValueOnce(new Error('offline'));
      await act(async () => { await result.current.selectSprint('sp2'); });
      expect(result.current.selectedSprint).toBe('sp1');
      expect(result.current.error).toBeNull();
      expect(result.current.notice).toEqual({ kind: 'error', message: 'Couldn’t load the board: offline' });
      await act(async () => { await result.current.refresh(); });
      expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', 'hours');
    });
  });

  it('deleteStory refetches, reports success and resolves true', async () => {
    vi.mocked(api.deleteScrumStory).mockResolvedValue(undefined);
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(api.getScrumBoard).mockClear();   // count the refetch only

    let ok: boolean | undefined;
    await act(async () => { ok = await result.current.deleteStory('s9'); });

    expect(ok).toBe(true);
    expect(api.deleteScrumStory).toHaveBeenCalledWith('s9');
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
    expect(result.current.notice).toEqual({ kind: 'success', message: 'Story deleted' });
  });

  it('a refused delete resolves false with the server\'s reason', async () => {
    vi.mocked(api.deleteScrumStory).mockRejectedValue(
      new Error('Move the story to the backlog before deleting it'),
    );
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(api.getScrumBoard).mockClear();

    let ok: boolean | undefined;
    await act(async () => { ok = await result.current.deleteStory('s1'); });

    expect(ok).toBe(false);
    expect(api.getScrumBoard).not.toHaveBeenCalled();
    expect(result.current.notice).toEqual({
      kind: 'error', message: 'Move the story to the backlog before deleting it',
    });
  });

  it('patches cached PR states from the background refresh', async () => {
    vi.mocked(api.refreshScrumPrStates).mockResolvedValue({ updated: { a: 'merged' } });
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.board!.stories[0].tasks[0].pr_state).toBe('merged'));
  });

  it('never fails the board when the PR refresh errors', async () => {
    vi.mocked(api.refreshScrumPrStates).mockRejectedValue(new Error('github down'));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.notice).toBeNull();
  });
});

describe('useScrumBoard burnup unit', () => {
  const loaded = async () => {
    const hook = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook.result;
  };

  it('reloads the shown sprint in hours, loading meanwhile, and keeps hours for background reloads', async () => {
    const result = await loaded();

    act(() => { void result.current.setBurnupUnit('hours'); });
    expect(result.current.loading).toBe(true);
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', 'hours');
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.refresh(); });
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', 'hours');
  });

  it('asks for points as the server default on a project that counts points', async () => {
    const result = await loaded();
    await act(async () => { await result.current.setBurnupUnit('hours'); });

    await act(async () => { await result.current.setBurnupUnit('points'); });
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', undefined);
  });

  it('opens another sprint in its own default unit, without the unit chosen for the last one', async () => {
    const result = await loaded();
    await act(async () => { await result.current.setBurnupUnit('hours'); });

    await act(async () => { await result.current.selectSprint('sp2'); });
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp2', undefined);
  });

  it('keeps a slow unit reload from overwriting the sprint switched to after it', async () => {
    const result = await loaded();
    let finishUnit: (board: ApiScrumBoard) => void = () => {};
    vi.mocked(api.getScrumBoard)
      .mockReturnValueOnce(new Promise((res) => { finishUnit = res; }))   // Sprint 1 in hours: slow
      .mockResolvedValueOnce(makeBoard({ sprint_id: 'sp2' }));            // the switch: fast

    act(() => { void result.current.setBurnupUnit('hours'); });
    await act(async () => { await result.current.selectSprint('sp2'); });
    await act(async () => { finishUnit(makeBoard({ sprint_id: 'sp1' })); });

    expect(result.current.board?.sprint_id).toBe('sp2');
    expect(result.current.loading).toBe(false);
  });

  describe('on a project that counts hours', () => {
    /** False once a teammate has added a task without points: the server then refuses `points`. */
    let pointsDrawable = true;
    const hoursProject = (unit: ApiScrumBurnupUnit, sprintId = 'sp1') => makeBoard({
      project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: 'hours' },
      sprint_id: sprintId,
      burnup: makeBurnup({ unit, units_available: pointsDrawable ? ['points', 'hours'] : ['hours'] }),
    });
    const refused = () => new ApiError(
      422, 'Burnup unit not available for this sprint', 'Request failed with status 422',
    );
    const calls = () => vi.mocked(api.getScrumBoard).mock.calls;

    beforeEach(() => {
      pointsDrawable = true;
      // As the server answers: hours unless a unit is named, and a 422 for one it can't draw.
      vi.mocked(api.getScrumBoard).mockImplementation(async (_projectId, sprintId, unit) => {
        if (unit === 'points' && !pointsDrawable) throw refused();
        return hoursProject(unit ?? 'hours', sprintId);
      });
    });

    it('names points, and keeps them for background reloads', async () => {
      const result = await loaded();
      expect(result.current.board?.burnup.unit).toBe('hours');

      await act(async () => { await result.current.setBurnupUnit('points'); });
      expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', 'points');
      expect(result.current.board?.burnup.unit).toBe('points');

      await act(async () => { window.dispatchEvent(new Event('focus')); });
      expect(calls()).toHaveLength(3);
      expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', 'points');
      expect(result.current.board?.burnup.unit).toBe('points');
    });

    it('goes back to hours when asked, and on another sprint', async () => {
      const result = await loaded();
      await act(async () => { await result.current.setBurnupUnit('points'); });
      await act(async () => { await result.current.setBurnupUnit('hours'); });
      expect(result.current.board?.burnup.unit).toBe('hours');

      await act(async () => { await result.current.setBurnupUnit('points'); });
      await act(async () => { await result.current.selectSprint('sp2'); });
      expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp2', undefined);
      expect(result.current.board?.burnup.unit).toBe('hours');
    });

    it('falls back to hours when the sprint can no longer draw the points just picked', async () => {
      const result = await loaded();
      pointsDrawable = false;

      await act(async () => { await result.current.setBurnupUnit('points'); });
      expect(calls().slice(1)).toEqual([['p1', 'sp1', 'points'], ['p1', 'sp1', undefined]]);
      expect(result.current.error).toBeNull();
      expect(result.current.loading).toBe(false);
      expect(result.current.board?.burnup.unit).toBe('hours');
    });

    it('falls back on a background reload too, and stops naming points after it', async () => {
      const result = await loaded();
      await act(async () => { await result.current.setBurnupUnit('points'); });
      pointsDrawable = false;

      await act(async () => { await result.current.refresh(); });
      expect(result.current.error).toBeNull();
      expect(result.current.board?.burnup.unit).toBe('hours');

      const before = calls().length;
      await act(async () => { await result.current.refresh(); });
      expect(calls().slice(before)).toEqual([['p1', 'sp1', undefined]]);
    });

    it('keeps a late refusal from replacing the sprint switched to meanwhile', async () => {
      const result = await loaded();
      let refuse: (err: Error) => void = () => {};
      vi.mocked(api.getScrumBoard)
        .mockReturnValueOnce(new Promise((_res, rej) => { refuse = rej; }));

      act(() => { void result.current.setBurnupUnit('points'); });
      await act(async () => { await result.current.selectSprint('sp2'); });
      await act(async () => { refuse(refused()); });

      expect(result.current.board?.sprint_id).toBe('sp2');
      expect(result.current.error).toBeNull();
      expect(result.current.loading).toBe(false);
    });

    it('reports any other failure without asking again', async () => {
      const result = await loaded();
      vi.mocked(api.getScrumBoard).mockRejectedValue(new ApiError(503, 'Try again soon', 'failed'));

      await act(async () => { await result.current.setBurnupUnit('points'); });
      expect(calls()).toHaveLength(2);
      expect(result.current.error).toBeNull();
      expect(result.current.notice).toEqual({ kind: 'error', message: 'Couldn’t load the board: Try again soon' });
      expect(result.current.board?.sprint_id).toBe('sp1');
    });
  });
});

describe('useScrumBoard dependencies', () => {
  const renderBoard = async () => {
    const hook = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    const task = (id: string) => findTask(hook.result.current.board!.stories, id)!;
    return { result: hook.result, task };
  };

  it('refuses to move a blocked task, explains, and reloads the board', async () => {
    vi.mocked(api.getScrumBoard)
      .mockResolvedValueOnce(dependencyBoard())          // this copy: GT-1 under way
      .mockResolvedValueOnce(dependencyBoard('done'));   // the reload: a teammate finished GT-1
    const { result, task } = await renderBoard();

    // To do → To do is no move at all, as ever.
    await act(async () => { await result.current.moveTask('a', 'todo'); });
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);

    await act(async () => { await result.current.moveTask('a', 'in_progress'); });
    expect(api.moveScrumTask).not.toHaveBeenCalled();
    expect(task('a').status).toBe('todo');
    expect(result.current.notice).toEqual({ kind: 'error', message: 'GT-2 is blocked by GT-1' });
    expect(api.getScrumBoard).toHaveBeenCalledTimes(2);
    // The copy was stale: the reload clears the block on its own.
    await waitFor(() => expect(isBlocked(task('a'))).toBe(false));
  });

  it('moving the blocker to done unblocks its dependent at once', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(dependencyBoard());
    let resolveMove: (v: ApiScrumTask) => void = () => {};
    vi.mocked(api.moveScrumTask)
      .mockReturnValueOnce(new Promise((res) => { resolveMove = res; }) as ReturnType<typeof api.moveScrumTask>)
      .mockReturnValueOnce(new Promise(() => {}) as ReturnType<typeof api.moveScrumTask>);
    const { result, task } = await renderBoard();

    act(() => { void result.current.moveTask('b', 'done'); });
    // Before the server answers, GT-2's copy of GT-1 already says Done…
    expect(task('a').depends_on[0].status).toBe('done');
    expect(isBlocked(task('a'))).toBe(false);
    // …so GT-2 goes through at once.
    act(() => { void result.current.moveTask('a', 'in_progress'); });
    expect(api.moveScrumTask).toHaveBeenLastCalledWith('a', 'in_progress');
    expect(result.current.notice).toBeNull();

    // GT-1's own response carries no lists: it still names GT-2 in its blocks.
    await act(async () => {
      resolveMove(makeTask({ id: 'b', key: 'GT-1', status: 'done' }));
    });
    expect(task('b').blocks.map((r) => r.id)).toEqual(['a']);
    expect(task('a').depends_on[0].status).toBe('done');
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);   // patched, never refetched
  });

  it('a rolled-back move puts the ref’s status back', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(dependencyBoard());
    vi.mocked(api.moveScrumTask).mockRejectedValue(new Error('network down'));
    const { result, task } = await renderBoard();

    await act(async () => { await result.current.moveTask('b', 'done'); });
    expect(task('b').status).toBe('in_progress');
    expect(task('a').depends_on[0].status).toBe('in_progress');
    expect(isBlocked(task('a'))).toBe(true);
  });

  it('a 409 task_blocked rolls back, shows the server’s reason and reloads', async () => {
    vi.mocked(api.getScrumBoard)
      .mockResolvedValueOnce(dependencyBoard('done'))          // this copy: GT-1 done
      .mockResolvedValueOnce(dependencyBoard('in_progress'));  // the server's: GT-1 reopened
    vi.mocked(api.moveScrumTask).mockRejectedValue(
      new ApiError(409, TASK_BLOCKED, 'Request failed with status 409', 'task_blocked'),
    );
    const { result, task } = await renderBoard();

    await act(async () => { await result.current.moveTask('a', 'in_progress'); });
    expect(task('a').status).toBe('todo');
    expect(result.current.notice).toEqual({ kind: 'error', message: TASK_BLOCKED });
    expect(api.getScrumBoard).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(isBlocked(task('a'))).toBe(true));
  });

  it('a task save keeps its dependencies, comment count and mover', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(dependencyBoard());
    // update_task's response: no dependency rows, no comment count, no mover's name.
    vi.mocked(api.updateScrumTask).mockResolvedValue(
      makeTask({ id: 'a', key: 'GT-2', title: 'x', moved_by: 'u1', moved_at: '2026-08-20T12:00:00Z' }),
    );
    const { result, task } = await renderBoard();

    await act(async () => { await result.current.updateTask('a', { title: 'x' }); });
    expect(task('a').title).toBe('x');
    expect(task('a').depends_on.map((r) => r.id)).toEqual(['b']);
    expect(task('a').comment_count).toBe(3);
    expect(task('a').moved_by_name).toBe('Tony Wu');
    expect(isBlocked(task('a'))).toBe(true);
  });

  it('adds and removes a dependency, reloading the board after each', async () => {
    vi.mocked(api.addTaskDependency).mockResolvedValue({ message: 'Dependency added', depends_on: [] });
    vi.mocked(api.removeTaskDependency).mockResolvedValue(undefined);
    const { result } = await renderBoard();

    await act(async () => { await result.current.addDependency('a', 'b'); });
    expect(api.addTaskDependency).toHaveBeenCalledWith('a', 'b');
    expect(api.getScrumBoard).toHaveBeenCalledTimes(2);

    await act(async () => { await result.current.removeDependency('a', 'b'); });
    expect(api.removeTaskDependency).toHaveBeenCalledWith('a', 'b');
    expect(api.getScrumBoard).toHaveBeenCalledTimes(3);
    expect(result.current.notice).toBeNull();
  });

  it('a refused dependency explains with the server’s reason', async () => {
    // A cycle deeper than the picker can see comes back from the server.
    const cycle = 'That would make the tasks depend on each other';
    vi.mocked(api.addTaskDependency).mockRejectedValue(
      new ApiError(409, cycle, 'Request failed with status 409'),
    );
    const { result } = await renderBoard();

    let out: unknown;
    await act(async () => { out = await result.current.addDependency('a', 'b'); });
    expect(out).toBeNull();
    expect(result.current.notice).toEqual({ kind: 'error', message: cycle });
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
  });
});


describe('useScrumBoard hours rule', () => {
  const TASK_NEEDS_HOURS = 'Add an estimate in hours before moving this task';
  /** One sprint story with t1 in To do: no hours unless given, on a board in `unit`. */
  const board = (unit: 'points' | 'hours', hours: number | null = null) => makeBoard({
    project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: unit },
    stories: [makeStory({ tasks: [makeTask({ id: 't1', key: 'GT-1', status: 'todo', estimate_hours: hours })] })],
  });
  const renderBoard = async () => {
    const hook = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    const task = (id: string) => findTask(hook.result.current.board!.stories, id)!;
    return { result: hook.result, task };
  };

  it('does not move an unestimated task out of TODO on an hours board, and sends nothing', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(board('hours'));
    const { result, task } = await renderBoard();

    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.moveTask('t1', 'in_progress'); });
    expect(outcome).toBe('needs_hours');
    expect(api.moveScrumTask).not.toHaveBeenCalled();
    expect(task('t1').status).toBe('todo');
    expect(result.current.notice).toBeNull();          // the page opens the editor instead
  });

  it('moves an estimated task on an hours board', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(board('hours', 3));
    vi.mocked(api.moveScrumTask).mockResolvedValue(makeTask({ id: 't1', status: 'in_progress', estimate_hours: 3 }));
    const { result } = await renderBoard();

    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.moveTask('t1', 'in_progress'); });
    expect(outcome).toBe('moved');
    expect(api.moveScrumTask).toHaveBeenCalledWith('t1', 'in_progress');
  });

  it('moves an unestimated task on a points board', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(board('points'));
    vi.mocked(api.moveScrumTask).mockResolvedValue(makeTask({ id: 't1', status: 'done' }));
    const { result, task } = await renderBoard();

    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.moveTask('t1', 'done'); });
    expect(outcome).toBe('moved');
    expect(api.moveScrumTask).toHaveBeenCalledWith('t1', 'done');
    expect(task('t1').status).toBe('done');
  });

  it('saves the hours, moves, and reloads the board once, after the move', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(board('hours'));
    const { result, task } = await renderBoard();
    vi.mocked(api.updateScrumTask).mockResolvedValue(makeTask({ id: 't1', key: 'GT-1', status: 'todo', estimate_hours: 3 }));
    vi.mocked(api.moveScrumTask).mockImplementation(async () => {
      // A reload sent before the move would read the task in To do and could land after it.
      expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
      return makeTask({ id: 't1', key: 'GT-1', status: 'in_progress', estimate_hours: 3 });
    });
    vi.mocked(api.getScrumBoard).mockResolvedValue(board('hours', 3));

    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.saveAndMoveTask('t1', { estimate_hours: 3 }, 'in_progress'); });
    expect(outcome).toBe('moved');
    expect(api.updateScrumTask).toHaveBeenCalledWith('t1', { estimate_hours: 3 });
    expect(api.moveScrumTask).toHaveBeenCalledWith('t1', 'in_progress');
    await waitFor(() => expect(api.getScrumBoard).toHaveBeenCalledTimes(2));
    expect(task('t1').estimate_hours).toBe(3);
  });

  it('a save that fails moves nothing', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(board('hours'));
    const { result, task } = await renderBoard();
    vi.mocked(api.updateScrumTask).mockRejectedValue(new Error('offline'));

    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.saveAndMoveTask('t1', { estimate_hours: 3 }, 'in_progress'); });
    expect(outcome).toBe('failed');
    expect(api.moveScrumTask).not.toHaveBeenCalled();
    expect(task('t1').status).toBe('todo');
    expect(task('t1').estimate_hours).toBeNull();
  });

  it('reports a move to the column the task is in as unchanged', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(board('hours'));
    const { result } = await renderBoard();

    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.moveTask('t1', 'todo'); });
    expect(outcome).toBe('unchanged');
    expect(api.moveScrumTask).not.toHaveBeenCalled();
  });

  it('rolls back and explains a 409 task_needs_hours', async () => {
    // This copy has hours; the server's does not (a teammate cleared them in another tab).
    vi.mocked(api.getScrumBoard).mockResolvedValue(board('hours', 3));
    vi.mocked(api.moveScrumTask).mockRejectedValue(
      new ApiError(409, TASK_NEEDS_HOURS, 'Request failed with status 409', 'task_needs_hours'),
    );
    const { result, task } = await renderBoard();

    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.moveTask('t1', 'in_progress'); });
    expect(outcome).toBe('failed');
    expect(task('t1').status).toBe('todo');
    expect(result.current.notice).toEqual({ kind: 'error', message: TASK_NEEDS_HOURS });
    // The copy was stale: the board reloads so the card shows what the server holds.
    expect(api.getScrumBoard).toHaveBeenCalledTimes(2);
  });

  it('reports a blocked task as blocked', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(dependencyBoard());
    const { result } = await renderBoard();

    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.moveTask('a', 'in_progress'); });
    expect(outcome).toBe('blocked');
  });
});

describe('useScrumBoard story order', () => {
  /** Sprint 1 holds US-1 to US-3, unranked; the backlog holds US-8 (ranked first) and US-9. */
  const orderBoard = () => makeBoard({
    stories: [
      makeStory({ id: 's1', key: 'US-1' }),
      makeStory({ id: 's2', key: 'US-2', points: 5 }),
      makeStory({ id: 's3', key: 'US-3' }),
    ],
    backlog: [
      makeStory({ id: 's8', key: 'US-8', sprint_id: null, rank: 1 }),
      makeStory({ id: 's9', key: 'US-9', sprint_id: null }),
    ],
  });
  const ids = (stories: ApiScrumStory[]) => stories.map((s) => s.id);

  beforeEach(() => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(orderBoard());
  });

  it("ranks the sprint's stories 1 to n and shows the new order before the save lands", async () => {
    let save: (v: { story_ids: string[] }) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((res) => { save = res; }));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let saved: Promise<boolean> = Promise.resolve(false);
    act(() => { saved = result.current.reorderStories('sp1', ['s2', 's3', 's1']); });

    expect(api.setStoryOrder).toHaveBeenCalledWith('p1', 'sp1', ['s2', 's3', 's1']);
    expect(ids(result.current.board!.stories)).toEqual(['s2', 's3', 's1']);
    expect(result.current.board!.stories.map((s) => s.rank)).toEqual([1, 2, 3]);
    expect(ids(result.current.board!.backlog)).toEqual(['s8', 's9']);   // the other list stays

    await act(async () => { save({ story_ids: ['s2', 's3', 's1'] }); });
    await expect(saved).resolves.toBe(true);
    expect(ids(result.current.board!.stories)).toEqual(['s2', 's3', 's1']);
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);                 // nothing to reload
  });

  it('orders the backlog with a null sprint', async () => {
    vi.mocked(api.setStoryOrder).mockResolvedValue({ story_ids: ['s9', 's8'] });
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.reorderStories(null, ['s9', 's8']); });

    expect(api.setStoryOrder).toHaveBeenCalledWith('p1', null, ['s9', 's8']);
    expect(ids(result.current.board!.backlog)).toEqual(['s9', 's8']);
    expect(ids(result.current.board!.stories)).toEqual(['s1', 's2', 's3']);
  });

  it('puts the order back, explains and reloads the board when the save fails, keeping an edit made meanwhile', async () => {
    let refuse: (e: Error) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((_res, rej) => { refuse = rej; }));
    vi.mocked(api.updateStory).mockResolvedValue(makeStory({ id: 's2', key: 'US-2', points: 8 }));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let reload: (b: ApiScrumBoard) => void = () => {};
    vi.mocked(api.getScrumBoard).mockReturnValueOnce(new Promise((res) => { reload = res; }));

    let saved: Promise<boolean> = Promise.resolve(true);
    act(() => { saved = result.current.reorderStories('sp1', ['s3', 's2', 's1']); });
    await act(async () => { await result.current.updateStory('s2', { points: 8 }); });
    expect(ids(result.current.board!.stories)).toEqual(['s3', 's2', 's1']);   // the edit moves nothing
    await act(async () => { refuse(new Error('offline')); });

    await expect(saved).resolves.toBe(false);
    expect(ids(result.current.board!.stories)).toEqual(['s1', 's2', 's3']);
    expect(result.current.board!.stories.map((s) => s.rank)).toEqual([null, null, null]);
    expect(result.current.board!.stories[1].points).toBe(8);
    expect(result.current.notice).toEqual({ kind: 'error', message: 'offline' });
    // Whatever refused it, the board may hold what this copy doesn't: it reloads.
    expect(api.getScrumBoard).toHaveBeenCalledTimes(2);
    await act(async () => { reload(orderBoard()); });
  });

  it('a save the preview refuses puts the order back with a calm notice, and reloads nothing', async () => {
    vi.mocked(api.setStoryOrder).mockRejectedValue(new ReadOnlyPreviewError());
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.reorderStories('sp1', ['s3', 's2', 's1']); });

    expect(ids(result.current.board!.stories)).toEqual(['s1', 's2', 's3']);
    expect(result.current.notice?.kind).toBe('info');
    expect(api.getScrumBoard).toHaveBeenCalledTimes(1);
  });

  it('keeps the ranks a reload brought in while the save was on its way to failing', async () => {
    // A focus refresh lands during the save with a teammate's order; then the save is refused.
    let refuse: (e: Error) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((_res, rej) => { refuse = rej; }));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const teammates = makeBoard({
      ...orderBoard(),
      stories: ['s2', 's1', 's3'].map((id, i) => makeStory({ id, key: `US-${id.slice(1)}`, rank: i + 1 })),
    });
    vi.mocked(api.getScrumBoard).mockResolvedValue(teammates);

    let saved: Promise<boolean> = Promise.resolve(true);
    act(() => { saved = result.current.reorderStories('sp1', ['s3', 's1', 's2']); });
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(ids(result.current.board!.stories)).toEqual(['s2', 's1', 's3']);
    await act(async () => {
      refuse(new ApiError(500, 'Could not save your changes. Please try again.', 'Request failed'));
    });

    await expect(saved).resolves.toBe(false);
    expect(ids(result.current.board!.stories)).toEqual(['s2', 's1', 's3']);
    expect(result.current.board!.stories.map((s) => s.rank)).toEqual([1, 2, 3]);
  });

  it('a 409 says the stories changed and reloads the board', async () => {
    vi.mocked(api.setStoryOrder).mockRejectedValue(
      new ApiError(409, 'Stories changed; reload and try again', 'Request failed'),
    );
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.reorderStories('sp1', ['s3', 's2', 's1']); });

    expect(ids(result.current.board!.stories)).toEqual(['s1', 's2', 's3']);
    expect(result.current.notice).toEqual({ kind: 'error', message: 'Stories changed; reload and try again' });
    await waitFor(() => expect(api.getScrumBoard).toHaveBeenCalledTimes(2));
  });

  it('loads the board again once the order is saved when a load under way read the old order', async () => {
    // A focus refresh starts just before the move, and lands after the list is redrawn.
    let stale: (b: ApiScrumBoard) => void = () => {};
    let save: (v: { story_ids: string[] }) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((res) => { save = res; }));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(api.getScrumBoard)
      .mockReturnValueOnce(new Promise((res) => { stale = res; }))
      .mockResolvedValueOnce(makeBoard({
        ...orderBoard(),
        stories: ['s2', 's3', 's1'].map((id, i) => makeStory({ id, key: `US-${id.slice(1)}`, rank: i + 1 })),
      }));
    act(() => { window.dispatchEvent(new Event('focus')); });

    let saved: Promise<boolean> = Promise.resolve(false);
    act(() => { saved = result.current.reorderStories('sp1', ['s2', 's3', 's1']); });
    await act(async () => { stale(orderBoard()); });
    expect(ids(result.current.board!.stories)).toEqual(['s1', 's2', 's3']);   // the old order, for now

    await act(async () => { save({ story_ids: ['s2', 's3', 's1'] }); });
    await expect(saved).resolves.toBe(true);
    await waitFor(() => expect(ids(result.current.board!.stories)).toEqual(['s2', 's3', 's1']));
    expect(api.getScrumBoard).toHaveBeenCalledTimes(3);
  });

  it('loads the board again once the order is saved when a load started during the save', async () => {
    let save: (v: { story_ids: string[] }) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((res) => { save = res; }));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let during: (b: ApiScrumBoard) => void = () => {};
    vi.mocked(api.getScrumBoard)
      .mockReturnValueOnce(new Promise((res) => { during = res; }))
      .mockResolvedValueOnce(makeBoard({
        ...orderBoard(),
        stories: ['s2', 's3', 's1'].map((id, i) => makeStory({ id, key: `US-${id.slice(1)}`, rank: i + 1 })),
      }));

    let saved: Promise<boolean> = Promise.resolve(false);
    act(() => { saved = result.current.reorderStories('sp1', ['s2', 's3', 's1']); });
    act(() => { window.dispatchEvent(new Event('focus')); });
    await act(async () => { during(orderBoard()); });                // it read the old order
    expect(ids(result.current.board!.stories)).toEqual(['s1', 's2', 's3']);

    await act(async () => { save({ story_ids: ['s2', 's3', 's1'] }); });
    await expect(saved).resolves.toBe(true);
    await waitFor(() => expect(ids(result.current.board!.stories)).toEqual(['s2', 's3', 's1']));
    expect(api.getScrumBoard).toHaveBeenCalledTimes(3);
  });

  it('a sprint picked while an order saves stays picked: the reload asks for it', async () => {
    const sprints = [makeSprint({ id: 'sp1' }), makeSprint({ id: 'sp2', name: 'Sprint 2' })];
    const sprintTwo = makeBoard({
      sprints, sprint_id: 'sp2', stories: [makeStory({ id: 's7', key: 'US-7', sprint_id: 'sp2' })],
    });
    vi.mocked(api.getScrumBoard).mockResolvedValue({ ...orderBoard(), sprints });
    let save: (v: { story_ids: string[] }) => void = () => {};
    vi.mocked(api.setStoryOrder).mockReturnValue(new Promise((res) => { save = res; }));
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let switched: (b: ApiScrumBoard) => void = () => {};
    let reloaded: (b: ApiScrumBoard) => void = () => {};
    vi.mocked(api.getScrumBoard)
      .mockReturnValueOnce(new Promise((res) => { switched = res; }))
      .mockReturnValueOnce(new Promise((res) => { reloaded = res; }));

    let saved: Promise<boolean> = Promise.resolve(false);
    act(() => { saved = result.current.reorderStories('sp1', ['s2', 's1', 's3']); });
    act(() => { void result.current.selectSprint('sp2'); });
    await act(async () => { save({ story_ids: ['s2', 's1', 's3'] }); await saved; });

    // The reload after the save asks for the sprint picked, not the one still on screen.
    expect(vi.mocked(api.getScrumBoard).mock.calls.map((c) => c[1])).toEqual([undefined, 'sp2', 'sp2']);
    await act(async () => { switched(sprintTwo); });
    await act(async () => { reloaded(sprintTwo); });
    expect(result.current.board?.sprint_id).toBe('sp2');
    expect(result.current.loading).toBe(false);
  });

  it('a story edit answered with the rank from before a reorder leaves the story where the reorder put it', async () => {
    let answer: (s: ApiScrumStory) => void = () => {};
    vi.mocked(api.updateStory).mockReturnValue(new Promise((res) => { answer = res; }));
    vi.mocked(api.setStoryOrder).mockResolvedValue({ story_ids: ['s3', 's1', 's2'] });
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    // The edit was written before the reorder, so it answers rank null.
    let edited: Promise<unknown> = Promise.resolve();
    act(() => { edited = result.current.updateStory('s3', { points: 5 }); });
    await act(async () => { await result.current.reorderStories('sp1', ['s3', 's1', 's2']); });
    await act(async () => { answer(makeStory({ id: 's3', key: 'US-3', points: 5, rank: null })); await edited; });

    expect(ids(result.current.board!.stories)).toEqual(['s3', 's1', 's2']);
    expect(result.current.board!.stories[0]).toMatchObject({ points: 5, rank: 1 });
  });

  it('a story edit that fails puts its fields back but leaves the story where a reorder put it', async () => {
    let refuse: (e: Error) => void = () => {};
    vi.mocked(api.updateStory).mockReturnValue(new Promise((_res, rej) => { refuse = rej; }));
    vi.mocked(api.setStoryOrder).mockResolvedValue({ story_ids: ['s3', 's1', 's2'] });
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let edited: Promise<unknown> = Promise.resolve();
    act(() => { edited = result.current.updateStory('s3', { points: 5 }); });
    await act(async () => { await result.current.reorderStories('sp1', ['s3', 's1', 's2']); });
    await act(async () => { refuse(new Error('offline')); await edited; });

    expect(ids(result.current.board!.stories)).toEqual(['s3', 's1', 's2']);
    expect(result.current.board!.stories[0]).toMatchObject({ points: null, rank: 1 });
  });
});

describe('useScrumBoard loads that overlap', () => {
  const sp1 = () => makeBoard({ sprint_id: 'sp1' });
  const sp2 = () => makeBoard({ sprint_id: 'sp2' });
  const hook = async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(sp1());
    const { result } = renderHook(() => useScrumBoard('p1', 'Tony Wu'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    return result;
  };
  /** The next board request, for the test to settle. */
  const nextLoad = () => {
    const load = deferred<ApiScrumBoard>();
    vi.mocked(api.getScrumBoard).mockReturnValueOnce(load.promise);
    return load;
  };

  it('never shows the board of a project the viewer has left', async () => {
    const [first, second] = [nextLoad(), nextLoad()];
    const { result, rerender } = renderHook(({ id }) => useScrumBoard(id, 'Tony Wu'), { initialProps: { id: 'p1' } });
    const staleRefresh = result.current.refresh;
    rerender({ id: 'p2' });
    await act(async () => { first.resolve(sp1()); });
    expect(result.current.board).toBeNull();
    expect(result.current.loading).toBe(true);
    await act(async () => { await staleRefresh(); });   // behind a write that began on the first project
    expect(api.getScrumBoard).toHaveBeenCalledTimes(2);
    await act(async () => { second.reject(new Error('Not on this team')); });
    expect(result.current.board).toBeNull();
    expect(result.current.error).toBe('Not on this team');
  });

  it('finishes a sprint switch whose focus refresh failed first', async () => {
    const result = await hook();
    const [picked, refreshed] = [nextLoad(), nextLoad()];
    act(() => { void result.current.selectSprint('sp2'); });
    act(() => { void result.current.refresh(); });
    await act(async () => { refreshed.reject(new Error('offline')); });
    expect(result.current.selectedSprint).toBe('sp2');
    expect(result.current.loading).toBe(true);
    await act(async () => { picked.resolve(sp2()); });
    expect(result.current.board?.sprint_id).toBe('sp2');
    expect(result.current.loading).toBe(false);
  });

  it('goes back to the sprint on screen once both have failed', async () => {
    const result = await hook();
    const [picked, refreshed] = [nextLoad(), nextLoad()];
    act(() => { void result.current.selectSprint('sp2'); });
    act(() => { void result.current.refresh(); });
    await act(async () => { refreshed.reject(new Error('offline')); });
    await act(async () => { picked.reject(new Error('offline')); });
    expect(result.current.selectedSprint).toBe('sp1');
    expect(result.current.loading).toBe(false);
    await act(async () => { await result.current.refresh(); });
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', undefined);
  });

  it('keeps the unit of a board that landed while a refresh, which then failed, was on its way', async () => {
    const result = await hook();
    const [hours, refreshed] = [nextLoad(), nextLoad()];
    act(() => { void result.current.setBurnupUnit('hours'); });
    act(() => { void result.current.refresh(); });
    await act(async () => { hours.resolve(sp1()); });
    await act(async () => { refreshed.reject(new Error('offline')); });
    await act(async () => { await result.current.refresh(); });
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', 'hours');
  });

  it('says in one notice that a delete was saved and the board could not follow', async () => {
    const result = await hook();
    vi.mocked(api.deleteScrumTask).mockResolvedValue(undefined as never);
    nextLoad().reject(new Error('offline'));
    await act(async () => { await result.current.deleteTask('a'); });
    expect(result.current.notice).toEqual({ kind: 'error', message: 'Task deleted, but the board couldn’t be reloaded' });
  });
});
