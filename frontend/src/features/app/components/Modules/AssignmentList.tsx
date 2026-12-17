import React from 'react';
import { SquarePen } from 'lucide-react';
import { InfoPopover } from '@components/InfoPopover/InfoPopover';
import TsrSubmissions from './TsrSubmissions';
import { countOf, headerTotals, type TsrStats } from './submissionStats';
import './AssignmentList.scss';

export type AssignmentStatus = 'active' | 'draft' | 'closed';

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
  /** A TSR's counts (instructor Modules list; missing for a TA or an older backend). */
  tsrStats?: TsrStats;
  /** ISO instants from the backend (missing on older backends). */
  dueAt?: string | null;
  acceptUntil?: string | null;
}

interface AssignmentListProps {
  assignments: Assignment[];
  onEdit?: (assignment: Assignment) => void;
  onViewTsr?: (assignment: Assignment) => void;
  onViewFeedback?: (assignment: Assignment) => void;
}

const statusLabel: Record<AssignmentStatus, string> = {
  active: 'Active',
  draft: 'Draft',
  closed: 'Closed',
};

const AssignmentList: React.FC<AssignmentListProps> = ({ assignments, onEdit, onViewTsr, onViewFeedback }) => {
  const handleEdit = (assignment: Assignment) => {
    onEdit?.(assignment);
  };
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
            <tbody>
              {assignments.map((assignment) => {
                const pct = assignment.total > 0
                  ? Math.round((assignment.submitted / assignment.total) * 100)
                  : 0;
                const isTsr = assignment.assignmentType !== 'interest_form' && assignment.assignmentType !== 'feedback';
                const canViewTsr =
                  isTsr && onViewTsr && Boolean(assignment.hasTsrResponses);
                const isFeedback = assignment.assignmentType === 'feedback';
                const canViewFeedback =
                  isFeedback && onViewFeedback && Boolean(assignment.hasFeedbackResponses);
                const handleTitleClick = () => {
                  if (canViewTsr) onViewTsr?.(assignment);
                  else if (canViewFeedback) onViewFeedback?.(assignment);
                };
                return (
                  <tr
                    key={assignment.id}
                    className={
                      canViewTsr || canViewFeedback ? 'assignment-list__row--clickable' : ''
                    }
                    onClick={canViewTsr || canViewFeedback ? handleTitleClick : undefined}
                  >
                    <td className="assignment-list__td-title">
                      {canViewTsr ? (
                        <button
                          type="button"
                          className="assignment-list__title-link"
                          onClick={(e) => { e.stopPropagation(); onViewTsr?.(assignment); }}
                        >
                          {assignment.title}
                        </button>
                      ) : canViewFeedback ? (
                        <button
                          type="button"
                          className="assignment-list__title-link"
                          onClick={(e) => { e.stopPropagation(); onViewFeedback?.(assignment); }}
                        >
                          {assignment.title}
                        </button>
                      ) : (
                        assignment.title
                      )}
                    </td>
                    <td className="assignment-list__td-date">{assignment.dueDate}</td>
                    <td className="assignment-list__td-submissions">
                      {isTsr ? (
                        assignment.tsrStats && assignment.tsrStats.teamsTotal > 0 ? (
                          <TsrSubmissions stats={assignment.tsrStats} totals={totals} />
                        ) : (
                          <span className="submissions__label">—</span>
                        )
                      ) : assignment.total > 0 ? (
                        <>
                          <span className="submissions__label">
                            {assignment.submitted}/{assignment.total}{' '}
                            <span className="submissions__pct">({pct}%)</span>
                          </span>
                          <div className="submissions__bar">
                            <div
                              className="submissions__bar-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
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
                      <button
                        className="edit-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEdit(assignment);
                        }}
                      >
                        <SquarePen size={13} />
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AssignmentList;
