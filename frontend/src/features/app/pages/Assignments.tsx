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
import { resolveAssignmentState, type StartBlock } from '../utils/assignmentState';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { useStagger } from '@/components/hooks/useStagger';
import { TableSkeleton } from '@/components/Skeleton/TableSkeleton';
import './Assignments.scss';

// Loaded only for a student with no team, who sees it beside the list.
const TsrPicture = lazy(() => import('../components/TSRS/TsrPicture'));

const isTsr = (a: ApiAssignment) => a.assignment_type !== 'interest_form' && a.assignment_type !== 'feedback';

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
    lateUntil: lateUntil ? formatInstant(lateUntil) : undefined,
    projectName: opts.projectName,
    projectId: opts.projectId,
    status,
    action,
    type: opts.type,
    isSubmitted: opts.isSubmitted,
    openDateIso: action === 'opens_later' ? a.open_date : undefined,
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

function buildRows(
  { now, assignments, myClassProjects, mySubmissions }: RowSources,
  zone: string,
  isPreviewing: boolean,
  noTeamBlock: StartBlock,
): StudentAssignment[] {
  if (assignments.length === 0) {
    return [];
  }

  if (myClassProjects.length === 0) {
    return assignments.map((a) => {
      const isInterestForm = a.assignment_type === 'interest_form';
      const isFeedback = a.assignment_type === 'feedback';
      const isPreviewTsr = isPreviewing && isTsr(a);
      return toStudentRow(a, now, zone, {
        projectName: isPreviewTsr ? 'Preview Mode' : '—',
        type: isFeedback ? 'feedback' : isInterestForm ? 'interest_form' : 'tsrs',
        isSubmitted: false,
        blocked: isTsr(a) && !isPreviewing ? noTeamBlock : undefined,
      });
    });
  }

  const tsrAssignments = assignments.filter(isTsr);
  const projectIdsByAssignment = new Map<string, (string | null)[]>();
  for (const t of mySubmissions.tsrs) {
    const ids = projectIdsByAssignment.get(t.assignment_id) ?? [];
    ids.push(t.project_id);
    projectIdsByAssignment.set(t.assignment_id, ids);
  }
  const submittedByAssignmentProject: Record<string, Set<string>> = {};
  for (const a of tsrAssignments) {
    const ids = projectIdsByAssignment.get(a.id) ?? [];
    const byProject = new Set(ids.filter((id): id is string => Boolean(id)));
    // Legacy rows carry no project: count them for every team the student is on.
    if (ids.length > 0 && ids.every((id) => !id)) {
      for (const p of myClassProjects) byProject.add(p.id);
    }
    submittedByAssignmentProject[a.id] = byProject;
  }
  const submittedFeedbackIds = new Set(mySubmissions.feedback_assignment_ids);

  const result: StudentAssignment[] = [];
  for (const a of assignments) {
    if (a.assignment_type === 'interest_form') {
      result.push(
        toStudentRow(a, now, zone, {
          projectName: '—',
          type: 'interest_form',
          isSubmitted: false,
        }),
      );
      continue;
    }

    if (a.assignment_type === 'feedback') {
      result.push(
        toStudentRow(a, now, zone, {
          projectName: '—',
          type: 'feedback',
          isSubmitted: submittedFeedbackIds.has(a.id),
        }),
      );
      continue;
    }

    for (const p of myClassProjects) {
      const isSubmitted = submittedByAssignmentProject[a.id]?.has(p.id) ?? false;
      result.push(
        toStudentRow(a, now, zone, {
          projectName: p.name,
          projectId: p.id,
          type: 'tsrs',
          isSubmitted,
        }),
      );
    }
  }

  return result;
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
function buildTables(load: SourcesLoad, zone: string, noTeamBlock: StartBlock): AssignmentTables {
  if (!load.sources) return { rows: [], previewRows: [], error: load.error };
  try {
    return {
      rows: buildRows(load.sources, zone, false, noTeamBlock),
      previewRows: buildRows(load.sources, zone, true, noTeamBlock),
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

/** What an open TSR says to someone with no team in the class. */
function noTeamBlockFor(role: ClassRole | null | undefined): StartBlock {
  return role === 'ta' ? 'students_only' : 'join_team';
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
  const noTeamBlock = noTeamBlockFor(classRole);
  // Rebuilt without a new load when the school's zone becomes known (Pacific until then).
  const tables = useMemo(
    () => (current ? buildTables(current, zone, noTeamBlock) : null),
    [current, zone, noTeamBlock],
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
