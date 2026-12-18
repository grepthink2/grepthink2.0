import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { ApiCreateStoryBody, ApiScrumMember, ApiScrumSprint } from '@/lib/api';
import type { EstimateScale } from '../config/scrumTags';
import { cleanCriteria, criteriaFit } from '../utils/criteria';
import CriteriaEditor from './CriteriaEditor';
import { PointPicker } from './ScalePicker';
import './StoryEditorModal.scss';

interface Props {
  members: ApiScrumMember[];
  sprints: ApiScrumSprint[];
  /** Sprint the board is currently showing — the default for a new story. */
  currentSprintId: string | null;
  scale: EstimateScale;
  saving?: boolean;
  onClose: () => void;
  onCreate: (body: ApiCreateStoryBody) => void;
}

/**
 * Create a User Story. Deliberately create-only: editing happens in
 * StoryModal, where the story's tasks and comments are also in reach.
 *
 * On success the caller opens the new story's detail, so the intended flow —
 * New Story → story → add tasks — continues without a second hunt.
 */
export default function StoryEditorModal({
  members, sprints, currentSprintId, scale, saving = false, onClose, onCreate,
}: Props) {
  const [title, setTitle] = useState('');
  const [criteria, setCriteria] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [points, setPoints] = useState<number | undefined>();
  const [assignee, setAssignee] = useState('');
  const [sprintId, setSprintId] = useState(currentSprintId ?? '');
  const titleRef = useRef<HTMLInputElement>(null);
  // A criterion past its soft limit is kept and flagged; the story waits until it fits.
  const ready = Boolean(title.trim()) && criteriaFit(criteria);

  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [onClose]);

  // The title takes focus when the form opens, and only then: the page passes a new onClose on
  // every render, and a board refresh while the form is open must not pull focus back to Title.
  useEffect(() => { titleRef.current?.focus(); }, []);

  const submit = () => {
    if (!ready || saving) return;
    const kept = cleanCriteria(criteria);
    onCreate({
      title: title.trim(),
      ...(description.trim() ? { description_md: description.trim() } : {}),
      ...(points != null ? { points } : {}),
      ...(assignee ? { assignee_id: assignee } : {}),
      // Omitted = backlog on create (the controller only sets non-null fields),
      // and the create body types sprint_id as optional rather than nullable.
      ...(sprintId ? { sprint_id: sprintId } : {}),
      // Blank rows are dropped, and a story without criteria sends none.
      ...(kept.length > 0 ? { acceptance_criteria: kept } : {}),
    });
  };

  return (
    <div className="story-editor-backdrop" onClick={onClose} role="presentation">
      <div
        className="story-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-editor-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="story-editor__close" onClick={onClose} aria-label="Close">
          <X size={20} />
        </button>
        <h2 className="story-editor__title" id="story-editor-title">New story</h2>

        <label className="story-editor__field">
          <span className="story-editor__label">Title</span>
          <input
            ref={titleRef}
            type="text"
            value={title}
            maxLength={200}
            placeholder="What should the team build?"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          />
        </label>

        <CriteriaEditor value={criteria} onChange={setCriteria} />

        {/* The hint sits outside the label so it can't leak into the
            textarea's accessible name; aria-describedby still announces it. */}
        <div className="story-editor__field">
          <label className="story-editor__label" htmlFor="story-editor-description">Description</label>
          <textarea
            id="story-editor-description"
            aria-describedby="story-editor-description-hint"
            rows={4}
            value={description}
            placeholder="Notes, links, anything the team needs…"
            onChange={(e) => setDescription(e.target.value)}
          />
          <span className="story-editor__hint" id="story-editor-description-hint">
            **bold** · `code` · - lists
          </span>
        </div>

        <div className="story-editor__field">
          <span className="story-editor__label">Points</span>
          <PointPicker scale={scale} value={points} onChange={setPoints} />
        </div>

        {/* No time estimate: a story's hours are the sum of its tasks'. */}
        <div className="story-editor__row">
          <label className="story-editor__field">
            <span className="story-editor__label">Assignee</span>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Unassigned</option>
              {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </select>
          </label>

          <label className="story-editor__field">
            <span className="story-editor__label">Sprint</span>
            <select value={sprintId} onChange={(e) => setSprintId(e.target.value)}>
              <option value="">Backlog</option>
              {sprints.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        </div>

        <footer className="story-editor__foot">
          <button type="button" className="story-editor__cancel" onClick={onClose}>Cancel</button>
          {/* Busy is not disabled: submit()'s in-flight guard ignores a second click. */}
          <button
            type="button"
            className="story-editor__submit"
            onClick={submit}
            disabled={!ready}
            aria-busy={saving}
          >
            {saving && <Loader2 className="story-editor__spinner" size={14} aria-hidden="true" />}
            {saving ? 'Creating…' : 'Create story'}
          </button>
        </footer>
      </div>
    </div>
  );
}
