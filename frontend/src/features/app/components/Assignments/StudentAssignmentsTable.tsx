import React, { useRef, type RefObject } from 'react';
import { format, parseISO } from 'date-fns';
import { Badge } from '@/components/Badge/Badge';
import { useReorder } from '@/components/hooks/useReorder';
import { SortableHeader } from '@/components/Table/SortableHeader';
import { useTableSort, type SortAccessors } from '@/components/Table/useTableSort';
import './StudentAssignmentsTable.scss';

export type StudentAssignmentStatus = 'not_started' | 'submitted';

export type StudentAssignmentAction =
  | 'start'
  | 'edit_submission'
  | 'closed'
  | 'opens_later'
  | 'join_team'
  | 'students_only'
  /** Opens to read, with nothing to submit: a custom form for a TA. */
  | 'read'
  /** Opens nothing, and says nothing: a type this client does not know. */
  | 'none';

/** Discriminator for which form component to render on the detail page. */
export type AssignmentType = 'tsrs' | 'interest_form' | 'feedback' | 'custom' | 'unknown';

export interface StudentAssignment {
  id: string;
  name: string;
  /** Display string for the table, e.g. "Jan 12, 2026" */
  dueDate: string;
  /** The deadline instant, or the close date (yyyy-MM-dd) of an assignment stored without one, for sorting. */
  dueDateIso: string;
  /** The deadline instant from the backend; null for an assignment stored without one. */
  dueAt?: string | null;
  /** The open date (YYYY-MM-DD) and the late window's end, for the form's window check. */
  openDate?: string;
  acceptUntil?: string | null;
  /** End of the late window for display, while submissions are accepted past the deadline. */
  lateUntil?: string;
  projectName: string;
  /** Null for a row with nothing for its reader to submit. */
  status: StudentAssignmentStatus | null;
  action: StudentAssignmentAction;
  /** Type of assignment — determines which form component is shown. */
  type: AssignmentType;
  /** Project the student is submitting this assignment for. */
  projectId?: string;
  /** When action is opens_later, used to render "Opens MMM d" on the button. */
  openDateIso?: string;
  isSubmitted?: boolean;
}

interface StudentAssignmentsTableProps {
  assignments: StudentAssignment[];
  /** The table's body, for the arrival of its rows. */
  bodyRef?: RefObject<HTMLTableSectionElement | null>;
  onStart?: (assignment: StudentAssignment) => void;
  onEditSubmission?: (assignment: StudentAssignment) => void;
}

/** The status's Badge preset; its label is the Badge's ("Not started", "Submitted"). */
const statusBadge: Record<StudentAssignmentStatus, 'assignment.not_started' | 'assignment.submitted'> = {
  not_started: 'assignment.not_started',
  submitted: 'assignment.submitted',
};

/** Sorts by the label the Badge shows. */
const statusLabel: Record<StudentAssignmentStatus, string> = {
  not_started: 'Not started',
  submitted: 'Submitted',
};

const actionLabel: Record<StudentAssignmentAction, string> = {
  start: 'Start',
  edit_submission: 'Edit',
  closed: 'Closed',
  opens_later: 'Opens',
  join_team: 'Join a team first',
  students_only: 'Students only',
  read: 'Read',
  none: '',
};

function formatActionText(assignment: StudentAssignment): string {
  if (assignment.action === 'opens_later' && assignment.openDateIso) {
    return `Opens ${format(parseISO(assignment.openDateIso), 'MMM d')}`;
  }
  if (assignment.action === 'join_team' && assignment.type === 'custom') return 'Join a team to fill this in';
  return actionLabel[assignment.action];
}

function isActionDisabled(action: StudentAssignmentAction): boolean {
  return action !== 'start' && action !== 'edit_submission' && action !== 'read';
}

/** Open, but not for this person: the row says why, on phones too. */
function isActionBlocked(action: StudentAssignmentAction): boolean {
  return action === 'join_team' || action === 'students_only';
}

function rowClass(action: StudentAssignmentAction): string {
  if (!isActionDisabled(action)) return 'student-assignments__row student-assignments__row--opens';
  if (isActionBlocked(action)) return 'student-assignments__row student-assignments__row--blocked';
  return 'student-assignments__row';
}

type AssignmentSortKey = 'name' | 'dueDate' | 'projectName' | 'status';

const SORT_ACCESSORS: SortAccessors<StudentAssignment, AssignmentSortKey> = {
  name: (a) => a.name,
  dueDate: (a) => a.dueDateIso,
  projectName: (a) => a.projectName,
  status: (a) => (a.status ? statusLabel[a.status] : ''),
};

const StudentAssignmentsTable: React.FC<StudentAssignmentsTableProps> = ({
  assignments,
  bodyRef: givenRef,
  onStart,
  onEditSubmission,
}) => {
  const { sortedRows: sortedAssignments, sort, toggleSort } = useTableSort<StudentAssignment, AssignmentSortKey>(
    assignments,
    SORT_ACCESSORS,
    { key: 'dueDate', direction: 'asc' },
  );

  const ownRef = useRef<HTMLTableSectionElement>(null);
  const bodyRef = givenRef ?? ownRef;
  useReorder(bodyRef, { order: `${sort.key} ${sort.direction}`, sorted: true });

  const handleActionClick = (assignment: StudentAssignment) => {
    if (assignment.action === 'start' || assignment.action === 'read') {
      onStart?.(assignment);
    } else if (assignment.action === 'edit_submission') {
      onEditSubmission?.(assignment);
    }
  };

  return (
    <div className="student-assignments">
      <div className="student-assignments__header">
        <h2 className="student-assignments__title">Assignments</h2>
        <span className="student-assignments__count-badge">{assignments.length}</span>
      </div>

      <div className="student-assignments__table-card">
        <div className="student-assignments__table-wrapper">
          <table className="student-assignments__table">
            <thead>
              <tr>
                <SortableHeader label="Name" sortKey="name" currentSort={sort} onSort={toggleSort} />
                <SortableHeader label="Due Date" sortKey="dueDate" currentSort={sort} onSort={toggleSort} />
                <SortableHeader label="Project Name" sortKey="projectName" currentSort={sort} onSort={toggleSort} />
                <SortableHeader label="Status" sortKey="status" currentSort={sort} onSort={toggleSort} />
                <th>Actions</th>
              </tr>
            </thead>
            <tbody ref={bodyRef}>
              {sortedAssignments.map((assignment) => (
                // A row that opens its form carries a button in its first cell; the row itself only
                // shows hover. On phones that button stretches over the card.
                <tr
                  key={`${assignment.id}-${assignment.projectId ?? ''}`}
                  data-reorder-id={`${assignment.id}-${assignment.projectId ?? ''}`}
                  className={rowClass(assignment.action)}
                >
                  <td className="student-assignments__td-name">
                    {isActionDisabled(assignment.action) ? (
                      assignment.name
                    ) : (
                      <button
                        type="button"
                        className="student-assignments__open"
                        onClick={() => handleActionClick(assignment)}
                      >
                        {assignment.name}
                      </button>
                    )}
                  </td>
                  <td className="student-assignments__td-date">
                    {assignment.dueDate}
                    {assignment.lateUntil && (
                      <span className="student-assignments__late">
                        Late submissions until {assignment.lateUntil}
                      </span>
                    )}
                  </td>
                  <td className="student-assignments__td-project">{assignment.projectName || '—'}</td>
                  <td className="student-assignments__td-status">
                    {assignment.status ? <Badge status={statusBadge[assignment.status]} /> : '—'}
                  </td>
                  <td className="student-assignments__td-actions">
                    {assignment.action !== 'none' && (
                      <button
                        type="button"
                        className={`student-assignments__action-btn student-assignments__action-btn--${assignment.action}`}
                        onClick={() => handleActionClick(assignment)}
                        disabled={isActionDisabled(assignment.action)}
                      >
                        {formatActionText(assignment)}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default StudentAssignmentsTable;
