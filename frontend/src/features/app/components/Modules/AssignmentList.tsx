import React, { useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react';
import { SquarePen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@components/Badge/Badge';
import { InfoPopover } from '@components/InfoPopover/InfoPopover';
import { ProgressBar } from '@components/ProgressBar/ProgressBar';
import { usePresence } from '@components/hooks/usePresence';
import { useReorder } from '@components/hooks/useReorder';
import { assignmentKind, KIND_LABEL } from '@features/app/assignmentKind';
import { useKeptItems } from '@features/app/hooks/useKeptItems';
import TsrSubmissions from './TsrSubmissions';
import { countOf, headerTotals, type TsrStats, type TsrTotals } from './submissionStats';
import { useRowIn } from './useRowIn';
import './AssignmentList.scss';

export type AssignmentStatus = 'active' | 'draft' | 'closed';

/** How a custom assignment's form stands. */
export interface AssignmentForm {
  status: 'none' | 'draft' | 'published';
  /** Published, and changed since. */
  hasChanges: boolean;
  /** Filled in one per team, so its counts are of teams. */
  byTeam: boolean;
}

export interface Assignment {
  id: string;
  title: string;
  /** Display string for the table, e.g. "Jan 12, 2026" */
  dueDate: string;
  /** Datetime for the editor — "yyyy-MM-dd HH:mm" */
  openDate: string;
  /** Datetime for the editor — "yyyy-MM-dd HH:mm" */
  dueDatetime: string;
  submitted: number;
  total: number;
  status: AssignmentStatus;
  assignmentType?: string;
  /** True when at least one TSR response exists (instructor Modules list). */
  hasTsrResponses?: boolean;
  /** True when at least one feedback response exists (instructor Modules list). */
  hasFeedbackResponses?: boolean;
  /** A TSR's counts (instructor Modules list); missing for any other type of assignment. */
  tsrStats?: TsrStats;
  /** ISO instants from the backend; dueAt is null when the assignment has no due date. */
  dueAt?: string | null;
  acceptUntil?: string | null;
  /** A custom assignment's only. */
  form?: AssignmentForm;
}

interface RowActions {
  onEdit?: (assignment: Assignment) => void;
  onViewTsr?: (assignment: Assignment) => void;
  onViewFeedback?: (assignment: Assignment) => void;
}

interface AssignmentListProps extends RowActions {
  /** A new array is a new reading of the list: rows that came or went since fade, and the others glide. */
  assignments: Assignment[];
  /** The assignment a person just saved: if that moved its row, the row settles last, ringed. */
  moved?: string | null;
  /** The table's body, for the arrival of its rows. */
  bodyRef?: RefObject<HTMLTableSectionElement | null>;
}

const statusLabel: Record<AssignmentStatus, string> = {
  active: 'Active',
  draft: 'Draft',
  closed: 'Closed',
};

/** What is under the title of a kind its row has to name: a custom form with where its questions stand. */
function KindLine({ assignment }: { assignment: Assignment }) {
  const kind = assignmentKind(assignment.assignmentType);
  if (kind !== 'custom' && kind !== 'unknown') return null;
  const { form } = assignment;
  return (
    <span className="assignment-list__kind">
      {KIND_LABEL[kind]}
      {kind === 'custom' && (
        !form || form.status === 'none'
          ? <span>No form yet</span>
          : <Badge size="sm" status={form.status === 'draft' ? 'form.draft' : form.hasChanges ? 'form.changed' : 'form.published'} />
      )}
    </span>
  );
}

/** A custom form's submissions, once it is published. */
function FormSubmissions({ assignment, pct, drawn }: { assignment: Assignment; pct: number; drawn: boolean }) {
  const { submitted, total, status, form } = assignment;
  // Back to a draft after students answered, it still has what they sent.
  if (status === 'draft' && !submitted) return <span className="submissions__label">—</span>;
  return (
    <>
      <span className="submissions__label">
        <Link className="assignment-list__title-link" to={`/app/modules/custom/${assignment.id}`} state={{ assignmentName: assignment.title }}>
          Responses
        </Link>{' '}
        {submitted} of {countOf(total, form?.byTeam ? 'team' : 'student')}
      </span>
      <ProgressBar value={drawn ? pct : 0} tone="warning" inline decorative />
    </>
  );
}

interface AssignmentRowProps extends RowActions {
  assignment: Assignment;
  totals: TsrTotals | null;
  open: boolean;
  added: boolean;
  onArrived: () => void;
  onLeft: () => void;
}

/** One row. A row of a table cannot fold: it fades, and the rows under it glide. */
function AssignmentRow({
  assignment, totals, open, added, onArrived, onLeft, onEdit, onViewTsr, onViewFeedback,
}: AssignmentRowProps) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  const { mounted } = usePresence(open, rowRef);
  const isIn = useRowIn(rowRef);
  const left = useEffectEvent(onLeft);
  // Once it has faded the list drops it, and the row stays until then: the glide of the rows under it starts from
  // their places in the last commit that had it.
  useLayoutEffect(() => {
    if (!mounted) left();
  }, [mounted]);

  const pct = assignment.total > 0 ? Math.round((assignment.submitted / assignment.total) * 100) : 0;
  const kind = assignmentKind(assignment.assignmentType);
  // The title's button opens the responses; the row itself only shows hover.
  let view: (() => void) | null = null;
  if (kind === 'tsr' && onViewTsr && assignment.hasTsrResponses) view = () => onViewTsr(assignment);
  if (kind === 'feedback' && onViewFeedback && assignment.hasFeedbackResponses) view = () => onViewFeedback(assignment);

  return (
    <tr
      ref={rowRef}
      data-reorder-id={assignment.id}
      className={!open ? 'assignment-list__row--leaving' : added ? 'assignment-list__row--added' : undefined}
      onAnimationEnd={(e) => {
        if (added && e.target === e.currentTarget) onArrived();
      }}
    >
      <td className="assignment-list__td-title">
        {view ? (
          <button type="button" className="assignment-list__title-link" onClick={view}>
            {assignment.title}
          </button>
        ) : (
          assignment.title
        )}
        <KindLine assignment={assignment} />
      </td>
      <td className="assignment-list__td-date">{assignment.dueDate}</td>
      <td className="assignment-list__td-submissions">
        {kind === 'custom' ? (
          <FormSubmissions assignment={assignment} pct={pct} drawn={isIn} />
        ) : kind === 'tsr' ? (
          assignment.tsrStats && assignment.tsrStats.teamsTotal > 0 ? (
            <TsrSubmissions stats={assignment.tsrStats} totals={totals} drawn={isIn} />
          ) : (
            <span className="submissions__label">—</span>
          )
        ) : assignment.total > 0 ? (
          <>
            <span className="submissions__label">
              {assignment.submitted}/{assignment.total}{' '}
              <span className="submissions__pct">({pct}%)</span>
            </span>
            <ProgressBar value={isIn ? pct : 0} tone="warning" inline decorative />
          </>
        ) : (
          <span className="submissions__label">—</span>
        )}
      </td>
      <td className="assignment-list__td-status">
        <span className={`status-badge status-badge--${assignment.status}`}>
          {statusLabel[assignment.status]}
        </span>
      </td>
      <td className="assignment-list__td-actions">
        {kind === 'custom' && (
          <Link className="edit-btn" to={`/app/forms/assignment/${assignment.id}`} state={{ assignmentName: assignment.title }}>
            Edit form
          </Link>
        )}
        {kind !== 'unknown' && (
          <button type="button" className="edit-btn" onClick={() => onEdit?.(assignment)}>
            <SquarePen size={13} />
            Edit
          </button>
        )}
      </td>
    </tr>
  );
}

const idOf = (assignment: Assignment) => assignment.id;

const AssignmentList: React.FC<AssignmentListProps> = ({
  assignments, moved = null, bodyRef: givenRef, onEdit, onViewTsr, onViewFeedback,
}) => {
  const ownRef = useRef<HTMLTableSectionElement>(null);
  const bodyRef = givenRef ?? ownRef;
  const { kept, drop, arrived } = useKeptItems(assignments, idOf);
  useReorder(bodyRef, { order: kept.map(({ id }) => id).join('|'), moved });
  const totals = headerTotals(assignments);

  return (
    <div className="assignment-list">
      <div className="assignment-list__header">
        <h2 className="assignment-list__title">Assignment Count</h2>
        <span className="assignment-list__count-badge">{assignments.length}</span>
        {totals && (
          <span className="assignment-list__tsr-totals">
            <span>{`TSRs: ${countOf(totals.teams, 'team')} · ${countOf(totals.students, 'student')}`}</span>
            <InfoPopover
              title="How TSRs are counted"
              label="About the TSR totals"
              body="Each TSR counts the students who were on a team by its due date, and anyone who submitted it. A student who joined a team later isn't counted for earlier TSRs."
              align="end"
            />
          </span>
        )}
      </div>

      <div className="assignment-list__table-card">
        <div className="assignment-list__table-wrapper">
          <table className="assignment-list__table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Due Date</th>
                <th>Submissions</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody ref={bodyRef}>
              {kept.map(({ id, item, open, added }) => (
                <AssignmentRow
                  key={id}
                  assignment={item}
                  totals={totals}
                  open={open}
                  added={added}
                  onArrived={() => arrived(id)}
                  onLeft={() => drop(id)}
                  onEdit={onEdit}
                  onViewTsr={onViewTsr}
                  onViewFeedback={onViewFeedback}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AssignmentList;
