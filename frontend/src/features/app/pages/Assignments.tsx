import React, { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { formatDeadline, formatInstant } from '@/lib/dateUtils';
import { useNavigate } from 'react-router-dom';
import { useClass, useSelectedClassRole, type ClassRole } from '@/lib/classContext';
import {
  emptyMySubmissions,
  api,
  type ApiAssignment,
  type ApiMySubmissions,
  type ApiProject,
} from '@/lib/api';
import { useSchoolTimezone } from '@/lib/institutions';
import { usePreview } from '@/lib/previewContext';
import StudentAssignmentsTable, {
  type StudentAssignment,
  type AssignmentType,
} from '../components/Assignments/StudentAssignmentsTable';
import { assignmentKind } from '../assignmentKind';
import { resolveAssignmentState, type StartBlock } from '../utils/assignmentState';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { useStagger } from '@/components/hooks/useStagger';
import { TableSkeleton } from '@/components/Skeleton/TableSkeleton';
import './Assignments.scss';

// Loaded only for a student with no team, who sees it beside the list.
const TsrPicture = lazy(() => import('../components/TSRS/TsrPicture'));

const isTsr = (a: ApiAssignment) => assignmentKind(a.assignment_type) === 'tsr';

function toStudentRow(
  a: ApiAssignment,
  now: Date,
  zone: string,
  opts: {
    projectName: string;
    projectId?: string;
    type: AssignmentType;
    isSubmitted: boolean;
    /** Why an open assignment cannot be started; none when it can. */
    blocked?: StartBlock;
    /** A row with nothing to submit, whatever the time: one that opens to read, or one that opens nothing. */
    only?: 'read' | 'none';
  },
): StudentAssignment {
  const { status, action, lateUntil } = resolveAssignmentState(
    a,
    now,
    opts.isSubmitted,
    opts.blocked ?? null,
    zone,
  );
  return {
    id: a.id,
    name: a.Title,
    dueDate: formatDeadline(a),
    dueDateIso: a.due_at ?? a.close_date,
    dueAt: a.due_at ?? null,
    openDate: a.open_date,
    acceptUntil: a.accept_until ?? null,
    lateUntil: lateUntil && !opts.only ? formatInstant(lateUntil) : undefined,
    projectName: opts.projectName,
    projectId: opts.projectId,
    status: opts.only ? null : status,
    action: opts.only ?? action,
    type: opts.type,
    isSubmitted: opts.isSubmitted,
    openDateIso: action === 'opens_later' && !opts.only ? a.open_date : undefined,
  };
}

interface RowSources {
  /** When the data was read: decides which assignments are open. */
  now: Date;
  /** Sorted by close date. */
  assignments: ApiAssignment[];
  /** The student's teams in this class. */
  myClassProjects: ApiProject[];
  mySubmissions: ApiMySubmissions;
}

/** The teams each TSR is submitted for. */
function submittedTsrTeams(mySubmissions: ApiMySubmissions, myClassProjects: ApiProject[]): Map<string, Set<string>> {
  const idsByAssignment = new Map<string, (string | null)[]>();
  for (const t of mySubmissions.tsrs) {
    idsByAssignment.set(t.assignment_id, [...(idsByAssignment.get(t.assignment_id) ?? []), t.project_id]);
  }
  return new Map([...idsByAssignment].map(([assignmentId, ids]) => {
    const teams = new Set(ids.filter((id): id is string => Boolean(id)));
    // Legacy rows carry no project: count them for every team the student is on.
    if (teams.size === 0) myClassProjects.forEach((p) => teams.add(p.id));
    return [assignmentId, teams];
  }));
}

function buildRows(
  { now, assignments, myClassProjects, mySubmissions }: RowSources,
  zone: string,
  isPreviewing: boolean,
  role: ClassRole | null | undefined,
): StudentAssignment[] {
  const noTeam = myClassProjects.length === 0;
  const tsrTeams = submittedTsrTeams(mySubmissions, myClassProjects);
  const feedback = new Set(mySubmissions.feedback_assignment_ids);
  // An answer from before custom forms has no `custom`: nothing is submitted then.
  const custom = new Set((mySubmissions.custom ?? []).map((c) => `${c.assignment_id}|${c.project_id ?? ''}`));

  return assignments.flatMap((a): StudentAssignment[] => {
    const row = (opts: Parameters<typeof toStudentRow>[3]) => toStudentRow(a, now, zone, opts);
    /** One for each of the student's teams. */
    const perTeam = (type: AssignmentType, isSubmitted: (projectId: string) => boolean) =>
      myClassProjects.map((p) => row({ projectName: p.name, projectId: p.id, type, isSubmitted: isSubmitted(p.id) }));

    switch (assignmentKind(a.assignment_type)) {
      case 'interest_form':
        return [row({ projectName: '—', type: 'interest_form', isSubmitted: false })];
      case 'feedback':
        return [row({ projectName: '—', type: 'feedback', isSubmitted: feedback.has(a.id) })];
      case 'custom': {
        if (role === 'ta') return [row({ projectName: '—', type: 'custom', isSubmitted: false, only: 'read' })];
        if (!noTeam) return perTeam('custom', (projectId) => custom.has(`${a.id}|${projectId}`));
        return [
          row({
            projectName: isPreviewing ? 'Preview Mode' : '—',
            type: 'custom',
            isSubmitted: custom.has(`${a.id}|`),
            blocked: a.form_filled_in_by === 'team' && !isPreviewing ? 'join_team' : undefined,
          }),
        ];
      }
      case 'unknown':
        return [row({ projectName: '—', type: 'unknown', isSubmitted: false, only: 'none' })];
      case 'tsr':
        if (!noTeam) return perTeam('tsrs', (projectId) => tsrTeams.get(a.id)?.has(projectId) ?? false);
        return [
          row({
            projectName: isPreviewing ? 'Preview Mode' : '—',
            type: 'tsrs',
            isSubmitted: false,
            // What an open TSR says to someone with no team in the class.
            blocked: isPreviewing ? undefined : role === 'ta' ? 'students_only' : 'join_team',
          }),
        ];
    }
  });
}

/** Loads a class's assignments and the student's teams and submissions. */
async function loadRowSources(classId: string): Promise<RowSources> {
  const now = new Date();

  const [{ assignments }, { projects: myAllProjects }, { projects: classProjects }, mySubmissions] =
    await Promise.all([
      api.getAssignments(classId),
      api.getProjects(),
      api.getProjects(classId),
      api.getMySubmissions(classId).catch(emptyMySubmissions),
    ]);
  assignments.sort((a, b) => a.close_date.localeCompare(b.close_date));

  const myProjectIds = new Set(myAllProjects.map((p) => p.id));
  const myClassProjects = classProjects.filter((p) => myProjectIds.has(p.id));

  return { now, assignments, myClassProjects, mySubmissions };
}

/** The last completed load, and the class it was made for. */
interface SourcesLoad {
  classId: string;
  sources: RowSources | null;
  error: string | null;
}

interface AssignmentTables {
  rows: StudentAssignment[];
  previewRows: StudentAssignment[];
  error: string | null;
}

/**
 * The table rows both as a student sees them and as "View class as student" preview (of a class
 * you teach) shows them, opened in the school's zone. A bad row surfaces as a load error.
 */
function buildTables(load: SourcesLoad, zone: string, role: ClassRole | null | undefined): AssignmentTables {
  if (!load.sources) return { rows: [], previewRows: [], error: load.error };
  try {
    return {
      rows: buildRows(load.sources, zone, false, role),
      previewRows: buildRows(load.sources, zone, true, role),
      error: null,
    };
  } catch (e) {
    return {
      rows: [],
      previewRows: [],
      error: e instanceof Error ? e.message : 'Failed to load assignments',
    };
  }
}

const Assignments: React.FC = () => {
  const { selectedClass } = useClass();
  const zone = useSchoolTimezone(selectedClass?.institution?.id);
  const { isPreviewing } = usePreview();
  const classRole = useSelectedClassRole();
  const navigate = useNavigate();
  const classId = selectedClass?.id;
  const [loaded, setLoaded] = useState<SourcesLoad | null>(null);

  useEffect(() => {
    if (!classId) return;

    let cancelled = false;

    loadRowSources(classId).then(
      (sources) => {
        if (!cancelled) setLoaded({ classId, sources, error: null });
      },
      (e: unknown) => {
        if (!cancelled) {
          setLoaded({
            classId,
            sources: null,
            error: e instanceof Error ? e.message : 'Failed to load assignments',
          });
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [classId]);

  // Until a load for this class lands, it is still loading.
  const current = loaded?.classId === classId ? loaded : null;
  // Rebuilt without a new load when the school's zone becomes known (Pacific until then).
  const tables = useMemo(
    () => (current ? buildTables(current, zone, classRole) : null),
    [current, zone, classRole],
  );
  // Once for each class's list: not when the school's zone or the reader's role rebuilds its rows.
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useStagger(bodyRef, tables !== null && tables.error === null, { arrivalKey: current?.classId });
  const showPicture =
    classRole === 'student' &&
    !isPreviewing &&
    current?.sources?.myClassProjects.length === 0 &&
    current.sources.assignments.some(isTsr);

  if (!selectedClass) {
    return (
      <div className="assignments">
        <div className="assignments__empty">
          <h2>No Class Selected</h2>
          <p>Please select a class from the sidebar to view assignments.</p>
        </div>
      </div>
    );
  }

  const handleOpen = (assignment: StudentAssignment) => {
    navigate(`/app/assignments/${assignment.id}`, {
      state: {
        assignmentName: assignment.name,
        assignmentType: assignment.type,
        dueDate: assignment.dueDate,
        projectName: assignment.projectName,
        projectId: assignment.projectId,
        isSubmitted: assignment.isSubmitted,
        dueAt: assignment.dueAt,
        openDate: assignment.openDate,
        acceptUntil: assignment.acceptUntil,
      },
    });
  };

  if (!tables) {
    return (
      <div className="assignments">
        <div className="assignments__content">
          <TableSkeleton
            block="student-assignments"
            title="Assignments"
            headers={['Name', 'Due Date', 'Project Name', 'Status', 'Actions']}
            rows={6}
            cellWidths={['70%', '80px', '60%', '64px', '70px']}
          />
        </div>
      </div>
    );
  }

  if (tables.error) {
    return (
      <div className="assignments">
        <div className="assignments__empty">
          <h2>Error</h2>
          <p>{tables.error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="assignments">
      <div className={`assignments__content${showPicture ? ' assignments__content--with-picture' : ''}`}>
        <StudentAssignmentsTable
          key={selectedClass?.id}
          assignments={isPreviewing ? tables.previewRows : tables.rows}
          bodyRef={bodyRef}
          onStart={handleOpen}
          onEditSubmission={handleOpen}
        />
        {showPicture && (
          // A picture that fails to load leaves the list as it is.
          <ErrorBoundary fallback={null} resetKey={classId}>
            <Suspense fallback={<div className="assignments__picture-space" />}>
              <TsrPicture />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </div>
  );
};

export default Assignments;
