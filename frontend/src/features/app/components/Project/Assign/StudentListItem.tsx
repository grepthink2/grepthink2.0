import React, { useRef, useState } from 'react';
import {
  ChevronRight,
  Heart,
  CheckCircle,
  Users,
  UserPlus,
  FolderOpen,
  GraduationCap,
} from 'lucide-react';
import type { AssignProject, Student } from './assignTypes';
import { Fold } from '@/components/Fold/Fold';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { usePresence } from '@/components/hooks/usePresence';
import StudentDetails from './StudentDetails';
import GroupTooltip from './GroupTooltip';
import StatTooltip from './StatTooltip';
import './StudentListItem.scss';

function ordinalSuffix(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

/** Converts a 1–5 interest score to a preference label (5 = 1st preference). */
function interestToPreference(score: number): string {
  const rank = 6 - Math.min(5, Math.max(1, score));
  return `${ordinalSuffix(rank)} Preference`;
}

/** Fades as seats open and fill up. Its place in the row is kept, so the figures beside it stay where they are. */
function QuickAddButton({ open, name, onAdd }: { open: boolean; name: string; onAdd: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const { mounted, leaving, opened } = usePresence(open, ref);
  const motion = leaving ? ' student-item__quick-add--leaving' : opened ? ' student-item__quick-add--arriving' : '';
  return (
    <span className="student-item__quick-add-place">
      {mounted && (
        <button
          ref={ref}
          type="button"
          className={`student-item__quick-add${motion}`}
          onClick={(e) => {
            e.stopPropagation();
            onAdd();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          draggable={false}
          title="Add to focused project"
          aria-label={`Add ${name} to focused project`}
        >
          <UserPlus size={14} />
        </button>
      )}
    </span>
  );
}

interface StudentListItemProps {
  student: Student;
  /**
   * The rest of this student's work-with cluster, nested under it when this
   * student leads the cluster (buildWorkWithGroups joins the students' picks
   * into undirected clusters led by the alphabetically first member).
   */
  teammates?: Student[];
  /** All members of this student's group (including themselves). Controls the group badge. */
  groupMembers?: Student[];
  /** Handler invoked when a drag starts on this student (or a nested teammate). */
  onDragStart?: (e: React.DragEvent, studentId: string) => void;
  /** If set, the student is currently assigned to this project. */
  assignedProject?: AssignProject | null;
  /** Whether the quick-add button should render for this student. */
  canQuickAdd?: boolean;
  /** Adds the student to the currently focused project's first open seat. */
  onQuickAdd?: (studentId: string) => void;
  /** Maps student id → currently assigned project. Used to render nested teammates as ghosts. */
  studentProjectMap?: Map<string, AssignProject>;
  /** Whether the focused project has a free seat. Threaded through to nested teammates. */
  focusedProjectHasOpenSeat?: boolean;
  /** Set of all assigned student ids. Threaded through to nested teammates. */
  assignedStudentIds?: Set<string>;
  /** Students on their way back from a seat: until they are here, their card has their place, not the row. */
  returningIds?: Set<string>;
}

const StudentListItem: React.FC<StudentListItemProps> = ({
  student,
  teammates,
  groupMembers = [],
  onDragStart,
  assignedProject,
  canQuickAdd = false,
  onQuickAdd,
  studentProjectMap,
  focusedProjectHasOpenSeat,
  assignedStudentIds,
  returningIds,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const hasTeammates = (teammates?.length ?? 0) > 0;
  const isAssigned = Boolean(assignedProject);
  const draggable = Boolean(onDragStart) && !isAssigned;
  // Group = every member except this student.
  const groupOthers = groupMembers.filter((m) => m.id !== student.id);

  const handleDragStart = (e: React.DragEvent) => {
    if (!onDragStart) return;
    onDragStart(e, student.id);
    setDragging(true);
  };

  return (
    <div className="student-item-wrapper">
      <div
        className={`student-item${expanded ? ' student-item--open' : ''}${
          dragging ? ' student-item--dragging' : ''
        }${isAssigned ? ' student-item--assigned' : ''}`}
        data-reorder-id={isAssigned || returningIds?.has(student.id) ? undefined : student.id}
        draggable={draggable}
        onDragStart={handleDragStart}
        onDragEnd={() => setDragging(false)}
      >
        <div className="student-item__head" data-student-row={student.id}>
          <button
            type="button"
            className="student-item__row"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
          >
            <ChevronRight
              size={16}
              className={`student-item__chevron${
                expanded ? ' student-item__chevron--open' : ''
              }`}
            />

            <div className="student-item__identity">
              <div className="student-item__name">{student.name}</div>
              <div className="student-item__email">{student.email}</div>
            </div>

            <div className="student-item__stats">
              <SwapLabel name={assignedProject?.id ?? 'figures'}>
                {assignedProject ? (
                  <span
                    className="student-item__stat student-item__stat--assigned"
                    title={`Currently on ${assignedProject.name}`}
                  >
                    <FolderOpen size={14} className="student-item__stat-icon" />
                    {assignedProject.name}
                  </span>
                ) : (
                  <span className="student-item__figures">
                    <StatTooltip
                      focusable={false}
                      label={interestToPreference(student.interest.forFocusedProject)}
                    >
                      <span className="student-item__stat student-item__stat--interest">
                        <Heart size={14} className="student-item__stat-icon" />
                        {student.interest.forFocusedProject}/5
                      </span>
                    </StatTooltip>
                    <StatTooltip
                      focusable={false}
                      label={`${student.interest.availableMatches} project${student.interest.availableMatches === 1 ? '' : 's'} left student is interested in`}
                    >
                      <span className="student-item__stat student-item__stat--matches">
                        <CheckCircle size={14} className="student-item__stat-icon" />
                        {student.interest.availableMatches}
                      </span>
                    </StatTooltip>
                    <StatTooltip
                      focusable={false}
                      label={student.takingCS115C ? 'Taking CSE 115C' : 'Not taking CSE 115C'}
                    >
                      <span
                        className={`student-item__stat student-item__stat--cs115c student-item__stat--cs115c-${student.takingCS115C ? 'yes' : 'no'}`}
                      >
                        <GraduationCap size={14} className="student-item__stat-icon" />
                        {student.takingCS115C ? 'Yes' : 'No'}
                      </span>
                    </StatTooltip>
                  </span>
                )}
              </SwapLabel>
              {groupOthers.length > 0 && (
                <GroupTooltip members={groupMembers} selfId={student.id}>
                  <span className="student-item__stat student-item__stat--team">
                    <Users size={14} className="student-item__stat-icon" />
                    {groupOthers.length}
                  </span>
                </GroupTooltip>
              )}
            </div>
          </button>

          <QuickAddButton
            open={canQuickAdd && !isAssigned}
            name={student.name}
            onAdd={() => onQuickAdd?.(student.id)}
          />
        </div>

        <Fold open={expanded}><StudentDetails student={student} /></Fold>
      </div>

      {hasTeammates && (
        <div className="student-item__teammates">
          {teammates!.map((teammate) => {
            const teammateAssigned =
              assignedStudentIds?.has(teammate.id) ?? false;
            const teammateProject =
              studentProjectMap?.get(teammate.id) ?? null;
            return (
              <div
                key={teammate.id}
                className="student-item__teammate-connector"
              >
                <StudentListItem
                  student={teammate}
                  groupMembers={groupMembers}
                  onDragStart={onDragStart}
                  assignedProject={teammateProject}
                  canQuickAdd={
                    !teammateAssigned && (focusedProjectHasOpenSeat ?? false)
                  }
                  onQuickAdd={onQuickAdd}
                  studentProjectMap={studentProjectMap}
                  focusedProjectHasOpenSeat={focusedProjectHasOpenSeat}
                  assignedStudentIds={assignedStudentIds}
                  returningIds={returningIds}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentListItem;
