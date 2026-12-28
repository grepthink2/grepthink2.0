import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type {
  ApiBoardStatus, ApiCreateStoryBody, ApiCreateTaskBody, ApiEstimateScale,
  ApiScrumBoard, ApiScrumBurnupUnit, ApiScrumStory, ApiScrumTask, ApiUpdateStoryBody,
  ApiUpdateTaskBody,
} from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { ReadOnlyPreviewError } from '@/lib/previewGuard';
import {
  applyOptimisticMove, applyPrStates, applyStoryPatch, applyTaskPatch,
  confirmMove, findStory, findTask, mapTask, mergeTaskResponse, rollbackMove, syncRefStatus,
} from '../utils/boardReducer';
import { blockedMessage, isBlocked } from '../utils/dependencies';
import { needsHours } from '../utils/estimateHours';
import { sortStories } from '../utils/storyOrder';

/** Transient user-facing message. The board page shows these as toasts. */
export interface BoardNotice {
  kind: 'error' | 'success' | 'info';
  message: string;
}

function noticeFor(err: unknown, fallback: string): BoardNotice {
  // Preview blocks are expected, not failures — calm tone, and the copy stays
  // owned by ReadOnlyPreviewError so it can't drift from the rest of the app.
  if (err instanceof ReadOnlyPreviewError) return { kind: 'info', message: err.message };
  return { kind: 'error', message: err instanceof Error ? err.message : fallback };
}

/**
 * What became of a move: `needs_hours` (a task without hours leaving To do on a board that counts
 * hours) and `blocked` are refused before asking the server, and `unchanged` is a drop on the
 * task's own column; `failed` is a move the server refused or that never arrived.
 */
export type MoveOutcome = 'moved' | 'needs_hours' | 'blocked' | 'unchanged' | 'failed';

/** Whether a task edit changes what the burnup counts: its points or its hours, sent and different. */
function changesEstimate(task: ApiScrumTask, body: ApiUpdateTaskBody): boolean {
  return (body.points !== undefined && body.points !== task.points)
    || (body.estimate_hours !== undefined && body.estimate_hours !== task.estimate_hours);
}

/** `stories` with the ranks `ranks` names (the others as they are), in the board's order. */
function withRanks(stories: ApiScrumStory[], ranks: Map<string, number | null>): ApiScrumStory[] {
  return sortStories(stories.map((s) => {
    const rank = ranks.get(s.id);
    return rank === undefined ? s : { ...s, rank };
  }));
}

/**
 * Board data layer: one aggregate GET, optimistic moves, and thin CRUD wrappers
 * that refetch on success. A monotonic request counter means only the newest
 * load may commit, so fast sprint switching can't resurrect stale data
 * (the pattern `useConversationMessages` established for message threads).
 */
export function useScrumBoard(
  projectId: string | undefined,
  viewerName: string,
  viewerId?: string,
) {
  const [board, setBoard] = useState<ApiScrumBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<BoardNotice | null>(null);
  /** The task or story the person on this page last moved, set with the order that moves it; a board load clears it. */
  const [moved, setMoved] = useState<string | null>(null);
  /** The sprint just picked, until its board is on screen (or could not be loaded). */
  const [pendingSprint, setPendingSprint] = useState<string | null>(null);

  // A different project starts from a blank board, loading. Reset
  // during render (react.dev, "adjusting state when a prop changes") rather than
  // in the load effect, so that effect never sets state synchronously.
  const [boardFor, setBoardFor] = useState(projectId);
  if (boardFor !== projectId) {
    setBoardFor(projectId);
    setBoard(null);
    setError(null);
    setPendingSprint(null);
    setLoading(true);
  }

  /** Mirrors `board` so callbacks can read it without depending on it —
   *  a changing `moveTask` identity would re-render every card on every drop. */
  const boardRef = useRef<ApiScrumBoard | null>(null);
  useEffect(() => { boardRef.current = board; }, [board]);

  const requestSeq = useRef(0);
  /** The load that speaks for the page: the newest, or an older one for the same board when the newest failed. */
  const leadSeq = useRef(0);
  /** The loads not settled yet, by number, and what each asked for. */
  const pendingLoads = useRef(new Map<number, { sprintId: string | null; unit: ApiScrumBurnupUnit | null }>());
  /** The project on the page. A load for one the viewer has left changes nothing. */
  const projectRef = useRef(projectId);
  /**
   * Per-entity write sequence. Field edits are optimistic, but a story PATCH
   * costs ~1s (the backend makes ~6 sequential Supabase round-trips, including
   * a burnup snapshot), so a fast second click lands while the first is still
   * in flight. Without this, the *earlier* response arrives last and overwrites
   * the newer value — picking 13 then 5 snapped back to 13. Only the response
   * to the newest write for a given id is allowed to touch state.
   */
  const writeSeq = useRef<Map<string, number>>(new Map());
  const nextWrite = (id: string) => {
    const seq = (writeSeq.current.get(id) ?? 0) + 1;
    writeSeq.current.set(id, seq);
    return seq;
  };
  const committedSeq = useRef(0);
  const prRefreshedFor = useRef<string | null>(null);
  /** Sprint currently being viewed; null = let the server pick the active one. */
  const sprintRef = useRef<string | null>(null);
  /** The sprint the leading load asked for (null: the server's pick), which may not be on screen yet. */
  const requestedSprint = useRef<string | null>(null);
  /**
   * The burnup unit asked for; null = the server's default (hours on a project that counts hours;
   * otherwise points when every task in the sprint has them, else hours). A ref like `sprintRef`, not
   * state: `load` reads it, and a `load` that changed with it would rerun the mount effect below.
   */
  const unitRef = useRef<ApiScrumBurnupUnit | null>(null);
  /** The unit asked for when the board on screen was loaded: what a failed switch goes back to. */
  const shownUnit = useRef<ApiScrumBurnupUnit | null>(null);

  /**
   * Fetch the board. It never sets `loading` itself: the initial state, `selectSprint` and
   * `setBurnupUnit` do, so the mount effect below sets no state synchronously. A load that fails
   * while a board is on screen leaves that board there, as it was, and says so in a notice.
   * Resolves false when it raised that problem.
   */
  const load = useCallback(
    (sprintId: string | null): Promise<boolean> => {
      if (!projectId || projectId !== projectRef.current) return Promise.resolve(true);
      const seq = ++requestSeq.current;
      leadSeq.current = seq;
      requestedSprint.current = sprintId;
      const unit = unitRef.current;
      pendingLoads.current.set(seq, { sprintId, unit });
      /** The unit this load ends up asking for: the server's default once it has refused points. */
      let asked = unit;
      const left = () => projectId !== projectRef.current;
      const fetchBoard = (named: ApiScrumBurnupUnit | null) =>
        api.getScrumBoard(projectId, sprintId ?? undefined, named ?? undefined);
      // A promise chain, as classContext's loader: state changes only in its
      // callbacks, which react-hooks/set-state-in-effect accepts for the mount
      // effect below (it does not for an async function's catch/finally).
      return fetchBoard(unit)
        .catch((err: unknown) => {
          // The sprint can no longer draw points (a teammate has just added a task without them):
          // the board opens in its default unit instead of failing, and later reloads ask for that.
          // A newer request may have picked a unit since; that choice stays.
          if (unit !== 'points' || !(err instanceof ApiError) || err.status !== 422) throw err;
          if (!left() && sprintId === requestedSprint.current && unitRef.current === unit) unitRef.current = null;
          asked = null;
          return fetchBoard(null);
        })
        .then((next) => {
          pendingLoads.current.delete(seq);
          if (left() || seq < committedSeq.current) return true; // a newer load already won
          // Another sprint or unit was asked for since: this one would flash by on the way to it.
          if (seq !== leadSeq.current && (sprintId !== requestedSprint.current || asked !== unitRef.current)) return true;
          committedSeq.current = seq;
          sprintRef.current = next.sprint_id;
          shownUnit.current = asked;
          boardRef.current = next; // at once, not with the effect above: a load may fail before it runs
          setBoard(next);
          setMoved(null); // what changes place now is not the person's move
          setError(null);
          return true;
        })
        .catch((err: unknown) => {
          pendingLoads.current.delete(seq);
          if (left() || seq !== leadSeq.current) return true; // a newer load is on its way, and speaks for itself
          const reason = err instanceof Error ? err.message : 'Failed to load the board';
          // An older load for the same board may still bring it: a sprint just picked, overtaken by the focus refresh.
          const older = [...pendingLoads.current]
            .filter(([, load]) => load.sprintId === requestedSprint.current && load.unit === unitRef.current)
            .map(([number]) => number);
          if (older.length > 0) leadSeq.current = Math.max(...older);
          if (!boardRef.current) {
            if (older.length === 0) setError(reason);
            return false;
          }
          if (older.length === 0) {
            requestedSprint.current = sprintRef.current;
            unitRef.current = shownUnit.current;
          }
          setNotice({ kind: 'error', message: `Couldn’t load the board: ${reason}` });
          return false;
        })
        .finally(() => {
          // The leading request ends loading. Background refreshes used to skip this,
          // so one that overtook a sprint switch left it loading for good.
          if (left() || seq !== leadSeq.current) return;
          setLoading(false);
          setPendingSprint(null);
        });
    },
    [projectId],
  );

  useEffect(() => {
    // `loading` is already true here: the initial state, or the reset above. Another project opens
    // in its default unit, as another sprint does.
    projectRef.current = projectId;
    pendingLoads.current.clear();
    unitRef.current = null;
    void load(null);
  }, [load, projectId]);

  /** Refresh cached PR/MR states once per project, after the board is on screen. */
  useEffect(() => {
    if (!projectId || !board || prRefreshedFor.current === projectId) return;
    prRefreshedFor.current = projectId;
    void api
      .refreshScrumPrStates(projectId)
      .then(({ updated }) => {
        if (!updated || Object.keys(updated).length === 0) return;
        setBoard((prev) =>
          prev
            ? {
                ...prev,
                stories: applyPrStates(prev.stories, updated),
                backlog: applyPrStates(prev.backlog, updated),
              }
            : prev,
        );
      })
      .catch(() => {
        /* Cached states stay as they are — never surfaced as a board error. */
      });
  }, [projectId, board]);

  /**
   * Load the board again: the sprint on screen, or, while a load is still unsettled (a sprint just
   * picked), the sprint that load asked for, so a reload behind a write never takes the viewer back.
   */
  const refresh = useCallback(
    () => load(requestSeq.current !== committedSeq.current ? requestedSprint.current : sprintRef.current),
    [load],
  );

  /** Pick up teammates' changes when the tab regains focus (the board has no realtime updates). */
  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const selectSprint = useCallback(
    (sprintId: string) => {
      // Each sprint opens in its own default unit, not in the one picked for the last sprint.
      unitRef.current = null;
      setLoading(true); // the page dims the old board until the new one is here; background refreshes don't
      setPendingSprint(sprintId);
      return load(sprintId);
    },
    [load],
  );

  /**
   * Redraw the burnup in `unit`: the shown sprint reloads as on a sprint switch, the old board dimmed meanwhile.
   * Background reloads keep the unit; another sprint opens in its own default. Points goes by name
   * only on a project that counts hours, where the server's default is hours. On a project that counts
   * points it is the default whenever the sprint can draw it, which is the only time the board offers
   * it, so no unit is sent. The server answers 422 to points the sprint can no longer draw, and `load`
   * then falls back to the default. Hours can always be drawn.
   */
  const setBurnupUnit = useCallback(
    (unit: ApiScrumBurnupUnit) => {
      const countsHours = boardRef.current?.project.progress_unit === 'hours';
      unitRef.current = unit === 'hours' || countsHours ? unit : null;
      setLoading(true);
      return load(sprintRef.current);
    },
    [load],
  );

  /**
   * Optimistic status change; rolls the card back and explains if the write fails. Every step also
   * writes the task's status into the refs that name it, across the sprint and the backlog, so a
   * dependent reads its blocker's new column at once. `saved` is the task as a save just returned it,
   * newer than the board's copy may be yet: the checks and a rollback read it.
   */
  const move = useCallback(
    async (taskId: string, to: ApiBoardStatus, saved?: ApiScrumTask): Promise<MoveOutcome> => {
      const current = boardRef.current;
      const found = current && findTask(current.stories, taskId);
      if (!current || !found) return 'failed';
      const snapshot = saved ? mergeTaskResponse(found, saved) : found;
      if (snapshot.status === to) return 'unchanged';
      // A blocked task never leaves To do: refused before asking, so the card never moves. The
      // copy may be stale (a teammate finished the blocker), so the board reloads behind the toast.
      // Checked before the hours: an estimate would not let a blocked task start.
      if (to !== 'todo' && isBlocked(snapshot)) {
        setNotice({ kind: 'error', message: blockedMessage(snapshot) });
        void refresh();
        return 'blocked';
      }
      // On a board that counts hours, a task without them stays in To do and nothing is sent: the
      // page asks for the estimate first.
      if (needsHours(snapshot, to, current.project.progress_unit)) return 'needs_hours';

      // Prefer the board's own member list: it carries the same display name
      // the server will reconcile with, whereas the auth token's metadata is
      // often just an email. Falls back to that when the viewer isn't a member
      // (an instructor or TA viewing a team's board).
      const mover = (viewerId && current.members.find((m) => m.user_id === viewerId)?.name)
        || viewerName;
      setMoved(taskId);
      setBoard((prev) => (prev ? {
        ...prev,
        stories: syncRefStatus(applyOptimisticMove(prev.stories, taskId, to, mover), taskId, to),
        backlog: syncRefStatus(prev.backlog, taskId, to),
      } : prev));
      try {
        const task = await api.moveScrumTask(taskId, to);
        setBoard((prev) => (prev ? {
          ...prev,
          stories: syncRefStatus(confirmMove(prev.stories, taskId, task), taskId, task.status),
          backlog: syncRefStatus(prev.backlog, taskId, task.status),
        } : prev));
        return 'moved';
      } catch (err) {
        setMoved(taskId);
        setBoard((prev) => (prev ? {
          ...prev,
          stories: syncRefStatus(rollbackMove(prev.stories, snapshot), taskId, snapshot.status),
          backlog: syncRefStatus(prev.backlog, taskId, snapshot.status),
        } : prev));
        setNotice(noticeFor(err, `Couldn't move ${snapshot.key}`));
        // The server refused a block, or a missing estimate, this copy did not show: reload it.
        if (err instanceof ApiError && (err.code === 'task_blocked' || err.code === 'task_needs_hours')) {
          void refresh();
        }
        return 'failed';
      }
    },
    [viewerName, viewerId, refresh],
  );

  const moveTask = useCallback((taskId: string, to: ApiBoardStatus) => move(taskId, to), [move]);

  /**
   * Field edits (points, title, tags…) apply locally first, then PATCH and
   * reconcile — the same lifecycle as a move. A full refresh here would freeze
   * the control for as long as the board's aggregate query takes.
   */
  const patchStory = useCallback(async (storyId: string, body: ApiUpdateStoryBody) => {
    const current = boardRef.current;
    const snapshot = current
      ? findStory(current.stories, storyId) ?? findStory(current.backlog, storyId)
      : null;
    if (!snapshot) return null;

    // An edit never moves a story: ranks change only through reorderStories and board loads, so
    // neither the response nor the rollback writes one (either may be older than a reorder made since).
    const local = (patch: Partial<ApiScrumStory>) => {
      const { rank: _rank, ...fields } = patch;
      setBoard((prev) => (prev ? {
        ...prev,
        stories: applyStoryPatch(prev.stories, storyId, fields),
        backlog: applyStoryPatch(prev.backlog, storyId, fields),
      } : prev));
    };

    const seq = nextWrite(storyId);
    local(body as Partial<ApiScrumStory>);
    try {
      const story = await api.updateStory(storyId, body);
      // A newer edit is already on screen and in flight — its response wins.
      if (writeSeq.current.get(storyId) !== seq) return story;
      // The PATCH response carries no children — keep the ones already loaded.
      local({ ...story, tasks: snapshot.tasks });
      return story;
    } catch (err) {
      // Rolling back to this snapshot would discard a newer pending edit.
      if (writeSeq.current.get(storyId) !== seq) return null;
      local(snapshot);
      setNotice(noticeFor(err, `Couldn’t save ${snapshot.key}`));
      return null;
    }
  }, []);

  const patchTask = useCallback(async (taskId: string, body: ApiUpdateTaskBody, reload = true) => {
    const current = boardRef.current;
    // A task on a backlog story lives in `backlog`, not the sprint's `stories`.
    const snapshot = current
      ? findTask(current.stories, taskId) ?? findTask(current.backlog, taskId)
      : null;
    if (!snapshot) return null;

    const local = (patch: Partial<ApiScrumTask>) =>
      setBoard((prev) => (prev ? {
        ...prev,
        stories: applyTaskPatch(prev.stories, taskId, patch),
        backlog: applyTaskPatch(prev.backlog, taskId, patch),
      } : prev));

    const seq = nextWrite(taskId);
    local(body as Partial<ApiScrumTask>);
    try {
      const task = await api.updateScrumTask(taskId, body);
      if (writeSeq.current.get(taskId) !== seq) return task;   // superseded
      // The response has no dependency lists, comment count or mover's name: the board's stay.
      setBoard((prev) => (prev ? {
        ...prev,
        stories: mapTask(prev.stories, taskId, (t) => mergeTaskResponse(t, task)),
        backlog: mapTask(prev.backlog, taskId, (t) => mergeTaskResponse(t, task)),
      } : prev));
      // Points and hours feed what only the board load computes: the burnup and its unit, the points
      // nudge and the sprint picker's progress. Reload behind the patch, without `loading`.
      if (reload && changesEstimate(snapshot, body)) void refresh();
      return task;
    } catch (err) {
      if (writeSeq.current.get(taskId) !== seq) return null;   // superseded
      local(snapshot);
      setNotice(noticeFor(err, `Couldn’t save ${snapshot.key}`));
      return null;
    }
  }, [refresh]);

  /** Run a write, refresh on success, and turn any failure into a notice. */
  const mutate = useCallback(
    async <T>(action: () => Promise<T>, failure: string, success?: string): Promise<T | null> => {
      try {
        const result = await action();
        const reloaded = await refresh();
        // One notice for both: the write is saved, and the board on screen does not show it yet.
        if (success) {
          setNotice(reloaded
            ? { kind: 'success', message: success }
            : { kind: 'error', message: `${success}, but the board couldn’t be reloaded` });
        }
        return result;
      } catch (err) {
        setNotice(noticeFor(err, failure));
        return null;
      }
    },
    [refresh],
  );

  const createStory = useCallback(
    (body: ApiCreateStoryBody) =>
      projectId ? mutate(() => api.createStory(projectId, body), 'Couldn’t create the story') : Promise.resolve(null),
    [mutate, projectId],
  );
  /** A sprint move still refetches — it reshuffles the lists. */
  const updateStory = useCallback(
    (storyId: string, body: ApiUpdateStoryBody) =>
      ('sprint_id' in body)
        ? mutate(() => api.updateStory(storyId, body), 'Couldn’t save the story')
        : patchStory(storyId, body),
    [mutate, patchStory],
  );
  /**
   * Put a sprint's stories, or the backlog's (`sprintId` null), in a new order: `storyIds` is every
   * story of that list. Optimistic: the list takes ranks 1 to n and is redrawn in that order at once.
   * A refused save puts the ranks it changed back and says why, and reloads the board (a 409 means a
   * teammate added, moved or deleted one of the list's stories since this board was loaded; any other
   * failure leaves the copy in doubt too), except when the read-only preview refused it before it left
   * the browser. A board load that landed during the save brought the server's ranks: those stay.
   * Resolves whether the order was saved.
   *
   * A board load under way while the order saves (the focus refresh, say) read the old order, and
   * landing after the redraw it puts that order back on screen. When there was one, the board loads
   * again once the order is saved, so the newest load has it.
   *
   * `movedId` is the story the person moved, for the list to show where it went.
   */
  const reorderStories = useCallback(
    async (sprintId: string | null, storyIds: string[], movedId: string | null = null): Promise<boolean> => {
      const current = boardRef.current;
      if (!projectId || !current) return false;
      const list = sprintId === null ? 'backlog' : 'stories';
      const before = new Map(current[list].map((s) => [s.id, s.rank]));
      const ranked = new Map<string, number | null>(storyIds.map((id, i) => [id, i + 1]));
      const loadsAtStart = requestSeq.current;
      const committedAtStart = committedSeq.current;
      const loadPending = loadsAtStart !== committedAtStart;
      setMoved(movedId);
      setBoard((prev) => (prev ? { ...prev, [list]: withRanks(prev[list], ranked) } : prev));
      try {
        await api.setStoryOrder(projectId, sprintId, storyIds);
        if (loadPending || requestSeq.current !== loadsAtStart) void refresh();
        return true;
      } catch (err) {
        // Only the ranks go back, an edit saved meanwhile (a story's points) staying, and only when
        // no load landed since: a load's ranks are the server's.
        if (committedSeq.current === committedAtStart) {
          setMoved(movedId);
          setBoard((prev) => (prev ? { ...prev, [list]: withRanks(prev[list], before) } : prev));
        }
        setNotice(noticeFor(err, 'Couldn’t save the order'));
        if (!(err instanceof ReadOnlyPreviewError)) void refresh();
        return false;
      }
    },
    [projectId, refresh],
  );
  /**
   * Delete a backlog story with its tasks. Resolves false when the write fails or is refused
   * (a story in a sprint, a read-only preview); the notice carries the reason.
   */
  const deleteStory = useCallback(
    (storyId: string): Promise<boolean> =>
      mutate(
        async () => { await api.deleteScrumStory(storyId); return true; },
        'Couldn’t delete the story',
        'Story deleted',
      ).then((ok) => ok === true),
    [mutate],
  );
  const createTask = useCallback(
    (storyId: string, body: ApiCreateTaskBody) =>
      mutate(() => api.createScrumTask(storyId, body), 'Couldn’t create the task'),
    [mutate],
  );
  const updateTask = useCallback(
    (taskId: string, body: ApiUpdateTaskBody) => patchTask(taskId, body),
    [patchTask],
  );
  /**
   * Save a task's fields, then move it: how a task without hours starts on a board that counts them.
   * A refused move leaves the saved fields in place; a failed save moves nothing.
   */
  const saveAndMoveTask = useCallback(
    async (taskId: string, body: ApiUpdateTaskBody, to: ApiBoardStatus): Promise<MoveOutcome> => {
      // The save's own reload would leave before the move and could land after it, putting the
      // card back where the board read it: one reload instead, once the move has its answer.
      const saved = await patchTask(taskId, body, false);
      if (!saved) return 'failed';
      const outcome = await move(taskId, to, saved);
      void refresh();
      return outcome;
    },
    [patchTask, move, refresh],
  );
  const deleteTask = useCallback(
    (taskId: string) => mutate(() => api.deleteScrumTask(taskId), 'Couldn’t delete the task', 'Task deleted'),
    [mutate],
  );
  /** Both sides of the edge change (one task's depends_on, the other's blocks): reload the board. */
  const addDependency = useCallback(
    (taskId: string, dependsOnTaskId: string) =>
      mutate(() => api.addTaskDependency(taskId, dependsOnTaskId), 'Couldn’t add the dependency'),
    [mutate],
  );
  const removeDependency = useCallback(
    (taskId: string, dependsOnTaskId: string) =>
      mutate(() => api.removeTaskDependency(taskId, dependsOnTaskId), 'Couldn’t remove the dependency'),
    [mutate],
  );
  // A team member can add a sprint of its own (sequence NULL) beside the class's scheduled ones. A
  // class with a sprint schedule caps the count at its sprint_count, and the API answers 409 past it.
  const createSprint = useCallback(
    (body: { name: string; starts_at: string; ends_at: string }) =>
      projectId ? mutate(() => api.createSprint(projectId, body), 'Couldn’t create the sprint', 'Sprint created') : Promise.resolve(null),
    [mutate, projectId],
  );
  const updateSettings = useCallback(
    (scale: ApiEstimateScale) =>
      projectId ? mutate(() => api.updateScrumSettings(projectId, scale), 'Couldn’t change the estimate scale') : Promise.resolve(null),
    [mutate, projectId],
  );

  return {
    board,
    moved,
    /** The first load, or a switch of sprint or unit with the old board still in `board`. */
    loading,
    /** The first load failed. Once there is a board, a failed load is a notice. */
    error,
    /** The sprint the viewer is on: the one just picked, from the moment it is picked. */
    selectedSprint: pendingSprint ?? board?.sprint_id ?? null,
    notice,
    clearNotice: useCallback(() => setNotice(null), []),
    /** Staff (instructors/TAs) read and comment but never mutate the board. */
    canWrite: board?.access === 'member',
    refresh,
    selectSprint,
    setBurnupUnit,
    moveTask,
    saveAndMoveTask,
    createStory,
    updateStory,
    reorderStories,
    deleteStory,
    createTask,
    updateTask,
    deleteTask,
    addDependency,
    removeDependency,
    createSprint,
    updateSettings,
  };
}
