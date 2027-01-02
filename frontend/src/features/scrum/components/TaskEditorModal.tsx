import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Loader2, Plus, X } from 'lucide-react';
import { Alert } from '@components/Alert/Alert';
import { Fold, FoldList } from '@components/Fold/Fold';
import { Menu, MenuItem } from '@components/Menu/Menu';
import { useDialog } from '@components/Modal/useDialog';
import { Popover } from '@components/Popover/Popover';
import { useKeptItems } from '@features/app/hooks/useKeptItems';
import type {
  ApiBoardStatus, ApiCreateTaskBody, ApiScrumMember, ApiScrumSprint, ApiScrumStory, ApiScrumTask, ApiTaskRef,
  ApiUpdateTaskBody,
} from '@/lib/api';
import { touchScreen } from '@/lib/touchScreen';
import { BOARD_COLUMNS, statusLabel, TASK_TAGS } from '../config/scrumTags';
import type { BoardStatus, EstimateScale } from '../config/scrumTags';
import { buildMemberMap } from '../scrumTypes';
import { blockedMessage, isBlocked } from '../utils/dependencies';
import { needsHours, parseHours } from '../utils/estimateHours';
import { isPrUrl } from '../utils/prLabel';
import { assignedTaskPoints, type ProgressUnit } from '../utils/rollups';
import CommentThread from './CommentThread';
import Fading from './Fading';
import HintLine from './HintLine';
import { PointPicker } from './ScalePicker';
import TagBadge from './TagBadge';
import './TaskEditorModal.scss';

const ignoreCommentError = () => {};
const sameTag = (tag: string) => tag;

interface Props {
  /** False while it leaves: the page keeps it, and its form, until it has gone. @default true */
  open?: boolean;
  /** The parent story — this editor is only reachable from its detail. */
  story: ApiScrumStory;
  /** Present = edit that task; absent = create a new one in the story. */
  task?: ApiScrumTask | null;
  members: ApiScrumMember[];
  scale: EstimateScale;
  saving?: boolean;
  /** Dismisses the editor entirely, back to the board. */
  onClose: () => void;
  /** Returns to the parent story's detail. Omit and the back arrow closes. */
  onBack?: () => void;
  onCreate?: (body: ApiCreateTaskBody) => void;
  onSave?: (body: ApiUpdateTaskBody) => void;
  /** Move the task to another column at once (no Save). Present only when the viewer can move
   *  this task: a team member, on a sprint story. Its select is the keyboard path for DnD. */
  onMove?: (to: BoardStatus) => void;
  /** A comment that failed to post (edit mode: an existing task has a thread). */
  onCommentError?: (message: string) => void;
  /** Refresh the board so the card's comment count stays in step. */
  onCommentPosted?: () => void;
  /** The board's sprints, to group the dependency picker ("Sprint 2", "Backlog"). */
  sprints: ApiScrumSprint[];
  /** Every task of the project (board.task_index), for the picker. */
  taskIndex: ApiTaskRef[];
  /** Open another task from its key (a dependency or a dependent); the page switches sprints if needed. */
  onOpenRef: (ref: ApiTaskRef) => void;
  /** It leaves for the task opened from its key, and not for its story. @default false */
  wentOn?: boolean;
  /** Present only when the viewer can edit dependencies (a team member). */
  onAddDependency?: (dependsOnTaskId: string) => void;
  onRemoveDependency?: (dependsOnTaskId: string) => void;
  /** What the board counts progress in: on 'hours' the hours are what count, and points are for planning.
   *  @default 'points' */
  progressUnit?: ProgressUnit;
  /**
   * The column the user chose for a task that needs hours to go there (a drag out of To do on a board
   * that counts hours): pre-selected, with the hours box focused and an alert asking for the estimate.
   */
  startIn?: ApiBoardStatus;
  /** Save the fields, then move the task to `to`: Save's action while a chosen column waits for hours. */
  onSaveAndMove?: (body: ApiUpdateTaskBody, to: BoardStatus) => void;
}

/**
 * Create or edit a task inside a story. Always rendered by ScrumBoardPage as
 * the *only* modal on screen — opening it closes the story detail rather than
 * stacking over it — and every task still carries its
 * parent story, reachable through the back arrow.
 *
 * Points are capped at what the parent story has left:
 * the story estimate is a budget in both directions — a story cannot drop below
 * what its tasks claim, and a task cannot claim more than the story has.
 *
 * An existing task's comment thread sits below the form's actions.
 *
 * An existing task also lists what it depends on and what it blocks, each key a
 * link to that task. Adding or removing a dependency applies at once, not on Save; while the task is
 * blocked, its Status select offers only To do.
 *
 * A shell of its own on the kit's useDialog, not the kit's Modal: the scrim scrolls a long form, because a
 * body that scrolls (the Modal's) would clip the label menu that opens part-way down it.
 */
export default function TaskEditorModal({
  open = true, story, task = null, members, scale, saving = false, onClose, onBack, onCreate, onSave, onMove,
  onCommentError, onCommentPosted, sprints, taskIndex, onOpenRef, wentOn = false, onAddDependency, onRemoveDependency,
  progressUnit = 'points', startIn, onSaveAndMove,
}: Props) {
  const hourly = progressUnit === 'hours';
  /** A column chosen for a task that needs hours first: it applies with Save, after the estimate. */
  const [heldStatus, setHeldStatus] = useState<BoardStatus | null>(startIn ?? null);
  /** Whether the editor opened on a held column, so the hours box takes focus rather than the title. */
  const [opensOnHours] = useState(startIn != null);
  const hoursRef = useRef<HTMLInputElement>(null);
  // Ids of its own: the editor of the task before this one may still be leaving.
  const uid = useId();
  const back = onBack ?? onClose;
  const editing = task != null;
  const memberMap = useMemo(() => buildMemberMap(members), [members]);
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description_md ?? '');
  const [tags, setTags] = useState<string[]>(task?.tags ?? []);
  const { kept: tagChips, drop: dropTag } = useKeptItems(tags, sameTag);
  const [points, setPoints] = useState<number | undefined>(task?.points ?? undefined);
  // A string, so the box can hold what is being typed; sent as a number.
  const [hours, setHours] = useState(task?.estimate_hours == null ? '' : String(task.estimate_hours));
  // Firefox and Safari give a number box's unreadable text ("4h") as '' — not a cleared box.
  const [hoursBad, setHoursBad] = useState(false);
  const [assignee, setAssignee] = useState(task?.assignee_id ?? '');
  const [prUrl, setPrUrl] = useState(task?.pr_url ?? '');
  const [labelsOpen, setLabelsOpen] = useState(false);
  /** The task picked in the dependency picker, '' for none. */
  const [pick, setPick] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);
  const labelsButtonRef = useRef<HTMLButtonElement>(null);
  const prInvalid = prUrl.trim() !== '' && !isPrUrl(prUrl.trim());
  const { hours: hoursValue, invalid: hoursInvalid } = parseHours(hours, hoursBad);
  // A held column needs an estimate in the box: Save waits for one.
  const hoursMissing = heldStatus != null && hoursValue == null;

  // What the task depends on, and what depends on it. A new task has neither.
  const dependsOn = task?.depends_on ?? [];
  const blocks = task?.blocks ?? [];
  const blocked = task != null && isBlocked(task);
  // The picker: the project's other tasks by sprint, in the board's sprint order, then the backlog.
  // Never the task itself, what it already depends on, or what depends on it (a direct cycle; a
  // deeper one is refused by the API, whose reason the page shows).
  const taken = new Set([task?.id, ...dependsOn.map((d) => d.id), ...blocks.map((d) => d.id)]);
  const offerable = taskIndex.filter((t) => !taken.has(t.id));
  const pickerGroups = [
    ...sprints.map((s) => ({
      id: s.id,
      label: s.status === 'completed' ? `${s.name} (completed)` : s.name,
      tasks: offerable.filter((t) => t.sprint_id === s.id),
    })),
    { id: 'backlog', label: 'Backlog', tasks: offerable.filter((t) => t.sprint_id === null) },
  ].filter((g) => g.tasks.length > 0);

  /** One dependency (or dependent) row: its key opens it; `onRemove` only for a dependency. */
  const refRow = (ref: ApiTaskRef, onRemove?: (id: string) => void) => (
    <div className="task-editor__dep">
      <button type="button" className="task-editor__dep-key" onClick={() => onOpenRef(ref)}>
        {ref.key}
      </button>
      <span className="task-editor__dep-title">{ref.title}</span>
      <span className={`task-editor__dep-status task-editor__dep-status--${ref.status}`}>
        {statusLabel(ref.status)}
      </span>
      {onRemove && (
        <button
          type="button"
          className="task-editor__dep-remove"
          aria-label={`Remove dependency on ${ref.key}`}
          onClick={() => onRemove(ref.id)}
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}
    </div>
  );

  // Budget left for this task: siblings count against the story, but the task's
  // own current points are its to keep when re-pointing.
  const siblingPoints = assignedTaskPoints(story) - (task?.points ?? 0);
  const ceiling = story.points == null ? null : Math.max(0, story.points - siblingPoints);

  // The title takes focus when the editor opens, and only then; on a touch screen the sheet does, so the
  // keyboard stays down. One opened to estimate a task before it starts focuses the hours instead.
  const sheetRef = useRef<HTMLDivElement>(null);
  const { mounted, closing, onScrimDown } = useDialog({
    open, onClose, sheetRef, initialFocusRef: opensOnHours ? hoursRef : touchScreen() ? sheetRef : titleRef,
  });
  /** A press began on the scrim. The scrim answers the click that ends it: a press on its own scrollbar makes none. */
  const pressed = useRef(false);

  /**
   * The Status select. A task the saved copy says needs hours for that column holds the choice for
   * Save, with the hours box focused; going back to its own column lets the choice go. Anything else
   * moves at once.
   */
  const chooseStatus = (to: BoardStatus) => {
    if (!task) return;
    if (to === task.status) {
      setHeldStatus(null);
      return;
    }
    if (onSaveAndMove && needsHours(task, to, progressUnit)) {
      setHeldStatus(to);
      hoursRef.current?.focus();
      return;
    }
    setHeldStatus(null);
    onMove?.(to);
  };

  const toggleTag = (tag: string) =>
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));

  // Keyboard users were inside the menu, so hand focus back to its trigger; a click
  // elsewhere then moves focus wherever it landed.
  const closeLabels = useCallback(() => {
    setLabelsOpen(false);
    if (document.activeElement?.closest('.task-editor__labels-menu')) labelsButtonRef.current?.focus();
  }, []);

  const submit = () => {
    const trimmed = title.trim();
    if (!trimmed || saving || prInvalid || hoursInvalid || hoursMissing) return;
    if (editing) {
      // Edits send the full field set with explicit nulls: clearing a description,
      // unassigning or unlinking a PR must persist. `undefined` would be dropped
      // from the JSON body, and the server would keep the old value.
      const body: ApiUpdateTaskBody = {
        title: trimmed,
        description_md: description.trim() || null,
        tags,
        points,
        estimate_hours: hours.trim() === '' ? null : Number(hours),
        assignee_id: assignee || null,
        pr_url: prUrl.trim() || null,
      };
      if (heldStatus != null && onSaveAndMove) onSaveAndMove(body, heldStatus);
      else onSave?.(body);
      return;
    }
    onCreate?.({
      title: trimmed,
      ...(description.trim() ? { description_md: description.trim() } : {}),
      ...(tags.length ? { tags } : {}),
      ...(points != null ? { points } : {}),
      ...(hours.trim() ? { estimate_hours: Number(hours) } : {}),
      ...(assignee ? { assignee_id: assignee } : {}),
    });
  };

  if (!mounted) return null;
  return createPortal(
    <div
      className={`task-editor-backdrop${closing ? ' task-editor-backdrop--closing' : ''}`}
      onMouseDown={(e) => { pressed.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (pressed.current) onScrimDown(e); }}
      role="presentation"
    >
      <div
        ref={sheetRef}
        className={wentOn ? 'task-editor task-editor--went-on' : 'task-editor'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        tabIndex={-1}
      >
        <button className="task-editor__close" onClick={onClose} aria-label="Close">
          <X size={20} />
        </button>

        {/* Back to the story this task belongs to — also the parent reference.
            The page swaps the two modals, so this is navigation, not a close. */}
        {/* Explicit label: the key and title spans are adjacent in the DOM, so the
            computed name would otherwise run them together ("US-1Login flow"). */}
        <button
          type="button"
          className="task-editor__back"
          aria-label={`Back to ${story.key} ${story.title}`}
          onClick={back}
        >
          <ArrowLeft size={13} aria-hidden="true" />
          <span className="task-editor__back-key">{story.key}</span>
          <span className="task-editor__back-title">{story.title}</span>
        </button>

        <h2 className="task-editor__title" id={`${uid}-title`}>
          {editing ? `Edit ${task.key}` : `New task in ${story.key}`}
        </h2>

        <Fold open={heldStatus != null} className="task-editor__needs-hours">
          <Alert tone="info">Estimate this task before it starts</Alert>
        </Fold>

        {/* The board's keyboard/assistive path: HTML5 drag and drop is mouse-only. */}
        {editing && onMove && (
          <div className="task-editor__field task-editor__status">
            <label className="task-editor__label" htmlFor={`${uid}-status`}>Status</label>
            <select
              id={`${uid}-status`}
              value={heldStatus ?? task.status}
              aria-describedby={`${uid}-status-hint`}
              onChange={(e) => chooseStatus(e.target.value as BoardStatus)}
            >
              {/* A blocked task cannot leave To do: the same rule as the card and the board. */}
              {BOARD_COLUMNS.map((c) => (
                <option key={c.id} value={c.id} disabled={blocked && c.id !== 'todo'}>{c.label}</option>
              ))}
            </select>
            <span className="task-editor__hint" id={`${uid}-status-hint`}>
              {blocked ? blockedMessage(task) : heldStatus != null ? 'Applies when you save.' : 'Applies right away.'}
            </span>
          </div>
        )}

        <div className="task-editor__field">
          <label className="task-editor__label" htmlFor={`${uid}-title-input`}>Title</label>
          <input
            ref={titleRef}
            id={`${uid}-title-input`}
            type="text"
            value={title}
            maxLength={200}
            placeholder="What needs doing?"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          />
        </div>

        <div className="task-editor__field">
          <label className="task-editor__label" htmlFor={`${uid}-description`}>Description</label>
          <textarea
            id={`${uid}-description`}
            aria-describedby={`${uid}-description-hint`}
            rows={3}
            value={description}
            placeholder="What does done look like?"
            onChange={(e) => setDescription(e.target.value)}
          />
          <span className="task-editor__hint" id={`${uid}-description-hint`}>
            **bold** · `code` · - lists
          </span>
        </div>

        <div className="task-editor__field">
          <span className="task-editor__label" id={`${uid}-tags-label`}>Labels</span>
          <div className="task-editor__tags" role="group" aria-labelledby={`${uid}-tags-label`}>
            {tagChips.map(({ id, item: tag, open: on, added }) => (
              <Fading key={id} open={on} appear={added} onLeft={() => dropTag(id)}>
                <TagBadge tag={tag} onRemove={() => toggleTag(tag)} />
              </Fading>
            ))}
            <Popover
              open={labelsOpen}
              onClose={closeLabels}
              padded={false}
              anchor={
                <button
                  ref={labelsButtonRef}
                  type="button"
                  className="task-editor__add-label"
                  aria-haspopup="menu"
                  aria-expanded={labelsOpen}
                  onClick={() => setLabelsOpen((open) => !open)}
                >
                  <Plus size={12} aria-hidden="true" />
                  {tags.length ? 'Label' : 'Add label'}
                </button>
              }
            >
              {/* Stays open while toggling, so several labels take one trip. */}
              <Menu ariaLabel="Labels" autoFocus onClose={closeLabels} className="task-editor__labels-menu">
                {TASK_TAGS.map((tag) => (
                  <MenuItem
                    key={tag}
                    checked={tags.includes(tag)}
                    icon={<Check size={14} aria-hidden="true" />}
                    onSelect={() => toggleTag(tag)}
                  >
                    <TagBadge tag={tag} />
                  </MenuItem>
                ))}
              </Menu>
            </Popover>
          </div>
        </div>

        <div className="task-editor__field">
          <span className="task-editor__label" id={`${uid}-points-label`}>Points</span>
          <PointPicker
            scale={scale}
            value={points}
            onChange={setPoints}
            disabledAbove={ceiling}
            disabledReason={ceiling != null
              ? `${story.key} has ${ceiling} pts left — raise the story's points to go higher`
              : undefined}
            describedBy={ceiling != null
              ? `${uid}-points-hint ${uid}-points-budget`
              : `${uid}-points-hint`}
          />
          {/* A task's points, not its story's, are what the burnup counts; on an hours board, its hours are. */}
          <span className="task-editor__hint" id={`${uid}-points-hint`}>
            {hourly ? "Optional: the task's size for planning" : 'Used by the burnup'}
          </span>
          {ceiling != null && (
            <span className="task-editor__hint" id={`${uid}-points-budget`}>
              {ceiling > 0
                ? `${ceiling} of ${story.points} pts available in ${story.key}`
                : `${story.key}'s ${story.points} pts are fully assigned — raise the story to add more`}
            </span>
          )}
        </div>

        <div className="task-editor__row">
          <div className="task-editor__field">
            <label className="task-editor__label" htmlFor={`${uid}-estimate`}>Time estimate</label>
            <div className="task-editor__hours">
              <input
                ref={hoursRef}
                id={`${uid}-estimate`}
                type="number"
                inputMode="numeric"
                min={1}
                max={15}
                step={1}
                value={hours}
                placeholder="4"
                aria-invalid={hoursInvalid || hoursMissing || undefined}
                aria-describedby={hourly ? `${uid}-estimate-hint ${uid}-estimate-rule` : `${uid}-estimate-hint`}
                onChange={(e) => setHours(e.target.value)}
                // Every keystroke, not only a value change: deleting unreadable text leaves the value
                // at '' (no onChange), and the box must stop reading as invalid then.
                onInput={(e) => setHoursBad(e.currentTarget.validity.badInput)}
              />
              <span className="task-editor__hours-unit" aria-hidden="true">h</span>
            </div>
            <HintLine id={`${uid}-estimate-hint`} error={hoursInvalid || hoursMissing}>
              {hoursInvalid ? 'Enter whole hours, 1 to 15.' : 'Whole hours, up to 15.'}
            </HintLine>
            {hourly && (
              <span className="task-editor__hint" id={`${uid}-estimate-rule`}>
                Required to start the task · counts toward progress
              </span>
            )}
          </div>

          <div className="task-editor__field">
            <label className="task-editor__label" htmlFor={`${uid}-assignee`}>Assignee</label>
            <select
              id={`${uid}-assignee`}
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Unassigned</option>
              {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </select>
          </div>
        </div>

        {/* create_task takes no PR, and a PR usually follows the task it closes. */}
        {editing && (
          <div className="task-editor__field">
            <label className="task-editor__label" htmlFor={`${uid}-pr`}>Pull request</label>
            <input
              id={`${uid}-pr`}
              type="url"
              value={prUrl}
              maxLength={500}
              placeholder="https://github.com/team/repo/pull/42"
              aria-invalid={prInvalid || undefined}
              aria-describedby={`${uid}-pr-hint`}
              onChange={(e) => setPrUrl(e.target.value)}
            />
            <HintLine id={`${uid}-pr-hint`} error={prInvalid}>
              {prInvalid
                ? 'Paste a GitHub pull request link (…/pull/42) or a git.ucsc.edu merge request link.'
                : 'Its open, draft, merged or closed state shows on the card. A private repo needs a token in board settings.'}
            </HintLine>
          </div>
        )}

        {editing && (
          <section className="task-editor__deps" aria-labelledby={`${uid}-deps-title`}>
            <h3 className="task-editor__section-title" id={`${uid}-deps-title`}>Depends on</h3>
            <FoldList
              className="task-editor__dep-list"
              items={dependsOn}
              itemKey={(d) => d.id}
              empty={<p className="task-editor__hint">No dependencies.</p>}
              renderItem={(d) => refRow(d, onRemoveDependency)}
            />
            {onAddDependency && (
              <div className="task-editor__dep-add">
                <label className="sr-only" htmlFor={`${uid}-dep-pick`}>Add a dependency</label>
                <select id={`${uid}-dep-pick`} value={pick} onChange={(e) => setPick(e.target.value)}>
                  <option value="">Add a dependency…</option>
                  {pickerGroups.map((g) => (
                    <optgroup key={g.id} label={g.label}>
                      {g.tasks.map((t) => <option key={t.id} value={t.id}>{`${t.key} · ${t.title}`}</option>)}
                    </optgroup>
                  ))}
                </select>
                <button
                  type="button"
                  className="task-editor__dep-add-button"
                  disabled={!pick}
                  onClick={() => { onAddDependency(pick); setPick(''); }}
                >
                  Add
                </button>
              </div>
            )}
            <span className="task-editor__hint">
              Applies right away. A task in To do can’t start until every task it depends on is done.
            </span>
            {blocks.length > 0 && (
              <>
                <h3 className="task-editor__section-title">Blocks</h3>
                <ul className="task-editor__dep-list">{blocks.map((d) => <li key={d.id}>{refRow(d)}</li>)}</ul>
              </>
            )}
          </section>
        )}

        <footer className="task-editor__foot">
          <button type="button" className="task-editor__cancel" onClick={onClose}>Cancel</button>
          {/* Busy is not disabled: the button keeps its colour and focus, and submit()'s
              in-flight guard ignores a second click. Disabled means "can't submit yet". */}
          <button
            type="button"
            className="task-editor__submit"
            onClick={submit}
            disabled={!title.trim() || prInvalid || hoursInvalid || hoursMissing}
            aria-busy={saving}
          >
            {saving && <Loader2 className="task-editor__spinner" size={14} aria-hidden="true" />}
            {saving ? 'Saving…' : editing ? 'Save task' : 'Add task'}
          </button>
        </footer>

        {/* After the footer, so the form and its actions stay on the first screen; the
            backdrop scrolls a long thread. Posting never touches the form's fields. */}
        {editing && (
          <section className="task-editor__comments">
            <h3 className="task-editor__section-title">Comments</h3>
            <CommentThread
              key={task.id}
              parent={{ kind: 'tasks', id: task.id, key: task.key }}
              members={memberMap}
              onError={onCommentError ?? ignoreCommentError}
              onPosted={onCommentPosted}
            />
          </section>
        )}
      </div>
    </div>,
    document.body,
  );
}
