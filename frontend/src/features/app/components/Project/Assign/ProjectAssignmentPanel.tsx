import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FoldList } from '@/components/Fold/Fold';
import type { AssignProject, Student } from './assignTypes';
import type { Seat } from './seats';
import ProjectSearchBar from './ProjectSearchBar';
import FocusedProjectCard from './FocusedProjectCard';
import StudentDropSlot from './StudentDropSlot';
import { useGlobalDragEnd } from './useGlobalDragEnd';
import './ProjectAssignmentPanel.scss';

interface ProjectAssignmentPanelProps {
  projects: AssignProject[];
  students: Student[];
  /** Maps a student id to all members of their group (including themselves). */
  groupByStudentId: Map<string, Student[]>;
  focusedProject: AssignProject | null;
  /** The focused project's seats, in order. */
  seats: Seat[];
  onSelectProject: (project: AssignProject) => void;
  onAddSeat: () => void;
  onRemoveSeat: () => void;
  /** A student was dropped on an empty seat, or beside the seats (no `seatId`). */
  onDropStudent: (studentId: string, seatId?: string) => void;
  onUnassignStudent: (studentId: string) => void;
}

const ProjectAssignmentPanel: React.FC<ProjectAssignmentPanelProps> = ({
  projects,
  students,
  groupByStudentId,
  focusedProject,
  seats,
  onSelectProject,
  onAddSeat,
  onRemoveSeat,
  onDropStudent,
  onUnassignStudent,
}) => {
  const [sectionDragOver, setSectionDragOver] = useState(false);
  useGlobalDragEnd(useCallback(() => setSectionDragOver(false), []));

  // A removed student takes the focused button with them: focus goes to the one that moves up into its place,
  // else to the last one, else to Add Seat. Holds the button's place in the list until then.
  const panelRef = useRef<HTMLElement>(null);
  const focusAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = focusAt.current;
    focusAt.current = null;
    if (at === null || !panelRef.current) return;
    const buttons = panelRef.current.querySelectorAll<HTMLElement>('.drop-slot__remove');
    const next = buttons[Math.min(at, buttons.length - 1)] ?? panelRef.current.querySelector('[aria-label="Add a seat"]');
    next?.focus({ preventScroll: true });
  }, [seats]);
  const handleRemove = (studentId: string) => {
    const buttons = Array.from(panelRef.current?.querySelectorAll('.drop-slot__remove') ?? []);
    const at = buttons.findIndex((button) => button === document.activeElement);
    focusAt.current = at === -1 ? null : at;
    onUnassignStudent(studentId);
  };

  const studentsById = useMemo(() => {
    const map = new Map<string, Student>();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const openSeatCount = focusedProject
    ? Math.max(focusedProject.totalSeats - focusedProject.seatsTaken, 0)
    : 0;

  const handleSectionDragOver = (e: React.DragEvent) => {
    if (openSeatCount === 0) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setSectionDragOver(true);
  };

  const handleSectionDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setSectionDragOver(false);
  };

  const handleSectionDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setSectionDragOver(false);
    if (openSeatCount === 0) return;
    const studentId = e.dataTransfer.getData('text/plain');
    if (studentId) onDropStudent(studentId);
  };

  return (
    <section ref={panelRef} className="assignment-panel">
      <div className="assignment-panel__header">
        <h2 className="assignment-panel__title">Project Assignment</h2>
      </div>

      <ProjectSearchBar
        projects={projects}
        focusedProjectId={focusedProject?.id ?? null}
        onSelect={onSelectProject}
      />

      {focusedProject ? (
        <>
          <FocusedProjectCard
            project={focusedProject}
            onAddSeat={onAddSeat}
            onRemoveSeat={onRemoveSeat}
          />

          <div
            className={`assignment-panel__slots${
              sectionDragOver ? ' assignment-panel__slots--drag-over' : ''
            }`}
            onDragOver={handleSectionDragOver}
            onDragLeave={handleSectionDragLeave}
            onDrop={handleSectionDrop}
          >
            <FoldList
              as="div"
              className="assignment-panel__seats"
              items={seats.map((seat, i) => ({ ...seat, number: i + 1 }))}
              itemKey={(seat) => seat.id}
              resetKey={focusedProject.id}
              renderItem={(seat) => {
                const student = seat.studentId ? studentsById.get(seat.studentId) ?? null : null;
                return (
                  <div className="assignment-panel__seat">
                    <StudentDropSlot
                      key={seat.studentId ?? 'empty'}
                      index={seat.number}
                      assignedStudent={student}
                      groupMembers={student ? groupByStudentId.get(student.id) ?? [] : []}
                      onDrop={(droppedId) => {
                        // Clear the section highlight even though the child
                        // slot's drop event stops propagation.
                        setSectionDragOver(false);
                        onDropStudent(droppedId, seat.id);
                      }}
                      onRemove={() => student && handleRemove(student.id)}
                    />
                  </div>
                );
              }}
            />
          </div>

          <div className="assignment-panel__footer">
            {openSeatCount} open {openSeatCount === 1 ? 'seat' : 'seats'}
          </div>
        </>
      ) : (
        <div className="assignment-panel__empty">
          Select a project above to start assigning students.
        </div>
      )}
    </section>
  );
};

export default ProjectAssignmentPanel;
