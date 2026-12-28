import React, { useEffect, useState } from 'react';
import { GraduationCap, UserMinus, Mail, Loader2, UserPlus, Trash2 } from 'lucide-react';
import type { UiStudent, ClassStatus, GrepthinkStatus, RosterTab } from './rosterTypes';
import { countableStudents } from './rosterTypes';
import { TableSkeleton } from '@/components/Skeleton/TableSkeleton';
import StatTooltip from '@features/app/components/Project/Assign/StatTooltip';
import { SortableHeader } from '@/components/Table/SortableHeader';
import { useTableSort, type SortAccessors } from '@/components/Table/useTableSort';
import { Pagination } from '@/components/Pagination/Pagination';
import { PAGE_SIZE_OPTIONS, usePagination } from '@/components/Pagination/usePagination';
import { Dropdown } from '@/components/Dropdown/Dropdown';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { PersonLink } from '@/components/PersonLink/PersonLink';
import { roleLine, teamLine } from '@features/people/peopleModel';
import './RosterList.scss';

interface RosterListProps {
  students: UiStudent[];
  /** What the class is called ("CSE 115A"), for the line under a name on hover. */
  classLabel: string;
  loading: boolean;
  error: string | null;
  showActions?: boolean;
  onInvite?: (student: UiStudent) => void;
  onRemove?: (student: UiStudent) => void;
  invitingEmails?: Set<string>;
  onAddStudent?: () => void;
  onDeleteManual?: (student: UiStudent) => void;
  /**
   * Which part of the roster this lists. The TA list has no heading (its tab names it), no Course
   * Status column, and counts each TA's meeting teams under Projects.
   */
  group?: RosterTab;
  /** The TA list: the class has no TAs at all, rather than none that match the search. */
  noTas?: boolean;
  /**
   * The student list pages; the TA list always shows in full. A change of this key (the search or
   * the filter) goes back to page 1, as a change of sort does.
   */
  pageResetKey?: string;
}

const PAGE_SIZE_CHOICES = PAGE_SIZE_OPTIONS.map((n) => ({ value: String(n), label: String(n) }));

/**
 * A row's name. Someone with an account in the class leads to their page, with their role and
 * first team on hover; a row from the registrar's list alone names nobody with a page.
 */
function StudentName({ student, classLabel }: { student: UiStudent; classLabel: string }) {
  if (student.grepthinkStatus !== 'registered') return <>{student.name}</>;
  return (
    <PersonLink
      person={{ id: student.id, name: student.name }}
      card={{
        roleLine: roleLine(student.isTa ? 'ta' : 'student', classLabel),
        teamLine: teamLine(student.projects[0]),
      }}
    />
  );
}

/** A TA's number of meeting teams; hovering, focusing or tapping it lists them by name. */
function TaProjects({ names }: { names: string[] }) {
  if (names.length === 0) return <span className="roster-list__no-projects">—</span>;
  return (
    <StatTooltip
      buttonLabel={`${names.length} ${names.length === 1 ? 'project' : 'projects'}`}
      label={
        <span className="roster-list__ta-projects">
          {names.map((name, i) => (
            // Two teams of a class may share a name.
            <span key={`${name}-${i}`} className="roster-list__project-tag">
              {name}
              {i < names.length - 1 && <span className="gt-visually-hidden">, </span>}
            </span>
          ))}
        </span>
      }
    >
      <span className="roster-list__project-tag roster-list__project-tag--count">{names.length}</span>
    </StatTooltip>
  );
}

/**
 * A manually added row can be deleted from the roster entirely: by its Delete button in the
 * Actions column (or on its phone card), or by right-clicking the row as a shortcut.
 */
function isManualDeletable(student: UiStudent): boolean {
  return student.classStatus === 'manual' && !!student.rosterEntryId;
}

/**
 * A manual row's Delete action: under its Invite or Remove in the table, beside it on the phone
 * card. The page confirms before it deletes.
 */
function DeleteManualButton({ student, onDelete }: { student: UiStudent; onDelete: (student: UiStudent) => void }) {
  return (
    <button
      className="roster-list__action-btn roster-list__action-btn--remove"
      onClick={() => onDelete(student)}
      type="button"
      aria-label={`Delete ${student.name} from the roster`}
    >
      <Trash2 size={13} aria-hidden="true" /> Delete
    </button>
  );
}

/** Dropped students who never registered have nothing actionable left to do. */
function hasNoActions(student: UiStudent): boolean {
  return student.classStatus === 'dropped' && student.grepthinkStatus === 'not_registered';
}

const CLASS_STATUS_LABELS: Record<ClassStatus, string> = {
  enrolled: 'Enrolled',
  waitlisted: 'Waitlisted',
  dropped: 'Dropped',
  not_on_roster: 'Not on Roster',
  manual: 'Manual',
};

const GREPTHINK_STATUS_LABELS: Record<GrepthinkStatus, string> = {
  registered: 'Registered',
  not_registered: 'Not Registered',
};

type RosterSortKey = 'name' | 'email' | 'classStatus' | 'grepthinkStatus' | 'projects';

const SORT_ACCESSORS: SortAccessors<UiStudent, RosterSortKey> = {
  name: (s) => s.name,
  email: (s) => s.email,
  classStatus: (s) => CLASS_STATUS_LABELS[s.classStatus],
  grepthinkStatus: (s) => GREPTHINK_STATUS_LABELS[s.grepthinkStatus],
  projects: (s) => s.projects.join(', '),
};

const TA_SORT_ACCESSORS: SortAccessors<UiStudent, RosterSortKey> = {
  ...SORT_ACCESSORS,
  projects: (s) => s.taProjects.length,
};

/** Shared empty default instead of a new Set on every render. */
const NO_INVITING_EMAILS = new Set<string>();

const RosterList: React.FC<RosterListProps> = ({
  students,
  classLabel,
  loading,
  error,
  showActions = false,
  onInvite,
  onRemove,
  invitingEmails = NO_INVITING_EMAILS,
  onAddStudent,
  onDeleteManual,
  group = 'students',
  noTas = false,
  pageResetKey = '',
}) => {
  const isTaList = group === 'tas';
  const { sortedRows: sortedStudents, sort, toggleSort } = useTableSort<UiStudent, RosterSortKey>(
    students,
    isTaList ? TA_SORT_ACCESSORS : SORT_ACCESSORS,
    { key: 'name', direction: 'asc' },
  );
  const paging = usePagination(sortedStudents, {
    resetKey: `${pageResetKey}|${sort.key}|${sort.direction}`,
  });
  const visibleStudents = isTaList ? sortedStudents : paging.pageRows;

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; student: UiStudent } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  const handleContextMenu = (e: React.MouseEvent, student: UiStudent) => {
    if (!onDeleteManual || !isManualDeletable(student)) return;
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, student });
  };

  const handleDeleteClick = () => {
    if (contextMenu) onDeleteManual?.(contextMenu.student);
    setContextMenu(null);
  };

  // The roster total leaves out dropped students.
  const count = countableStudents(students).filter((s) => s.classStatus !== 'dropped').length;
  const title = (
    <StatTooltip label="Counts all non-dropped students in the uploaded roster" underline>Roster Count</StatTooltip>
  );
  const nothingMatches = isTaList ? 'No TAs match the search.' : 'No students match the current filter.';

  if (loading) {
    const headers = isTaList
      ? ['Name', 'Email', 'GrepThink Status', 'Projects']
      : ['Name', 'Email', 'Course Status', 'GrepThink Status', 'Projects'];
    if (showActions) headers.push('Actions');
    return (
      <TableSkeleton
        block="roster-list"
        title={isTaList ? undefined : 'Roster Count'}
        headers={headers}
        rows={10}
        cellWidths={['70%', '85%', '90px', '90px', '50%', '70px']}
      />
    );
  }

  if (error) {
    return (
      <div className="roster-list">
        {!isTaList && (
          <div className="roster-list__header">
            <h2 className="roster-list__title">{title}</h2>
          </div>
        )}
        <div className="roster-list__table-card">
          <div className="roster-list__table-wrapper">
            <div className="roster-list__empty-state">Error: {error}</div>
          </div>
        </div>
      </div>
    );
  }

  if (isTaList && noTas) {
    return (
      <div className="roster-list">
        <EmptyState
          variant="card"
          titleAs="h2"
          className="roster-list__no-tas"
          icon={<GraduationCap size={18} aria-hidden="true" />}
          title="No TAs yet"
          description={showActions
            ? 'Promote a student in TA Management, and they show here with the projects they meet.'
            : 'When this class has TAs, they show here.'}
        />
      </div>
    );
  }

  return (
    <div className="roster-list">
      {!isTaList && (
        <div className="roster-list__header">
          <h2 className="roster-list__title">{title}</h2>
          <span className="roster-list__count-badge">{count}</span>
          {onAddStudent && (
            <button
              className="roster-list__add-student-btn"
              onClick={onAddStudent}
              type="button"
            >
              <UserPlus size={14} />
              Add Student
            </button>
          )}
        </div>
      )}

      {/* Desktop table */}
      <div className="roster-list__table-card">
        <div className="roster-list__table-wrapper">
          {students.length === 0 ? (
            <div className="roster-list__empty-state">
              {nothingMatches}
            </div>
          ) : (
            <table
              className={`roster-list__table${showActions ? '' : ' roster-list__table--no-actions'}`}
              aria-label={isTaList ? 'TAs' : 'Students'}
            >
              <thead>
                <tr>
                  <SortableHeader label="Name" sortKey="name" currentSort={sort} onSort={toggleSort} />
                  <SortableHeader label="Email" sortKey="email" currentSort={sort} onSort={toggleSort} />
                  {!isTaList && (
                    <SortableHeader label="Course Status" sortKey="classStatus" currentSort={sort} onSort={toggleSort} />
                  )}
                  <SortableHeader label="GrepThink Status" sortKey="grepthinkStatus" currentSort={sort} onSort={toggleSort} />
                  <SortableHeader label="Projects" sortKey="projects" currentSort={sort} onSort={toggleSort} />
                  {showActions && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {visibleStudents.map((student) => (
                  <tr
                    key={`${student.id}-${student.email}`}
                    onContextMenu={(e) => handleContextMenu(e, student)}
                    className={isManualDeletable(student) ? 'roster-list__tr--deletable' : undefined}
                  >
                    <td className="roster-list__td-name">
                      <StudentName student={student} classLabel={classLabel} />
                    </td>
                    <td className="roster-list__td-email">
                      <a href={`mailto:${student.email}`} className="roster-list__email-link">
                        {student.email}
                      </a>
                    </td>
                    {!isTaList && (
                      <td>
                        <span className={`roster-list__badge roster-list__badge--class-${student.classStatus}`}>
                          {CLASS_STATUS_LABELS[student.classStatus]}
                        </span>
                      </td>
                    )}
                    <td>
                      <span className={`roster-list__badge roster-list__badge--gt-${student.grepthinkStatus}`}>
                        {GREPTHINK_STATUS_LABELS[student.grepthinkStatus]}
                      </span>
                    </td>
                    <td>
                      <div className="roster-list__projects-wrap">
                        {isTaList ? (
                          <TaProjects names={student.taProjects} />
                        ) : student.projects.length === 0 ? (
                          <span className="roster-list__no-projects">—</span>
                        ) : (
                          student.projects.map((p) => (
                            <span key={p} className="roster-list__project-tag">{p}</span>
                          ))
                        )}
                      </div>
                    </td>
                    {showActions && (
                      <td className="roster-list__td-actions">
                        {hasNoActions(student) ? (
                          <span className="roster-list__no-actions">—</span>
                        ) : student.grepthinkStatus === 'registered' ? (
                          <button className="roster-list__action-btn roster-list__action-btn--remove" onClick={() => onRemove?.(student)} type="button">
                            <UserMinus size={13} /> Remove
                          </button>
                        ) : (
                          <button
                            className="roster-list__action-btn roster-list__action-btn--invite"
                            onClick={() => onInvite?.(student)}
                            type="button"
                            disabled={invitingEmails.has(student.email)}
                          >
                            {invitingEmails.has(student.email) ? (
                              <Loader2 size={13} className="roster-list__spinner" />
                            ) : (
                              <Mail size={13} />
                            )}
                            {invitingEmails.has(student.email) ? 'Sending…' : 'Invite'}
                          </button>
                        )}
                        {/* On its own line under Invite or Remove, so the Actions column keeps
                            the width of one button and the table still fits its card. */}
                        {onDeleteManual && isManualDeletable(student) && (
                          <div>
                            <DeleteManualButton student={student} onDelete={onDeleteManual} />
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Mobile cards — proper div structure avoids CSS grid/td browser quirks */}
      <div className="roster-list__mobile-cards">
        {students.length === 0 ? (
          <div className="roster-list__empty-state">{nothingMatches}</div>
        ) : (
          visibleStudents.map((student) => (
            <div
              key={`mobile-${student.id}-${student.email}`}
              className="roster-list__mobile-card"
              onContextMenu={(e) => handleContextMenu(e, student)}
            >
              <div className="roster-list__mobile-card-top">
                <div className="roster-list__mobile-card-info">
                  <span className="roster-list__td-name">
                    <StudentName student={student} classLabel={classLabel} />
                  </span>
                  <a href={`mailto:${student.email}`} className="roster-list__email-link">
                    {student.email}
                  </a>
                </div>
                <div className="roster-list__mobile-card-badges">
                  {!isTaList && (
                    <span className={`roster-list__badge roster-list__badge--class-${student.classStatus}`}>
                      {CLASS_STATUS_LABELS[student.classStatus]}
                    </span>
                  )}
                  <span className={`roster-list__badge roster-list__badge--gt-${student.grepthinkStatus}`}>
                    {GREPTHINK_STATUS_LABELS[student.grepthinkStatus]}
                  </span>
                </div>
              </div>
              {isTaList && (
                <div className="roster-list__mobile-card-projects">
                  Projects <TaProjects names={student.taProjects} />
                </div>
              )}
              {!isTaList && student.projects.length > 0 && (
                <div className="roster-list__projects-wrap roster-list__projects-wrap--mobile">
                  {student.projects.map((p) => (
                    <span key={p} className="roster-list__project-tag">{p}</span>
                  ))}
                </div>
              )}
              {showActions && !hasNoActions(student) && (
                <div className="roster-list__mobile-card-actions">
                  {student.grepthinkStatus === 'registered' ? (
                    <button className="roster-list__action-btn roster-list__action-btn--remove" onClick={() => onRemove?.(student)} type="button">
                      <UserMinus size={13} /> Remove
                    </button>
                  ) : (
                    <button
                      className="roster-list__action-btn roster-list__action-btn--invite"
                      onClick={() => onInvite?.(student)}
                      type="button"
                      disabled={invitingEmails.has(student.email)}
                    >
                      {invitingEmails.has(student.email) ? (
                        <Loader2 size={13} className="roster-list__spinner" />
                      ) : (
                        <Mail size={13} />
                      )}
                      {invitingEmails.has(student.email) ? 'Sending…' : 'Invite'}
                    </button>
                  )}
                  {onDeleteManual && isManualDeletable(student) && (
                    <>
                      {' '}
                      <DeleteManualButton student={student} onDelete={onDeleteManual} />
                    </>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {!isTaList && paging.total > 0 && (
        <div className="roster-list__pager">
          <p className="roster-list__pager-range" aria-live="polite">
            Showing {paging.from}–{paging.to} of {paging.total}
          </p>
          <div className="roster-list__pager-size">
            <span className="roster-list__pager-size-label" aria-hidden="true">Rows per page</span>
            <Dropdown
              label="Rows per page"
              compact
              value={String(paging.pageSize)}
              options={PAGE_SIZE_CHOICES}
              onChange={(size) => paging.setPageSize(Number(size))}
            />
          </div>
          <Pagination
            className="roster-list__pager-pages"
            ariaLabel="Student pages"
            page={paging.page}
            pageCount={paging.pageCount}
            onChange={paging.setPage}
          />
        </div>
      )}

      {contextMenu && (
        <div
          className="roster-list__context-menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className="roster-list__context-menu-item roster-list__context-menu-item--danger"
            onClick={handleDeleteClick}
          >
            <Trash2 size={13} />
            Delete
          </button>
        </div>
      )}
    </div>
  );
};

export default RosterList;
