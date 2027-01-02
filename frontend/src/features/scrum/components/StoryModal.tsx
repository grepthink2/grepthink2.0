import { Fragment, useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { InlineConfirm } from '@components/ConfirmDialog/ConfirmDialog';
import { Fold, FoldList } from '@components/Fold/Fold';
import { Modal } from '@components/Modal/Modal';
import MarkdownText from '@components/Markdown/MarkdownText';
import type {
  ApiScrumSprint, ApiScrumStory, ApiScrumTask, ApiUpdateStoryBody,
} from '@/lib/api';
import { touchScreen } from '@/lib/touchScreen';
import { statusLabel } from '../config/scrumTags';
import type { EstimateScale } from '../config/scrumTags';
import type { MemberMap } from '../scrumTypes';
import { personOf, UNKNOWN_PERSON } from '../scrumTypes';
import { isBacklogStory } from '../utils/backlog';
import { cleanCriteria, criteriaFit, sameCriteria } from '../utils/criteria';
import { assignedTaskPoints, remainingStoryPoints, storyHours, storyRollup } from '../utils/rollups';
import { EstimateChip, PointsChip, UserPair } from './Chips';
import CommentThread from './CommentThread';
import CriteriaEditor from './CriteriaEditor';
import Fading from './Fading';
import { PointPicker } from './ScalePicker';
import TagBadge from './TagBadge';
import './StoryModal.scss';

export interface StoryModalProps {
  /** False while it leaves: the page keeps it, and its story, until it has gone. @default true */
  open?: boolean;
  /** It takes the place of a task it holds, by that task's Back, so it settles from the side it went to. @default false */
  cameBack?: boolean;
  story: ApiScrumStory;
  members: MemberMap;
  sprints: ApiScrumSprint[];
  scale: EstimateScale;
  canWrite?: boolean;
  onClose: () => void;
  onUpdateStory: (body: ApiUpdateStoryBody) => void;
  /** Open the task editor for this task. The page swaps modals rather than
   *  stacking them — story and task detail are never on screen together. */
  onOpenTask: (task: ApiScrumTask) => void;
  /** Open the task editor in create mode for this story. */
  onAddTask: () => void;
  /** Resolves once the task is gone from the board, or the delete was refused: its question stays, busy, until then. */
  onDeleteTask: (taskId: string) => void | Promise<unknown>;
  /** Delete this story and its tasks; offered for a backlog story only. */
  onDeleteStory: () => void;
  /** The story delete is in flight: its confirm button says so and ignores clicks. */
  deleting?: boolean;
  onCommentError: (message: string) => void;
  /** Refresh the board so comment counts on cards stay accurate. */
  onCommentPosted: () => void;
}

/** What the sticky confirm is asking about, if anything. */
type Confirm = { kind: 'task'; task: ApiScrumTask } | { kind: 'story' } | null;

/** What an edit opens on: the field the reader asked to change takes the cursor. */
type EditFocus = 'title' | 'description' | 'criteria';

/**
 * Story detail — acceptance criteria, description, meta, the child tasks and the story's comment
 * thread. Edit changes the title, the criteria and the description in place.
 *
 * Task rows show where each task is but do not move it: that happens on the board,
 * by drag and drop, or from the task's own editor, whose Status select is the
 * keyboard/assistive path (HTML5 drag and drop is mouse-only).
 */
export default function StoryModal({
  open = true, cameBack = false, story, members, sprints, scale, canWrite = true,
  onClose, onUpdateStory, onOpenTask, onAddTask, onDeleteTask, onDeleteStory, deleting = false,
  onCommentError, onCommentPosted,
}: StoryModalProps) {
  const [confirm, setConfirm] = useState<Confirm>(null);
  /** Another question while one is up is a new row at once, so Cancel takes focus again. */
  const [question, setQuestion] = useState(0);
  const [deletingTask, setDeletingTask] = useState(false);
  // In-place editing of the story's text (the create-only StoryEditorModal has
  // always pointed here for edits; until 2026-09-25 nothing was wired).
  const [editing, setEditing] = useState<null | EditFocus>(null);
  /** Each edit's form is new, also over the last one's while that fades: it takes focus, and its rows are its own. */
  const [edit, setEdit] = useState(0);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftCriteria, setDraftCriteria] = useState<string[]>([]);
  const sheetRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const criteria = story.acceptance_criteria;
  // A criterion past its soft limit is kept and flagged; Save waits until it fits.
  const canSave = Boolean(draftTitle.trim()) && criteriaFit(draftCriteria);

  const { tasksDone, tasksTotal, pointsDone } = storyRollup(story);
  const hours = storyHours(story);
  const assigned = assignedTaskPoints(story);
  const reporter = personOf(members, story.reporter_id, UNKNOWN_PERSON);
  const assignee = personOf(members, story.assignee_id);
  const backlog = isBacklogStory(story);
  // The story's points are a budget: once its tasks claim them all,
  // no task can be added. A story without points is never capped (null).
  const capped = remainingStoryPoints(story) === 0;
  const taskCount = story.tasks.length;
  const storyQuestion = taskCount === 0
    ? `Delete ${story.key}? Its comments go too. This can't be undone.`
    : `Delete ${story.key} and its ${taskCount} task${taskCount === 1 ? '' : 's'}? `
      + 'Their comments and history go too. This can\'t be undone.';

  // Esc backs out of an edit first; only a second Esc closes the story. Taken in the capture phase, ahead
  // of the dialog, which hears it in the bubble phase; the × and the scrim still close at once. With focus in
  // another dialog, the ⌘K palette over this one, the key is that dialog's.
  useEffect(() => {
    if (!open || !editing) return undefined;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;
      const inDialog = document.activeElement?.closest('[role="dialog"]');
      if (inDialog && inDialog !== sheetRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      setEditing(null);
    };
    document.addEventListener('keydown', onEscape, true);
    return () => document.removeEventListener('keydown', onEscape, true);
  }, [open, editing]);

  const ask = (next: Confirm) => {
    // A delete under way keeps its question, which says so, until it ends.
    if (deleting || deletingTask) return;
    if (confirm) setQuestion(question + 1);
    setConfirm(next);
  };

  const deleteConfirmed = async () => {
    if (confirm?.kind !== 'task') {
      onDeleteStory();
      return;
    }
    setDeletingTask(true);
    await onDeleteTask(confirm.task.id);
    setDeletingTask(false);
    setConfirm(null);
    // The question's focus goes to the sheet, since the row that asked has gone. Focus moved elsewhere meanwhile stays.
    const active = document.activeElement;
    if (!active || active === document.body || questionRef.current?.contains(active)) {
      sheetRef.current?.focus({ preventScroll: true });
    }
  };

  /**
   * `focus` picks which field takes the cursor: the one the reader asked to change. Adding criteria
   * to a story without any opens on one empty row. Edit asks for no field of its own, so on a touch
   * screen the sheet takes focus and the keyboard stays down.
   */
  const startEdit = (focus: EditFocus) => {
    setDraftTitle(story.title);
    setDraftDescription(story.description_md ?? '');
    setDraftCriteria(focus === 'criteria' && criteria.length === 0 ? [''] : criteria);
    setEdit(edit + 1);
    setEditing(focus);
    if (focus === 'title' && touchScreen()) sheetRef.current?.focus({ preventScroll: true });
  };

  const saveEdit = () => {
    if (!canSave) return;
    const title = draftTitle.trim();
    const description = draftDescription.trim();
    const kept = cleanCriteria(draftCriteria);
    // Only what changed: an untouched title shouldn't re-save, a cleared description goes as
    // null, which the API treats as "clear", and the criteria go as the whole list ([] clears it).
    const body: ApiUpdateStoryBody = {};
    if (title !== story.title) body.title = title;
    if (description !== (story.description_md ?? '')) body.description_md = description || null;
    if (!sameCriteria(kept, criteria)) body.acceptance_criteria = kept;
    if (Object.keys(body).length) onUpdateStory(body);
    setEditing(null);
  };

  return (
    <Modal
      ref={sheetRef}
      open={open}
      onClose={onClose}
      width={640}
      className={cameBack ? 'story-modal story-modal--came-back' : 'story-modal'}
      // The sheet, not its first field: that is the comment box, at the end of the story.
      initialFocusRef={sheetRef}
      glideKey={editing ? 'edit' : 'read'}
      title={
        <>
          <span className="story-modal__key">{story.key}</span>{' '}
          <span className="story-modal__swap">
            <Fading over open={editing !== null} className="story-modal__title-edit">
              <input
                key={edit}
                className="story-modal__title-input"
                aria-label="Story title"
                value={draftTitle}
                maxLength={200}
                autoFocus={editing === 'title' && !touchScreen()}
                onChange={(e) => setDraftTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); }}
              />
            </Fading>
            <Fading over open={!editing}>{story.title}</Fading>
          </span>
        </>
      }
      // Beside the key, and out of the heading, which names the dialog.
      tabs={canWrite && (
        <Fading open={!editing}>
          <button type="button" className="story-modal__edit" onClick={() => startEdit('title')}>
            <Pencil size={12} aria-hidden="true" />
            Edit
          </button>
        </Fading>
      )}
    >
      <div className="story-modal__body">
        <div className="story-modal__meta">
          {story.points != null && <PointsChip points={story.points} />}
          {hours != null && <EstimateChip estimate={`${hours}h`} />}
          <UserPair reporter={reporter} assignee={assignee} size="sm" />
          <span className="story-modal__rollup">
            {tasksDone}/{tasksTotal} tasks{story.points ? ` · ${pointsDone}/${story.points} pts` : ''}
          </span>
        </div>

        {canWrite && (
          <div className="story-modal__points">
            <span className="story-modal__label">Points</span>
            <PointPicker
              scale={scale}
              value={story.points}
              onChange={(points) => onUpdateStory({ points })}
              disabledBelow={assigned || null}
              disabledReason={`${assigned} pts are committed to this story's tasks — delete a task to go lower`}
            />
          </div>
        )}

        {/* What the story says, and the form that edits it, in one place. */}
        {(canWrite || criteria.length > 0 || story.description_md) && (
          <div className="story-modal__swap">
            <Fading as="div" over open={!editing} className="story-modal__text">
              {criteria.length > 0 ? (
                <section className="story-modal__criteria">
                  <h3 className="story-modal__section-title" id="story-modal-criteria-title">Acceptance criteria</h3>
                  <ol className="story-modal__criteria-list" aria-labelledby="story-modal-criteria-title">
                    {criteria.map((c, i) => <li key={i}>{c}</li>)}
                  </ol>
                </section>
              ) : canWrite && (
                <button type="button" className="story-modal__add-criteria" onClick={() => startEdit('criteria')}>
                  <Plus size={12} aria-hidden="true" />
                  Add acceptance criteria
                </button>
              )}
              {story.description_md ? (
                <div className="story-modal__description">
                  <MarkdownText>{story.description_md}</MarkdownText>
                </div>
              ) : canWrite && (
                <button type="button" className="story-modal__add-description" onClick={() => startEdit('description')}>
                  <Plus size={12} aria-hidden="true" />
                  Add a description
                </button>
              )}
            </Fading>
            <Fading as="div" over open={editing !== null} className="story-modal__edit-form">
              <Fragment key={edit}>
                <CriteriaEditor value={draftCriteria} onChange={setDraftCriteria} autoFocus={editing === 'criteria'} />
                <label className="story-modal__label" htmlFor="story-modal-description">Description</label>
                <textarea
                  id="story-modal-description"
                  aria-describedby="story-modal-description-hint"
                  rows={6}
                  value={draftDescription}
                  maxLength={20000}
                  placeholder="Notes, links, anything the team needs…"
                  autoFocus={editing === 'description'}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveEdit(); }}
                />
                <div className="story-modal__edit-foot">
                  <span className="story-modal__hint" id="story-modal-description-hint">
                    **bold** · `code` · - lists · ⌘/Ctrl+Enter to save
                  </span>
                  <button type="button" className="story-modal__edit-cancel" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="story-modal__edit-save"
                    onClick={saveEdit}
                    disabled={!canSave}
                  >
                    Save
                  </button>
                </div>
              </Fragment>
            </Fading>
          </div>
        )}

        <section className="story-modal__tasks">
          <h3 className="story-modal__section-title">Tasks</h3>
          <FoldList
            className="story-modal__task-list"
            items={story.tasks}
            itemKey={(t) => t.id}
            empty={<p className="story-modal__empty">No tasks yet.</p>}
            renderItem={(t) => (
              <div className="story-modal__task">
                <span className="story-modal__task-key">{t.key}</span>
                <button
                  type="button"
                  className="story-modal__task-title"
                  onClick={() => onOpenTask(t)}
                >
                  {t.title}
                </button>
                <span className="story-modal__task-tags">
                  {t.tags.slice(0, 2).map((tag) => <TagBadge key={tag} tag={tag} />)}
                </span>
                <span className="story-modal__task-status">{statusLabel(t.status)}</span>
                {canWrite && (
                  <button
                    type="button"
                    className="story-modal__task-delete"
                    aria-label={`Delete ${t.key}`}
                    onClick={() => ask({ kind: 'task', task: t })}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            )}
          />

          {canWrite && (
            <>
              <button
                type="button"
                className="story-modal__add-task"
                onClick={onAddTask}
                disabled={capped}
                aria-describedby={capped ? 'story-modal-cap' : undefined}
              >
                <Plus size={14} aria-hidden="true" /> Add task
              </button>
              <Fold open={capped}>
                <p className="story-modal__cap" id="story-modal-cap">
                  {`All ${story.points} points are assigned. Raise the story's points to add a task.`}
                </p>
              </Fold>
            </>
          )}
        </section>

        {/* The story's own thread; staff comment too, though they never edit the board. A task's thread is in its editor. */}
        <section className="story-modal__comments">
          <h3 className="story-modal__section-title">Comments</h3>
          <CommentThread
            key={story.id}
            parent={{ kind: 'stories', id: story.id, key: story.key }}
            members={members}
            onError={onCommentError}
            onPosted={onCommentPosted}
          />
        </section>

        {canWrite && (
          <footer className="story-modal__foot">
            <label className="story-modal__sprint">
              <span className="story-modal__label">Sprint</span>
              {/* A backlog story (a legacy archived one too, whatever sprint it still names)
                  shows a placeholder, never "Backlog": picking any sprint moves it there. */}
              <select
                value={backlog ? '' : story.sprint_id ?? ''}
                onChange={(e) => onUpdateStory({ sprint_id: e.target.value || null })}
              >
                {backlog
                  ? <option value="" disabled>Move to a sprint…</option>
                  : <option value="">Backlog</option>}
                {sprints.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.status === 'completed' ? `${s.name} (completed)` : s.name}
                  </option>
                ))}
              </select>
            </label>
            {/* Only from the backlog: a sprint's scope never drops by deletion. */}
            <Fading open={backlog}>
              <button
                type="button"
                className="story-modal__delete"
                onClick={() => ask({ kind: 'story' })}
              >
                Delete story
              </button>
            </Fading>
          </footer>
        )}

        <div className="story-modal__confirm" ref={questionRef}>
          <InlineConfirm
            key={question}
            open={confirm !== null}
            message={confirm?.kind === 'task'
              ? `Delete ${confirm.task.key}? This also removes its comments and move history.`
              : storyQuestion}
            confirmLabel={confirm?.kind === 'task' ? 'Delete task' : 'Delete story'}
            busy={deleting || deletingTask}
            onConfirm={() => { void deleteConfirmed(); }}
            onCancel={() => setConfirm(null)}
          />
        </div>
      </div>
    </Modal>
  );
}
