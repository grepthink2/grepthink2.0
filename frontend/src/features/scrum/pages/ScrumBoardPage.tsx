import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams, useLocation } from 'react-router-dom';
import { ArrowLeft, Settings } from 'lucide-react';
import { SegmentedControl, type SegmentedOption } from '@components/SegmentedControl/SegmentedControl';
import { Fold, FoldList } from '@components/Fold/Fold';
import Skeleton from '@components/Skeleton/Skeleton';
import { ToastStack } from '@components/Toast/Toast';
import { useToasts } from '@components/Toast/useToasts';
import { useStagger } from '@components/hooks/useStagger';
import { useAuth } from '@/lib/auth';
import { useSelectedClassRole } from '@/lib/classContext';
import { usePreview } from '@/lib/previewContext';
import type {
  ApiBoardStatus, ApiCreateStoryBody, ApiCreateTaskBody, ApiScrumBurnupUnit, ApiScrumStory, ApiScrumTask, ApiTaskRef,
  ApiUpdateTaskBody,
} from '@/lib/api';
import BacklogRow from '../components/BacklogRow';
import BurnupChart from '../components/BurnupChart';
import { BOARD_VIEWS, type BoardView } from '../config/boardViews';
import ScrumBoard from '../components/ScrumBoard';
import StoryModal from '../components/StoryModal';
import StoryStrip from '../components/StoryStrip';
import BoardSettingsModal from '../components/BoardSettingsModal';
import ConnectAssistant from '../components/ConnectAssistant';
import ImportNudge from '../components/ImportNudge';
import { MOVE_IN_NUDGE_ON } from '@features/connector/config/moveInNudge';
import DocumentsTab from '@features/documents/components/DocumentsTab';
import { Button } from '@components/Button/Button';
import SprintPicker from '../components/SprintPicker';
import SprintEditorModal, { type SprintDraft } from '../components/SprintEditorModal';
import StoryEditorModal from '../components/StoryEditorModal';
import TaskEditorModal from '../components/TaskEditorModal';
import { useBoardOrder } from '../hooks/useBoardOrder';
import { useOpening } from '../hooks/useOpening';
import { useScrumBoard } from '../hooks/useScrumBoard';
import { buildMemberMap, type StoryOrderControl } from '../scrumTypes';
import { isBacklogStory } from '../utils/backlog';
import { collectTasks } from '../utils/rollups';
import { newSprintDraft } from '../utils/sprints';
import '../scrum.scss';
import './ScrumBoardPage.scss';


const VIEW_LABELS: Record<BoardView, string> = {
  board: 'Board',
  backlog: 'Backlog',
  burnup: 'Burnup',
  documents: 'Documents',
};

function parseView(raw: string | null): BoardView {
  return BOARD_VIEWS.includes(raw as BoardView) ? (raw as BoardView) : 'board';
}

/** On a chart an import through the connector rebuilt, so backdated work reads as what it is. */
const IMPORTED_NOTE = 'Includes imported work';

/** A team with no sprints: its class has no sprint schedule, which only the class's instructor sets. */
const NO_SCHEDULE = 'This class has no sprint schedule yet. Your instructor sets it in Class Settings.';
const NO_SCHEDULE_TEAM = 'This class has no sprint schedule yet. Your instructor sets it in Class Settings, or your team can create a sprint now.';
const SET_SCHEDULE = "Set the sprint schedule in Class Settings to create this team's sprints.";

const UNIT_OPTIONS: SegmentedOption<ApiScrumBurnupUnit>[] = [
  { value: 'points', label: 'Points' },
  { value: 'hours', label: 'Hours' },
];

/** Why a sprint's burnup is in hours: it has a task without points, or no task yet. */
function hoursNote(withoutPoints: number): string {
  const count = withoutPoints > 0
    ? ` (${withoutPoints} ${withoutPoints === 1 ? 'task' : 'tasks'} without points)`
    : '';
  return `Burnup in hours · Add points to tasks for a points burnup${count}`;
}

/** The first load's shell — mirrors the real layout so there is no shift on data arrival. */
export function ScrumBoardSkeleton() {
  return (
    <div className="scrum-board" aria-busy="true">
      <div className="scrum-board__header">
        <Skeleton width={180} height={26} />
        <div className="scrum-board__header-actions">
          <Skeleton width={140} height={34} radius={7} />
          <Skeleton width={34} height={34} radius={7} />
          <Skeleton width={110} height={34} radius={7} />
        </div>
      </div>
      <Skeleton width={260} height={30} radius={7} />
      <div className="scrum-board__stories">
        {[0, 1, 2].map((i) => <Skeleton key={i} height={92} radius={10} />)}
      </div>
      <div className="scrum-board__columns">
        {[0, 1, 2].map((i) => <Skeleton key={i} height={220} radius={10} />)}
      </div>
    </div>
  );
}

/** Per-project scrum board (spec: docs/superpowers/specs/2026-08-12-scrum-board-design.md). */
export default function ScrumBoardPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const { user } = useAuth();
  const viewerName = (user?.user_metadata as { full_name?: string } | undefined)?.full_name
    ?? user?.email
    ?? 'You';

  const {
    board, moved, loading, error, selectedSprint, notice, clearNotice, canWrite,
    selectSprint, setBurnupUnit, moveTask, saveAndMoveTask, createStory, updateStory, reorderStories, deleteStory, createTask,
    updateTask, deleteTask, addDependency, removeDependency, updateSettings, refresh, createSprint,
  } = useScrumBoard(projectId, viewerName, user?.id);
  const { toasts, push, dismiss } = useToasts();
  // Your role in the selected class. The board's payload names no class, and a team's board is
  // normally opened from its own class, so the selected class stands in for the board's.
  const classRole = useSelectedClassRole();
  const { isPreviewing } = usePreview();

  const view = parseView(searchParams.get('view'));
  const openTaskId = searchParams.get('task');
  const openStoryId = searchParams.get('story');
  const sprintParam = searchParams.get('sprint');
  const [addTaskStoryId, setAddTaskStoryId] = useState<string | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  /**
   * A drag that needs the task's hours first: the column chosen, which the task's editor opens on.
   * Only the editor of that task reads it, and any change of ?task= drops it.
   */
  const [startIn, setStartIn] = useState<{ taskId: string; to: ApiBoardStatus } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creatingStory, setCreatingStory] = useState(false);
  const [savingStory, setSavingStory] = useState(false);
  const [deletingStory, setDeletingStory] = useState(false);
  /** The New sprint form's starting values while it is open. */
  const [sprintDraft, setSprintDraft] = useState<SprintDraft | null>(null);
  const [savingSprint, setSavingSprint] = useState(false);
  /** Burnups that have drawn, and boards whose bars have (one that was left for another tab): a tab opened again is still. */
  const [drawn, setDrawn] = useState<string[]>([]);
  const markDrawn = (key: string) => setDrawn((prev) => (prev.includes(key) ? prev : [...prev, key]));
  // Whatever leaves the Board tab, a press on another or a ?view= link, its bars have drawn.
  const [lastView, setLastView] = useState(view);
  if (view !== lastView) {
    setLastView(view);
    if (lastView === 'board' && board) markDrawn(`${projectId}:board`);
  }
  const [storyFilter, setStoryFilter] = useState<string | null>(null);
  /** A story list's new order is saving: its Move up and Move down wait (StoryOrderButtons). */
  const [orderSaving, setOrderSaving] = useState(false);
  /** What the board's polite live region last said about a saved move ("US-3 moved to 2 of 5"). */
  const [orderStatus, setOrderStatus] = useState('');
  /** The story whose Move up or Move down was pressed, and which: it keeps focus as its list redraws. */
  const orderFocus = useRef<{ storyId: string; direction: 'up' | 'down' } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const projectName = (location.state as { projectName?: string } | null)?.projectName;
  const connectRef = useRef<HTMLButtonElement>(null);

  const members = useMemo(() => buildMemberMap(board?.members ?? []), [board?.members]);
  const storyKeys = useMemo(() => {
    const all = [...(board?.stories ?? []), ...(board?.backlog ?? [])];
    return Object.fromEntries(all.map((s) => [s.id, s.key]));
  }, [board?.stories, board?.backlog]);

  const tasks = useMemo(
    () => collectTasks(board?.stories ?? [], storyFilter),
    [board?.stories, storyFilter],
  );

  const allStories = useMemo(
    () => [...(board?.stories ?? []), ...(board?.backlog ?? [])],
    [board?.stories, board?.backlog],
  );

  /**
   * Exactly one modal is ever open. A task deep
   * link (?task=, also what a mention notification links to) opens the *task*,
   * with its story reachable by the back arrow; the story detail opens on its
   * own. They swap rather than stacking: the scrim stays, and the old sheet leaves as the new one settles.
   */
  const openTaskPair = useMemo(() => {
    if (!openTaskId) return null;
    // find() rather than a loop with an early return, which the React Compiler's
    // analysis (react-hooks/preserve-manual-memoization) cannot keep memoized.
    const story = allStories.find((s) => s.tasks.some((x) => x.id === openTaskId));
    const task = story?.tasks.find((x) => x.id === openTaskId);
    return story && task ? { story, task } : null;
  }, [allStories, openTaskId]);

  const openStory: ApiScrumStory | null = useMemo(
    () => (openStoryId ? allStories.find((s) => s.id === openStoryId) ?? null : null),
    [allStories, openStoryId],
  );

  /** Story whose "Add task" was pressed — create mode for the same editor. */
  const addTaskStory: ApiScrumStory | null = useMemo(
    () => (addTaskStoryId ? allStories.find((s) => s.id === addTaskStoryId) ?? null : null),
    [allStories, addTaskStoryId],
  );

  // Two editors take turns, so a task opened from another's (a dependency) has its own sheet, and the first one leaves.
  const openId = openTaskPair?.task.id ?? null;
  const [lastTurn, setLastTurn] = useState({ id: openId, odd: false });
  // The turn as of this render: read a render late, the new task would take the old one's editor first.
  const turn = openId === lastTurn.id ? lastTurn : { id: openId, odd: openId === null ? lastTurn.odd : !lastTurn.odd };
  if (turn !== lastTurn) setLastTurn(turn);
  const taskEditors = [
    useOpening('taskEditor', turn.odd ? null : openTaskPair, turn.odd ? null : openId),
    useOpening('otherTaskEditor', turn.odd ? openTaskPair : null, turn.odd ? openId : null),
  ];
  const shownAddTaskStory = openTaskPair ? null : addTaskStory;
  const newTask = useOpening('newTask', shownAddTaskStory, shownAddTaskStory?.id ?? null);
  const shownStory = openTaskPair || addTaskStory ? null : openStory;
  const storyDetail = useOpening('storyDetail', shownStory, shownStory?.id ?? null);
  const { shown: newTaskStory } = newTask;
  const { shown: detailStory } = storyDetail;
  const newStory = useOpening('newStory', creatingStory || null, creatingStory ? 'new' : null);
  const newSprint = useOpening('newSprint', sprintDraft, sprintDraft ? 'new' : null);
  const settings = useOpening('settings', settingsOpen || null, settingsOpen ? 'open' : null);
  /** A dialog is over the board, so what changes place on it does so at once. */
  const covered = [...taskEditors, newTask, storyDetail, newStory, newSprint, settings].some((dialog) => dialog.open);

  const backlogRef = useRef<HTMLDivElement>(null);
  useBoardOrder(backlogRef, { order: (board?.backlog ?? []).map((s) => s.id).join(' '), moved, covered, listKey: board?.project.id });

  // The story strip, then each column from its top, once: on the first board of this project that is on the Board
  // tab. The key is the board's own project, so another project's board arrives too, and another sprint does not.
  useStagger(panelRef, view === 'board' && Boolean(board?.sprint_id), {
    lists: '.scrum-board__stories, .gt-board__cards',
    items: '.story-slot, .gt-board__drag',
    arrivalKey: board?.project.id,
  });

  // The hook reports one notice at a time; hand each to the stack exactly once.
  useEffect(() => {
    if (!notice) return;
    push(notice.kind, notice.message);
    clearNotice();
  }, [notice, push, clearNotice]);

  // ?sprint= (search deep links): pick that sprint once the board knows it, then drop the
  // param so the sprint picker is free to move on. An unknown id is ignored — asking the
  // API for it would 404, which the hook renders as a board error.
  useEffect(() => {
    if (!board || !sprintParam) return;
    if (sprintParam !== board.sprint_id && board.sprints.some((s) => s.id === sprintParam)) {
      void selectSprint(sprintParam);
    }
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.delete('sprint');
      return params;
    }, { replace: true });
  }, [board, sprintParam, selectSprint, setSearchParams]);

  // While another sprint or unit loads, the old board is inert, so a control in it that had focus drops it: the
  // burnup's toggle, or an empty board's "Create a sprint". Once the board can be used again, focus goes to the
  // toggle's checked option, or to the picker, unless the viewer has moved on meanwhile. Not after a
  // ?sprint= deep link, which calls selectSprint itself: nothing had focus then.
  const pickerRef = useRef<HTMLButtonElement>(null);
  const unitToggleRef = useRef<HTMLDivElement>(null);
  const refocus = useRef<'picker' | 'unit' | null>(null);
  const pickSprint = (id: string) => {
    refocus.current = 'picker';
    void selectSprint(id);
  };
  const pickUnit = (unit: ApiScrumBurnupUnit) => {
    refocus.current = 'unit';
    void setBurnupUnit(unit);
  };
  useEffect(() => {
    if (loading || !refocus.current) return;
    const target = refocus.current === 'picker'
      ? pickerRef.current
      : unitToggleRef.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    refocus.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    target?.focus({ preventScroll: true });
  }, [loading]);

  // A moved story keeps the keyboard. Its list redraws at once in the new order, and again if the save
  // is refused, and a redrawn list can drop the focus of the button pressed; one that reached its end
  // is off, so focus takes the story's other button. Only while the keyboard is still with the
  // story, or was dropped to the page: a viewer who tabbed on or opened a story while the order saved
  // keeps what they went to, and the story lets go. Once the save settles, it lets go anyway.
  useEffect(() => {
    const target = orderFocus.current;
    if (!target) return;
    const group = [...(panelRef.current?.querySelectorAll<HTMLElement>('[data-order-story]') ?? [])]
      .find((el) => el.dataset.orderStory === target.storyId);
    const active = document.activeElement;
    const dropped = !active || active === document.body;
    if (!dropped && !(group?.contains(active) ?? false)) {
      orderFocus.current = null;
      return;
    }
    // Off at an end of the list, not while the order saves: that is every button's.
    const buttons = [...(group?.querySelectorAll<HTMLButtonElement>('button[data-direction]') ?? [])]
      .filter((b) => !(b.dataset.direction === 'up' ? group?.dataset.first : group?.dataset.last));
    // Within the story's buttons, one that is on keeps focus: only a dropped focus, or one left on a
    // button that reached its end, moves.
    const stays = !dropped && buttons.some((b) => b === active);
    const next = buttons.find((b) => b.dataset.direction === target.direction) ?? buttons[0];
    if (!stays && next) next.focus({ preventScroll: true });
    if (!orderSaving) orderFocus.current = null;
  }, [board, orderSaving]);

  /**
   * Patch ?task= / ?story= / ?sprint= in one navigation. setSearchParams does not queue like setState
   * (React Router's docs say so): each call starts from this render's params, so of two calls
   * in one event only the last lands. A handler that changes several passes them here, once.
   */
  const setParams = (patch: Partial<Record<'task' | 'story' | 'sprint', string | null>>) => {
    if ('task' in patch) setStartIn(null);
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(patch)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      return params;
    }, { replace: true });
  };
  const setTaskParam = (taskId: string | null) => setParams({ task: taskId });
  /**
   * The last step between two cards, for the side they take: back to this story from one of its tasks, or on from this
   * task (none: a new one) to another. By id, since a search or a link opens a card without a step.
   */
  const [step, setStep] = useState<{ backTo: string } | { onFrom: string | null } | null>(null);
  const wentOnFrom = (taskId: string | null) => step !== null && 'onFrom' in step && step.onFrom === taskId;
  /** The story modal is URL state too (?story=, a search deep link), like ?task=. */
  const setStoryParam = (storyId: string | null) => setParams({ story: storyId });

  const setView = (next: BoardView) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === 'board') params.delete('view');
      else params.set('view', next);
      return params;
    }, { replace: true });
  };

  const closeStory = () => {
    setStep(null);
    // Any ?task= left here names no task on this board (else its editor would show); it goes too.
    setParams({ story: null, task: null });
  };

  /** Board card or story row → the task's own detail. Closes the story. */
  const openTask = (task: ApiScrumTask) => {
    setParams({ story: null, task: task.id });
    setAddTaskStoryId(null);
    setStep(null);
  };

  /**
   * A dependency's (or dependent's) key in the task editor → that task. One in the shown
   * sprint or the backlog opens in place; one in another sprint goes through ?sprint=, which the
   * deep-link effect above switches to, and the editor opens once that board is on screen.
   */
  const openTaskRef = (ref: ApiTaskRef) => {
    setAddTaskStoryId(null);
    setStep({ onFrom: openTaskId });
    const otherSprint = ref.sprint_id && ref.sprint_id !== board?.sprint_id ? ref.sprint_id : null;
    setParams({ story: null, task: ref.id, sprint: otherSprint });
  };

  /**
   * Back arrow inside the task editor → its parent story, task closed. One transition for both: the
   * router navigates in one, so a new-task editor closed on its own would commit a screen with no
   * modal before the story opens.
   */
  const backToStory = (storyId: string) => {
    startTransition(() => {
      setParams({ task: null, story: storyId });
      setAddTaskStoryId(null);
      setStep({ backTo: storyId });
    });
  };

  /** Everything dismissed, back to the board. */
  const closeTaskEditor = () => {
    setTaskParam(null);
    setAddTaskStoryId(null);
  };

  const startAddTask = (storyId: string) => {
    setParams({ story: null, task: null });
    setAddTaskStoryId(storyId);
  };

  const handleCreateTask = async (storyId: string, body: ApiCreateTaskBody) => {
    setSavingTask(true);
    await createTask(storyId, body);
    setSavingTask(false);
    // Land back on the story so the new task is visible in context.
    backToStory(storyId);
  };

  const handleSaveTask = async (taskId: string, body: ApiUpdateTaskBody) => {
    setSavingTask(true);
    await updateTask(taskId, body);
    setSavingTask(false);
    closeTaskEditor();
  };

  /**
   * Save a task's fields, its new hours among them, then move it to the column chosen: how a task
   * without hours starts on a board that counts them. A refused move leaves the hours saved and the
   * card where it was, and the hook's toast says why.
   */
  const handleSaveAndMove = async (taskId: string, body: ApiUpdateTaskBody, to: ApiBoardStatus) => {
    setSavingTask(true);
    await saveAndMoveTask(taskId, body, to);
    setSavingTask(false);
    closeTaskEditor();
  };

  /** A card dropped on a column. One that needs its hours first opens its editor on that column. */
  const handleBoardMove = async (taskId: string, to: ApiBoardStatus) => {
    if (await moveTask(taskId, to) !== 'needs_hours') return;
    setAddTaskStoryId(null);
    setParams({ story: null, task: taskId });
    setStartIn({ taskId, to });
  };

  /** A refused delete leaves the story open: the hook's toast says why. */
  const handleDeleteStory = async (storyId: string) => {
    setDeletingStory(true);
    const ok = await deleteStory(storyId);
    setDeletingStory(false);
    if (ok) closeStory();              // drops ?story= and any stale ?task=
  };

  // The defaults read the clock, so they are worked out on the click, not during render.
  const openSprintEditor = () => setSprintDraft(newSprintDraft(board?.sprints ?? [], new Date()));
  // A class with a sprint schedule caps a team's sprints at its count; the API refuses one more.
  const sprintLimit = board?.project.sprint_limit ?? null;
  const canAddSprint = canWrite && (sprintLimit == null || (board?.sprints.length ?? 0) < sprintLimit);

  /** A new sprint is the one the board then shows, so a backlog story can move straight into it. */
  const handleCreateSprint = async (body: SprintDraft) => {
    setSavingSprint(true);
    const created = await createSprint(body);
    setSavingSprint(false);
    if (!created) return;              // the hook already raised the error toast
    setSprintDraft(null);
    pickSprint(created.id);
  };

  const handleCreateStory = async (body: ApiCreateStoryBody) => {
    setSavingStory(true);
    const created = await createStory(body);
    setSavingStory(false);
    if (!created) return;              // the hook already raised the error toast
    push('success', `${created.key} created`);
    // Continue the flow: land in the new story so its tasks can be added now. One transition closes
    // the editor and opens the story (the router navigates in one): never a commit with no modal.
    startTransition(() => {
      setCreatingStory(false);
      setStoryParam(created.id);
      setStep(null);
    });
  };

  /**
   * Swap the story at `index` of `list` (the shown sprint's, `sprintId`, or the backlog's, null) with its
   * neighbour. Once the order is saved, the live region says where the story went: the moved card is
   * all a sighted viewer needs, but a screen reader hears nothing of a redraw.
   */
  const moveStory = async (list: ApiScrumStory[], sprintId: string | null, index: number, direction: 'up' | 'down') => {
    const to = direction === 'up' ? index - 1 : index + 1;
    if (orderSaving || to < 0 || to >= list.length) return;
    const story = list[index];
    const ids = list.map((s) => s.id);
    [ids[index], ids[to]] = [ids[to], ids[index]];
    orderFocus.current = { storyId: story.id, direction };
    setOrderSaving(true);
    const saved = await reorderStories(sprintId, ids, story.id);
    setOrderSaving(false);
    if (saved) setOrderStatus(`${story.key} moved to ${to + 1} of ${list.length}`);
  };

  /** A team member's Move up and Move down for the story at `index` of `list`; staff get none. */
  const orderOf = (list: ApiScrumStory[], sprintId: string | null, index: number): StoryOrderControl | undefined => (
    canWrite
      ? {
          onMove: (direction) => { void moveStory(list, sprintId, index, direction); },
          first: index === 0,
          last: index === list.length - 1,
          busy: orderSaving,
        }
      : undefined
  );

  /** Every story again. The button that asks for it goes, so focus moves to the card that was picked. */
  const clearFilter = () => {
    panelRef.current?.querySelector<HTMLElement>('.gt-story--active')?.focus({ preventScroll: true });
    setStoryFilter(null);
  };

  /** Opens the header's connector popover, with focus on its ⓘ so the keyboard follows. */
  const openConnectAssistant = () => {
    const trigger = connectRef.current;
    trigger?.focus();
    if (trigger?.getAttribute('aria-expanded') === 'false') trigger.click();
  };

  if (loading && !board) return <ScrumBoardSkeleton />;

  if (!board) {
    return (
      <div className="scrum-board">
        <div className="scrum-board__error">
          <h2>Unable to load the board</h2>
          <p>{error ?? 'This project has no board yet.'}</p>
        </div>
      </div>
    );
  }

  // Another sprint or unit is on its way: the old board stays, dimmed and out of reach. The documents are the team's.
  const switching = loading && view !== 'documents';

  const sprint = board.sprints.find((s) => s.id === board.sprint_id) ?? null;
  const hasSprint = Boolean(sprint);
  const burnupUnit = board.burnup.unit;
  const unitsAvailable = board.burnup.units_available;
  // A sprint that draws in either unit offers both. One in hours that can't draw points says why
  // instead; one in hours by the viewer's choice needs no note, as the toggle already says it.
  const offersUnits = unitsAvailable.includes('points') && unitsAvailable.includes('hours');
  // A board that counts hours draws its burnup in hours by default: no note asks for points there.
  const progressUnit = board.project.progress_unit;
  const unitNote = progressUnit === 'points' && burnupUnit === 'hours' && !unitsAvailable.includes('points')
    ? hoursNote(board.burnup.tasks_without_points)
    : null;
  // Only the class's instructor sets the sprint schedule. Staff access also covers the class's TAs
  // and the team's meeting TA, so the instructor's role in the class is needed as well.
  const setsSchedule = board.access === 'staff' && classRole === 'instructor';
  // A team that can still bring its board in and hasn't started to.
  const invitesMoveIn = MOVE_IN_NUDGE_ON && canWrite && board.connector_ready && board.import_window_open
    && !board.has_imported_stories;

  return (
    <div className="scrum-board">
      <div className="scrum-board__header">
        <div>
          <Link
            to={`/app/projects/${projectId}`}
            state={projectName ? { projectName } : undefined}
            className="scrum-board__back"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            {projectName ? `Back to ${projectName}` : 'Back to project'}
          </Link>
          <h1 className="scrum-board__title">Scrum Board</h1>
          {projectName && <p className="scrum-board__subtitle">{projectName}</p>}
        </div>
        <div className="scrum-board__header-actions">
          {board.sprints.length > 0 && (
            <SprintPicker
              ref={pickerRef}
              sprints={board.sprints}
              selectedId={selectedSprint}
              onSelect={pickSprint}
              unit={burnupUnit}
              progressUnit={progressUnit}
              onNewSprint={canAddSprint ? openSprintEditor : undefined}
            />
          )}
          {canWrite && (
            <ConnectAssistant ref={connectRef} highlight={MOVE_IN_NUDGE_ON && board.connector_ready} />
          )}
          <button
            type="button"
            className="scrum-board__icon-button"
            aria-label="Board settings"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={16} />
          </button>
          <button
            type="button"
            className="scrum-board__primary"
            disabled={!canWrite}
            onClick={() => setCreatingStory(true)}
          >
            New Story
          </button>
        </div>
      </div>

      {invitesMoveIn && (
        <ImportNudge
          key={board.project.id}
          projectId={board.project.id}
          onConnect={openConnectAssistant}
          // The × goes with the notice: focus moves to the ⓘ that opens the same connector.
          onDismissed={() => connectRef.current?.focus({ preventScroll: true })}
        />
      )}

      <div className="scrum-board__views" role="tablist" aria-label="Board views">
        {BOARD_VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            className={`scrum-board__view${view === v ? ' scrum-board__view--active' : ''}`}
            onClick={() => setView(v)}
          >
            {VIEW_LABELS[v]}
          </button>
        ))}
      </div>

      <div
        className={`scrum-board__panel${switching ? ' scrum-board__panel--switching' : ''}`}
        role="tabpanel"
        aria-label={VIEW_LABELS[view]}
        aria-busy={switching || undefined}
        inert={switching}
        ref={panelRef}
      >
        {view === 'board' && (
          hasSprint ? (
            <>
              <StoryStrip
                key={board.sprint_id}
                stories={board.stories}
                moved={moved}
                covered={covered}
                cardProps={(s, i) => ({
                  members,
                  active: storyFilter === s.id,
                  onSelect: () => setStoryFilter(storyFilter === s.id ? null : s.id),
                  onOpen: () => setStoryParam(s.id),
                  order: orderOf(board.stories, board.sprint_id, i),
                  progressUnit,
                  barDrawn: drawn.includes(`${projectId}:board`),
                })}
              />
              <Fold open={storyFilter !== null}>
                <button type="button" className="scrum-board__clear-filter" onClick={clearFilter}>
                  Showing one story — show all
                </button>
              </Fold>
              <ScrumBoard
                tasks={tasks}
                members={members}
                storyKeys={storyKeys}
                canWrite={canWrite}
                onMove={(id, to) => { void handleBoardMove(id, to); }}
                onOpenTask={openTask}
                progressUnit={progressUnit}
                moved={moved}
                covered={covered}
                listKey={`${board.sprint_id} ${storyFilter ?? ''}`}
              />
            </>
          ) : (
            <div className="scrum-board__empty-state">
              <h2>No sprints yet</h2>
              <p>{setsSchedule ? SET_SCHEDULE : canWrite ? NO_SCHEDULE_TEAM : NO_SCHEDULE}</p>
              {canWrite && (
                <Button size="sm" className="scrum-board__empty-action" onClick={openSprintEditor}>
                  Create a sprint
                </Button>
              )}
            </div>
          )
        )}

        {view === 'backlog' && (
          <div ref={backlogRef}>
            <FoldList
              as="div"
              className="scrum-board__backlog"
              items={board.backlog}
              itemKey={(s) => s.id}
              resetKey={board.project.id}
              empty={(
                <div className="scrum-board__empty-state">
                  <h2>Backlog is empty</h2>
                  <p>Stories that aren't in a sprint show up here.</p>
                </div>
              )}
              renderItem={(s) => (
                <BacklogRow
                  story={s}
                  members={members}
                  onOpen={() => setStoryParam(s.id)}
                  onMoveToSprint={canWrite && board.sprint_id
                    ? () => updateStory(s.id, { sprint_id: board.sprint_id })
                    : undefined}
                  sprintName={sprint?.name ?? ''}
                  order={orderOf(board.backlog, null, board.backlog.indexOf(s))}
                />
              )}
            />
          </div>
        )}

        {view === 'burnup' && (
          hasSprint ? (
            <>
              {(offersUnits || unitNote) && (
                <div className="scrum-board__burnup-unit">
                  {offersUnits && (
                    <SegmentedControl
                      ref={unitToggleRef}
                      options={UNIT_OPTIONS}
                      value={burnupUnit}
                      onChange={pickUnit}
                      ariaLabel="Burnup unit"
                      size="sm"
                    />
                  )}
                  {unitNote && <p className="scrum-board__burnup-note">{unitNote}</p>}
                </div>
              )}
              <div className="scrum-board__charts">
                {board.burnup.sprint && (
                  <div className="scrum-board__chart-panel">
                    <BurnupChart
                      labels={board.burnup.sprint.labels}
                      scope={board.burnup.sprint.scope}
                      completed={board.burnup.sprint.completed}
                      unit={burnupUnit}
                      title={`${sprint!.name} burnup`}
                      subtitle={board.burnup.sprint.subtitle}
                      note={board.burnup.sprint.imported ? IMPORTED_NOTE : undefined}
                      still={drawn.includes(`${projectId}:sprint`)}
                      onDrawn={() => markDrawn(`${projectId}:sprint`)}
                    />
                  </div>
                )}
                <div className="scrum-board__chart-panel">
                  <BurnupChart
                    labels={board.burnup.cumulative.labels}
                    scope={board.burnup.cumulative.scope}
                    completed={board.burnup.cumulative.completed}
                    unit={burnupUnit}
                    title="Cumulative burnup"
                    subtitle={board.burnup.cumulative.subtitle}
                    note={board.burnup.cumulative.imported ? IMPORTED_NOTE : undefined}
                    still={drawn.includes(`${projectId}:cumulative`)}
                    onDrawn={() => markDrawn(`${projectId}:cumulative`)}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="scrum-board__empty-state">
              <h2>Nothing to chart yet</h2>
              <p>Burnup appears once the team has a sprint underway.</p>
            </div>
          )
        )}

        {view === 'documents' && projectId && (
          // Keyed by the sprints: a new one adds its report, so the tab reads its list again.
          <DocumentsTab key={board.sprints.length} projectId={projectId} canStart={canWrite && !isPreviewing} projectName={projectName} />
        )}
      </div>

      {/* One modal at a time: the task editor takes precedence over the story
          detail, and opening either closes the other. Each stays mounted, and shows what it
          held, until it has left (useOpening).
          Keyed by opening: another ?task= starts a fresh form, while a refetch of the same
          task (after a comment is posted) keeps the unsaved edits. */}
      {taskEditors.map(({ open, shown: taskPair, key }) => taskPair && (
        <TaskEditorModal
          key={key}
          open={open}
          story={taskPair.story}
          task={taskPair.task}
          members={board.members}
          scale={board.project.estimate_scale}
          progressUnit={progressUnit}
          saving={savingTask}
          onClose={closeTaskEditor}
          onBack={() => backToStory(taskPair.story.id)}
          onSave={(body) => handleSaveTask(taskPair.task.id, body)}
          startIn={startIn?.taskId === taskPair.task.id ? startIn.to : undefined}
          onSaveAndMove={canWrite && !isBacklogStory(taskPair.story)
            ? (body, to) => { void handleSaveAndMove(taskPair.task.id, body, to); }
            : undefined}
          // Staff never move tasks, and the optimistic move only knows sprint stories.
          onMove={canWrite && !isBacklogStory(taskPair.story)
            ? (to) => moveTask(taskPair.task.id, to)
            : undefined}
          onCommentError={(m) => push('error', m)}
          onCommentPosted={refresh}
          sprints={board.sprints}
          taskIndex={board.task_index}
          onOpenRef={openTaskRef}
          wentOn={wentOnFrom(taskPair.task.id)}
          // Staff see both lists and change neither.
          onAddDependency={canWrite ? (id) => addDependency(taskPair.task.id, id) : undefined}
          onRemoveDependency={canWrite ? (id) => removeDependency(taskPair.task.id, id) : undefined}
        />
      ))}

      {newTaskStory && (
        <TaskEditorModal
          key={newTask.key}
          open={newTask.open}
          story={newTaskStory}
          members={board.members}
          scale={board.project.estimate_scale}
          progressUnit={progressUnit}
          saving={savingTask}
          onClose={closeTaskEditor}
          onBack={() => backToStory(newTaskStory.id)}
          onCreate={(body) => handleCreateTask(newTaskStory.id, body)}
          sprints={board.sprints}
          taskIndex={board.task_index}
          onOpenRef={openTaskRef}
          wentOn={wentOnFrom(null)}
        />
      )}

      {detailStory && (
        <StoryModal
          key={storyDetail.key}
          open={storyDetail.open}
          cameBack={step !== null && 'backTo' in step && step.backTo === detailStory.id}
          story={detailStory}
          members={members}
          sprints={board.sprints}
          scale={board.project.estimate_scale}
          canWrite={canWrite}
          onClose={closeStory}
          onUpdateStory={(body) => updateStory(detailStory.id, body)}
          onOpenTask={openTask}
          onAddTask={() => startAddTask(detailStory.id)}
          onDeleteTask={deleteTask}
          onDeleteStory={() => handleDeleteStory(detailStory.id)}
          deleting={deletingStory}
          onCommentError={(m) => push('error', m)}
          onCommentPosted={refresh}
        />
      )}

      {newStory.shown && (
        <StoryEditorModal
          key={newStory.key}
          open={newStory.open}
          members={board.members}
          sprints={board.sprints}
          // The sprint just picked, even while its board loads.
          currentSprintId={selectedSprint}
          scale={board.project.estimate_scale}
          saving={savingStory}
          onClose={() => setCreatingStory(false)}
          onCreate={handleCreateStory}
        />
      )}

      {newSprint.shown && (
        <SprintEditorModal
          key={newSprint.key}
          open={newSprint.open}
          defaults={newSprint.shown}
          saving={savingSprint}
          onClose={() => setSprintDraft(null)}
          onCreate={handleCreateSprint}
        />
      )}

      {settings.shown && projectId && (
        <BoardSettingsModal
          key={settings.key}
          open={settings.open}
          projectId={projectId}
          scale={board.project.estimate_scale}
          canWrite={canWrite}
          onClose={() => setSettingsOpen(false)}
          onChangeScale={updateSettings}
          onNotice={push}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismiss} />
      {/* In place before the first move, so a screen reader hears every change to it. */}
      <p className="sr-only scrum-board__order-status" aria-live="polite">{orderStatus}</p>
    </div>
  );
}
