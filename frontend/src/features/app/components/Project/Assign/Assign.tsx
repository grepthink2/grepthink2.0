import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { ArrowLeft, Monitor, Save } from 'lucide-react';
import { useClass } from '@/lib/classContext';
import { api } from '@/lib/api';
import { useMediaQuery } from '@/lib/useMediaQuery';
import type {
  ApiStaffingAssignmentRow,
  ApiStaffingProjectRank,
  ApiStaffingStudent,
} from '@/lib/api';
import AssignSummaryBar from './AssignSummaryBar';
import StudentsPanel from './StudentsPanel';
import ProjectAssignmentPanel from './ProjectAssignmentPanel';
import { summarizeSeats, type AssignProject, type ProjectPreference, type Student } from './assignTypes';
import { resizeSeats, seatsFrom, seatStudent, type Seats } from './seats';
import { useReturningStudents } from './useReturningStudents';
import ReturningStudent from './ReturningStudent';
import { buildWorkWithGroups, compareStudentDisplayName } from './workWithGroups';
import { useReorder } from '@/components/hooks/useReorder';
import { useStagger } from '@/components/hooks/useStagger';
import { Alert } from '@/components/Alert/Alert';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import './Assign.scss';

/** Too narrow for the students and the seats side by side: the page says so in their place. */
const TOO_NARROW = '(max-width: 767px)';

function cloneAssignmentRows(
  rows: ApiStaffingAssignmentRow[],
): ApiStaffingAssignmentRow[] {
  return rows.map((r) => ({ ...r }));
}

function assignmentMap(
  rows: ApiStaffingAssignmentRow[],
): Map<string, string | null> {
  return new Map(
    rows.map((r) => [r.user_id, r.assigned_project_id ?? null]),
  );
}

function assignmentMapsEqual(
  a: Map<string, string | null>,
  b: Map<string, string | null>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [userId, projectId] of a) {
    if (b.get(userId) !== projectId) return false;
  }
  return true;
}

/** Convert the backend's project-rank rows into the AssignProject shape. */
function toAssignProject(row: ApiStaffingProjectRank): AssignProject {
  return {
    id:         row.project_id,
    name:       row.project_name ?? 'Untitled project',
    sponsor:    '',
    popularity: row.strength,
    seatsTaken: row.num_staff,
    totalSeats: row.team_size,
  };
}

/**
 * Map the staffing/students payload (which already carries preferences,
 * peer lists, and the assigned-project) to the local Student shape used
 * by the assignment panel. ``focusedProjectId`` lets us populate the
 * heart / matches counters that sit next to each student.
 */
function toStudent(
  row: ApiStaffingStudent,
  focusedProjectId: string | null,
  projectsById: Map<string, AssignProject>,
): Student {
  const preferences: ProjectPreference[] = row.preferences.map((p) => ({
    projectId:   p.project_id,
    projectName: p.project_name ?? 'Project',
    rating:      p.interest_value,
    reason:      p.interest_reason ?? '',
  }));

  const focusedRating = focusedProjectId
    ? preferences.find((p) => p.projectId === focusedProjectId)?.rating ?? 0
    : 0;

  // "available matches" mirrors the spreadsheet semantics: the number of
  // ranked projects (other than this student's current assignment) that
  // still have an open seat.
  const currentAssignmentId = row.assigned_project ? row.assigned_project.project_id : null;
  const availableMatches = preferences.reduce((acc, pref) => {
    if (pref.projectId === currentAssignmentId) return acc;
    const project = projectsById.get(pref.projectId);
    if (!project) return acc;
    return project.seatsTaken < project.totalSeats ? acc + 1 : acc;
  }, 0);

  return {
    id:                  row.user_id,
    name:                row.user_name ?? row.user_email ?? 'Student',
    email:               row.user_email ?? '',
    interest:            { forFocusedProject: focusedRating, availableMatches },
    notes:               row.notes ?? undefined,
    previousProjectName: row.previous_project_name ?? undefined,
    takingCS115C:        Boolean(row.taking_115c),
    preferences,
    // The students this student asked to work with. buildWorkWithGroups joins
    // these into undirected clusters led by the alphabetically first member,
    // which drive the nested layout in StudentsPanel.
    teammateIds: row.work_with.map((p) => p.user_id),
  };
}

/** Everything the page is built from, read from the server for one class. */
async function fetchStaffingData(classId: string) {
  const [rankRes, studentRes, assignRes] = await Promise.all([
    api.getStaffingProjectRank(classId),
    api.getStaffingStudents(classId),
    api.getStaffingAssignments(classId),
  ]);
  return {
    projects: rankRes.projects.map(toAssignProject),
    students: studentRes.students,
    assignments: assignRes.assignments,
  };
}

type StaffingData = Awaited<ReturnType<typeof fetchStaffingData>>;

/** Where a dragged card was let go. */
interface DropPoint {
  studentId: string;
  left: number;
  top: number;
}

const Assign: React.FC = () => {
  const navigate = useNavigate();
  const { selectedClass } = useClass();
  const classId = selectedClass?.id ?? null;
  const tooNarrow = useMediaQuery(TOO_NARROW);

  const [projects, setProjects] = useState<AssignProject[]>([]);
  const [studentRows, setStudentRows] = useState<ApiStaffingStudent[]>([]);
  const [assignmentRows, setAssignmentRows] = useState<ApiStaffingAssignmentRow[]>([]);
  // Who sits where. A student keeps the seat they were given until the class is read again.
  const [seats, setSeats] = useState<Seats>({});
  // The class of the rows on show, which is not yet the selected one while that loads.
  const [shownClassId, setShownClassId] = useState<string | null>(null);
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(null);
  const [loading, setLoading] = useState(classId !== null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The last seat change or save that failed. It is kept apart from `error`,
  // which `refresh` resets, so it survives the reload after the failure.
  const [actionError, setActionError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [savedAssignmentRows, setSavedAssignmentRows] = useState<
    ApiStaffingAssignmentRow[]
  >([]);

  const columnsRef = useRef<HTMLDivElement>(null);
  const { returning, send, drop, clear } = useReturningStudents(columnsRef);

  // A different class loads from scratch: skeleton on, old errors cleared. With
  // no class there is nothing to load, so drop the previous class's rows.
  const [prevClassId, setPrevClassId] = useState(classId);
  if (prevClassId !== classId) {
    setPrevClassId(classId);
    setActionError(null);
    setSaveMessage(null);
    clear();
    if (classId) {
      setError(null);
      setLoading(true);
    } else {
      setProjects([]);
      setStudentRows([]);
      setAssignmentRows([]);
      setSeats({});
      setLoading(false);
    }
  }

  // What a request that has been away compares itself with: its answer is not for another class.
  const currentClassId = useRef(classId);
  useLayoutEffect(() => {
    currentClassId.current = classId;
  }, [classId]);

  // ── Motion ─────────────────────────────────────────────────────
  // A seated student carries their id in their seat, and one with no seat in their row: a place in
  // either column, so that a move between them glides.
  const studentListRef = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [dropPoint, setDropPoint] = useState<DropPoint | null>(null);
  const order = (seats[focusedProjectId ?? ''] ?? []).map((seat) => seat.studentId ?? '-').join('|');
  useReorder(columnsRef, { order, moved, resetKey: `${shownClassId}:${focusedProjectId}` });
  useStagger(studentListRef, !loading, { items: '.student-item', arrivalKey: shownClassId ?? undefined });

  // The browser draws the dragged card under the pointer, held where it was grabbed. The last place it
  // was drawn is where the card's own move begins.
  const grab = useRef({ x: 0, y: 0 });
  const pointer = useRef({ x: 0, y: 0 });
  const handleDragStart = (e: React.DragEvent) => {
    const card = (e.target as HTMLElement).getBoundingClientRect();
    grab.current = { x: e.clientX - card.left, y: e.clientY - card.top };
  };
  const handleDropCapture = (e: React.DragEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY };
  };

  const applyStaffingData = useCallback((data: StaffingData, forClassId: string) => {
    const nextSeats = seatsFrom(data.projects, data.assignments);
    // Whoever the server has in no seat of the team on show goes back to their row.
    const seated = new Set(data.assignments.filter((row) => row.assigned_project_id).map((row) => row.user_id));
    const onShow = columnsRef.current?.querySelectorAll<HTMLElement>('.assignment-panel__seat [data-reorder-id]') ?? [];
    send(Array.from(onShow, (seat) => seat.dataset.reorderId ?? '').filter((id) => !seated.has(id)));
    seated.forEach(drop);
    setMoved(null);
    setSeats(nextSeats);
    setShownClassId(forClassId);
    setProjects(data.projects);
    setStudentRows(data.students);
    setAssignmentRows(data.assignments);
    setSavedAssignmentRows(cloneAssignmentRows(data.assignments));
    setSaveMessage(null);
    // Preserve the focused project across refreshes when possible.
    setFocusedProjectId((curr) => {
      if (curr && data.projects.some((p) => p.id === curr)) return curr;
      return data.projects[0]?.id ?? null;
    });
  }, [send, drop]);

  useEffect(() => {
    if (!classId) return;
    let ignore = false;
    fetchStaffingData(classId)
      .then((data) => {
        if (!ignore) applyStaffingData(data, classId);
      })
      .catch((err: unknown) => {
        if (!ignore) setError(err instanceof Error ? err.message : 'Failed to load assignments');
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [classId, applyStaffingData]);

  // Re-read the class in place after an edit, without the loading skeleton. Answers whether it was read.
  const refresh = async (): Promise<boolean> => {
    if (!classId) return false;
    setError(null);
    try {
      const data = await fetchStaffingData(classId);
      if (currentClassId.current !== classId) return false;
      applyStaffingData(data, classId);
      return true;
    } catch (err) {
      if (currentClassId.current !== classId) return false;
      setError(err instanceof Error ? err.message : 'Failed to load assignments');
      return false;
    }
  };

  const hasUnsavedAssignments = useMemo(
    () =>
      !assignmentMapsEqual(
        assignmentMap(assignmentRows),
        assignmentMap(savedAssignmentRows),
      ),
    [assignmentRows, savedAssignmentRows],
  );

  const projectsById = useMemo(() => {
    const map = new Map<string, AssignProject>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const students = useMemo(
    () =>
      studentRows.map((row) => toStudent(row, focusedProjectId, projectsById)),
    [studentRows, focusedProjectId, projectsById],
  );

  const focusedProject = focusedProjectId
    ? projectsById.get(focusedProjectId) ?? null
    : null;

  const assignedStudentIds = useMemo(() => {
    const set = new Set<string>();
    assignmentRows.forEach((row) => {
      if (row.assigned_project_id) set.add(row.user_id);
    });
    return set;
  }, [assignmentRows]);

  // student id → full work-with cluster (alphabetically first member is leader).
  const groupByStudentId = useMemo(() => {
    const { leaderIds, nestedByLeaderId } = buildWorkWithGroups(students);
    const map = new Map<string, Student[]>();
    for (const leaderId of leaderIds) {
      const nestedIds = nestedByLeaderId.get(leaderId) ?? [];
      const group = [leaderId, ...nestedIds]
        .map((id) => students.find((s) => s.id === id))
        .filter((s): s is Student => Boolean(s))
        .sort(compareStudentDisplayName);
      if (group.length < 2) continue;
      group.forEach((member) => map.set(member.id, group));
    }
    return map;
  }, [students]);

  const studentProjectMap = useMemo(() => {
    const map = new Map<string, AssignProject>();
    assignmentRows.forEach((row) => {
      if (!row.assigned_project_id) return;
      const project = projectsById.get(row.assigned_project_id);
      if (project) map.set(row.user_id, project);
    });
    return map;
  }, [assignmentRows, projectsById]);

  const seatSummary = useMemo(() => summarizeSeats(projects), [projects]);

  const studentsUnassigned = students.length - assignedStudentIds.size;

  // ── Seat controls (optimistic) ─────────────────────────────────
  const changeSeatCount = async (change: 1 | -1, failure: string) => {
    if (!focusedProject) return;
    const projectId = focusedProject.id;
    const newTotal = focusedProject.totalSeats + change;
    if (newTotal < 0 || (change < 0 && newTotal < focusedProject.seatsTaken)) return;
    setActionError(null);
    setMoved(null);
    const resize = (total: number) => {
      setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, totalSeats: total } : p)));
      setSeats((prev) => ({ ...prev, [projectId]: resizeSeats(prev[projectId] ?? [], total) }));
    };
    resize(newTotal);
    try {
      await api.updateProject(projectId, { team_size: newTotal });
    } catch (err) {
      if (currentClassId.current !== classId) return;
      resize(newTotal - change);
      setActionError(err instanceof Error ? err.message : failure);
      void refresh();
    }
  };

  // ── Drag & drop / quick-add (local draft until Save) ───────────
  /** Puts a student in a seat, or in none. `dropped`: a drag ended here, so the move begins at the pointer. */
  const moveStudent = (
    studentId: string,
    to: { projectId: string; seatId?: string } | null,
    dropped: boolean,
  ) => {
    const at = dropped
      ? { left: pointer.current.x - grab.current.x, top: pointer.current.y - grab.current.y }
      : undefined;
    // Drawn before the change that measures it.
    if (at) flushSync(() => setDropPoint({ studentId, ...at }));
    setDropPoint(null);
    if (to) {
      drop(studentId);
      setMoved(studentId);
    } else {
      setMoved(send([studentId], at)[0] ?? null);
    }
    setSaveMessage(null);
    setSeats((prev) => seatStudent(prev, projects, studentId, to));
    const fromId = assignmentRows.find((row) => row.user_id === studentId)?.assigned_project_id ?? null;
    const toId = to?.projectId ?? null;
    if (fromId !== toId) {
      setProjects((prev) => prev.map((p) => {
        if (p.id === fromId) return { ...p, seatsTaken: Math.max(p.seatsTaken - 1, 0) };
        if (p.id === toId) return { ...p, seatsTaken: p.seatsTaken + 1 };
        return p;
      }));
    }
    setAssignmentRows((prev) => prev.map((row) => (row.user_id === studentId
      ? {
        ...row,
        assigned_project_id: toId,
        assigned_project_name: toId ? projectsById.get(toId)?.name ?? null : null,
        role: toId ? row.role ?? 'member' : null,
      }
      : row)));
  };

  /** Seats a student in the focused project: in the seat they were dropped on, or the first empty one. */
  const handleSeat = (studentId: string, { seatId, dropped = false }: { seatId?: string; dropped?: boolean } = {}) => {
    if (!focusedProject || !students.some((s) => s.id === studentId)) return;
    const team = seats[focusedProject.id] ?? [];
    if (team.some((seat) => seat.studentId === studentId)) return;
    if (!team.some((seat) => seat.studentId === null)) return;
    moveStudent(studentId, { projectId: focusedProject.id, seatId }, dropped);
  };

  const handleReturnStudent = (studentId: string, dropped: boolean) => {
    if (!assignedStudentIds.has(studentId)) return;
    moveStudent(studentId, null, dropped);
  };

  const handleSaveAssignments = async () => {
    if (!classId) return;
    setSaving(true);
    setError(null);
    setActionError(null);
    setSaveMessage(null);
    const current = assignmentMap(assignmentRows);
    const saved = assignmentMap(savedAssignmentRows);
    const dirty = !assignmentMapsEqual(current, saved);
    try {
      for (const [userId, projectId] of current) {
        const previous = saved.get(userId) ?? null;
        if (projectId === previous) continue;
        if (projectId) {
          await api.staffingAssign(classId, userId, projectId);
        } else if (previous) {
          await api.staffingUnassign(classId, userId);
        }
      }
      // With the reload, or without it when it failed: the message about the draft stays until this one takes
      // its place. Set after the reload, which clears the message when it applies the new data.
      if (currentClassId.current !== classId) return;
      const read = await refresh();
      if (currentClassId.current !== classId) return;
      if (!read) setSavedAssignmentRows(cloneAssignmentRows(assignmentRows));
      setSaveMessage(
        dirty
          ? 'Assignments saved and applied.'
          : 'Assignments are already up to date with the server.',
      );
    } catch (err) {
      if (currentClassId.current !== classId) return;
      setActionError(
        err instanceof Error ? err.message : 'Failed to save assignments',
      );
      await refresh();
    } finally {
      setSaving(false);
    }
  };

  if (!selectedClass) {
    return (
      <div className="assign-page">
        <p>Select a class from the sidebar to assign projects.</p>
      </div>
    );
  }

  const studentById = (id: string) => students.find((s) => s.id === id);
  const returningIds = new Set(returning.map((one) => one.studentId));
  const draftHint = hasUnsavedAssignments
    ? 'You have unsaved placements. Click Save assignments to apply them.'
    : null;
  const isShown = shownClassId === classId;
  const note = error || !isShown ? null : saveMessage ?? draftHint;

  return (
    <div className="assign-page">
      {/* The messages fold open under the row, each with its own gap, so none is left behind. */}
      <div>
        <div className="assign-page__header">
          <button
            type="button"
            className="assign-page__back-btn"
            onClick={() => navigate('/app/staff-projects')}
          >
            <ArrowLeft size={15} />
            Back to Staffing
          </button>
          {/* A window made narrow with placements still to save can save them. */}
          {(!tooNarrow || hasUnsavedAssignments || saving) && (
            <button
              type="button"
              className="assign-page__save-btn"
              onClick={() => void handleSaveAssignments()}
              disabled={saving || loading || !isShown}
              title="Apply all project placements to the class"
            >
              <Save size={16} />
              {saving ? 'Saving…' : 'Save assignments'}
            </button>
          )}
        </div>

        <Alert open={actionError !== null} tone="error" className="assign-page__message">{actionError}</Alert>
        <Alert open={error !== null} tone="error" className="assign-page__message">{error}</Alert>
        {/* One alert for both, so that saving changes its words and nothing under it moves. */}
        <Alert open={note !== null} tone={saveMessage ? 'success' : 'info'} className="assign-page__message">{note}</Alert>
      </div>

      <AssignSummaryBar
        summary={{ studentsUnassigned, ...seatSummary }}
      />

      {tooNarrow ? (
        <EmptyState
          icon={<Monitor size={28} />}
          title="Assigning needs a wider screen"
          description="Students and seats sit side by side here. Open this page on a computer or a tablet to place students. You can still set each project’s seats in Staffing."
          titleAs="h2"
          compact
        />
      ) : loading ? (
        <div className="assign-page__columns" aria-busy="true">
          {[0, 1].map((col) => (
            <div
              key={col}
              style={{
                border: '1px solid var(--gt-border)',
                borderRadius: 'var(--gt-radius-md)',
                background: 'var(--gt-surface)',
                padding: 'var(--gt-space-md)',
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--gt-space-sm)',
              }}
            >
              <Skeleton width="50%" height={16} />
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                  <Skeleton circle height={28} />
                  <Skeleton width="55%" height={13} />
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : isShown && (
        <div
          ref={columnsRef}
          className="assign-page__columns"
          onDragStart={handleDragStart}
          onDropCapture={handleDropCapture}
        >
          <StudentsPanel
            listRef={studentListRef}
            returningIds={returningIds}
            students={students}
            assignedStudentIds={assignedStudentIds}
            studentProjectMap={studentProjectMap}
            groupByStudentId={groupByStudentId}
            focusedProjectHasOpenSeat={
              focusedProject
                ? focusedProject.seatsTaken < focusedProject.totalSeats
                : false
            }
            onReturnStudent={(id) => handleReturnStudent(id, true)}
            onQuickAdd={(id) => handleSeat(id)}
          />
          <ProjectAssignmentPanel
            projects={projects}
            students={students}
            groupByStudentId={groupByStudentId}
            focusedProject={focusedProject}
            seats={focusedProject ? seats[focusedProject.id] ?? [] : []}
            onSelectProject={(p) => setFocusedProjectId(p.id)}
            onAddSeat={() => void changeSeatCount(1, 'Failed to add seat')}
            onRemoveSeat={() => void changeSeatCount(-1, 'Failed to remove seat')}
            onDropStudent={(id, seatId) => handleSeat(id, { seatId, dropped: true })}
            onUnassignStudent={(id) => handleReturnStudent(id, false)}
          />
          {returning.map((one) => {
            const student = studentById(one.studentId);
            return student && (
              <ReturningStudent
                key={one.studentId}
                student={student}
                box={one.box}
                home={one.home}
                order={order}
                onGone={() => drop(one.studentId)}
              />
            );
          })}
          {/* Last, so that its place is the one the dropped student leaves from. */}
          {dropPoint && (
            <span
              className="assign-page__drop-point"
              data-reorder-id={dropPoint.studentId}
              style={{ left: dropPoint.left, top: dropPoint.top }}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default Assign;
