import React, { lazy, startTransition, Suspense, useEffect, useRef, useState } from 'react';
import { useParams, useLocation, Navigate } from 'react-router-dom';
import { FileX } from 'lucide-react';
import { api, ApiError, type ApiAssignmentDetail, type ApiAssignmentTeam } from '@/lib/api';
import { useClass, useClassRole } from '@/lib/classContext';
import { usePreview } from '@/lib/previewContext';
import { useSchoolTimezone } from '@/lib/institutions';
import { formatDeadline } from '@/lib/dateUtils';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Slug } from '@/components/Slug/Slug';
import { assignmentKind } from '@features/app/assignmentKind';
import PageFallback from '@features/app/components/PageFallback';
import TSRS from '@features/app/components/TSRS/TSRS';
import type { TsrsAssignment } from '@features/app/components/TSRS/TSRS';
import InterestForm from '@features/app/components/Interest/InterestForm';
import type { InterestFormAssignment } from '@features/app/components/Interest/InterestForm';
import FeedbackForm from '@features/app/components/Feedback/FeedbackForm';
import type { FeedbackFormAssignment } from '@features/app/components/Feedback/FeedbackForm';
import './AssignmentDetail.scss';

const CustomFormFill = lazy(() => import('@features/forms/components/fill/CustomFormFill'));

/** What the Assignments table passes for the row that was opened; a link opens with none. */
interface AssignmentDetailState {
  /** The team the row was for (a student on two teams has a row for each). */
  projectId?: string;
  /** The row's team label: "Preview Mode" in "View class as student". */
  projectName?: string;
  isSubmitted?: boolean;
}

/** The last answer for an assignment id: the assignment, or the status of the failed request (0: no answer). */
type Load = { id: string; detail: ApiAssignmentDetail } | { id: string; status: number };

/** Where the class instructor sees this assignment. */
function instructorPath(detail: ApiAssignmentDetail): string {
  const kind = assignmentKind(detail.assignment_type);
  switch (kind) {
    case 'tsr':
    case 'feedback':
    case 'custom':
      return `/app/modules/${kind}/${detail.id}`;
    case 'interest_form':
    case 'unknown':
      return '/app/modules';
  }
}

/**
 * The team a TSR is for: the one the opened row named, else the first the caller has not submitted
 * for, else their first, with the TSR's scrum master on it. With none (the instructor previewing),
 * the row's label alone, and no scrum master.
 */
function teamFor(
  teams: ApiAssignmentTeam[],
  state: AssignmentDetailState,
): { id: string; name: string; scrumMasterId: string | null } {
  const chosen =
    teams.find((team) => team.id === state.projectId) ?? teams.find((team) => !team.submitted) ?? teams[0];
  return chosen
    ? { id: chosen.id, name: chosen.name, scrumMasterId: chosen.scrum_master_id }
    : { id: state.projectId ?? '', name: state.projectName ?? '', scrumMasterId: null };
}

/**
 * `/app/assignments/:assignmentId`: one assignment's form (a TSR, a feedback form, an interest
 * form, the instructor's own form), for the class's students and TAs.
 *
 * It loads the assignment by its id and selects its class, so a link from an email opens it on a
 * fresh sign-in whatever class was selected; the class route guard lets this page through for that.
 * Its instructor is sent to their view of the assignment. A link to an assignment that is gone,
 * unpublished or in a class the reader is not in says so.
 */
const AssignmentDetail: React.FC = () => {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const location = useLocation();
  const state = (location.state ?? {}) as AssignmentDetailState;
  const { classes, visibleClasses, selectedClass, setSelectedClass, loading: classesLoading } = useClass();
  const [load, setLoad] = useState<Load | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { isPreviewing } = usePreview();
  /** The custom form on screen has answers that are not submitted. */
  const [unsaved, setUnsaved] = useState(false);

  useEffect(() => {
    if (!assignmentId) return;
    let active = true;
    // A promise chain: react-hooks/set-state-in-effect accepts setState in its callbacks.
    api
      .getAssignment(assignmentId)
      .then((detail) => {
        if (active) setLoad({ id: assignmentId, detail });
      })
      .catch((err: unknown) => {
        if (active) setLoad({ id: assignmentId, status: err instanceof ApiError ? err.status : 0 });
      });
    return () => {
      active = false;
    };
  }, [assignmentId, attempt]);

  const current = load && load.id === assignmentId ? load : null;
  const detail = current && 'detail' in current ? current.detail : null;
  const classId = detail?.class_id ?? null;
  const cls = classId ? (classes.find((c) => c.id === classId) ?? null) : null;
  const role = useClassRole(classId);
  const zone = useSchoolTimezone(cls?.institution?.id);
  // A class the reader hid stays unselected (the class list would drop it again); the page works without.
  const needsClass = Boolean(classId) && visibleClasses.some((c) => c.id === classId) && selectedClass?.id !== classId;

  // Select the assignment's class, so the shell is in it. One transition, as the class switchers do. Over answers that
  // are not submitted, another class was picked: the form asks before the page goes there, and Stay selects this one.
  // Once those are submitted the page is on its way to that class, so it is left selected.
  const leaving = useRef(false);
  useEffect(() => {
    if (!needsClass) leaving.current = false;
    else if (unsaved) leaving.current = true;
    else if (cls && !leaving.current) startTransition(() => setSelectedClass(cls));
  }, [needsClass, cls, unsaved, setSelectedClass]);

  if (!assignmentId) return <Navigate to="/app/assignments" replace />;
  if (!current) return <PageFallback />;

  if (!detail) {
    const status = 'status' in current ? current.status : 0;
    // The backend answers 404 alike for an assignment that is gone, one not published yet, and one
    // in a class the reader is not in, so no id says more about itself; this says all three.
    if (status === 404 || status === 403) {
      return (
        <div className="assignment-detail assignment-detail--missing">
          <EmptyState
            icon={<FileX size={28} />}
            titleAs="h1"
            title="This assignment is not here"
            description="It may have been deleted or not published yet, or it is in a class you are not in."
          />
          <Slug visit={location.key} />
        </div>
      );
    }
    return (
      <div className="assignment-detail">
        <EmptyState
          variant="error"
          titleAs="h1"
          title="Couldn't open the assignment"
          onRetry={() => {
            setLoad(null);
            setAttempt((n) => n + 1);
          }}
        />
      </div>
    );
  }

  if (!cls) {
    if (classesLoading) return <PageFallback />;
    return (
      <div className="assignment-detail">
        <EmptyState
          icon={<FileX size={28} />}
          titleAs="h1"
          title="This assignment's class is not in your list"
          description="Open My Classes to see the classes you are in."
        />
      </div>
    );
  }
  const kind = assignmentKind(detail.assignment_type);
  if (role === undefined || (needsClass && !unsaved)) return <PageFallback />;
  if (role === 'instructor') return <Navigate to={instructorPath(detail)} replace />;

  const name = detail.Title || 'Assignment';
  const dueDate = formatDeadline(detail);
  const dueAt = detail.due_at ?? null;
  const openDate = detail.open_date ?? null;
  const acceptUntil = detail.accept_until ?? null;

  if (kind === 'custom') {
    return (
      <div className="assignment-detail">
        <div className="assignment-detail__body">
          <Suspense fallback={<PageFallback />}>
            <CustomFormFill
              key={`${detail.id}:${state.projectId ?? ''}`}
              assignmentId={detail.id}
              projectId={state.projectId}
              preview={isPreviewing}
              zone={zone}
              onUnsaved={setUnsaved}
              onStay={() => setSelectedClass(cls)}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  if (kind === 'unknown') {
    return (
      <div className="assignment-detail">
        <EmptyState
          icon={<FileX size={28} />}
          titleAs="h1"
          title={name}
          description={`Due ${dueDate}. This page cannot show this kind of assignment yet. Reload GrepThink, or ask your instructor.`}
        />
      </div>
    );
  }

  const team = teamFor(detail.teams, state);

  const tsrsAssignment: TsrsAssignment = {
    id: detail.id,
    name,
    dueDate,
    projectName: team.name,
    scrumMasterId: team.scrumMasterId,
    projectId: team.id,
    dueAt,
    openDate,
    acceptUntil,
  };

  const interestAssignment: InterestFormAssignment = {
    id: detail.id,
    name,
    dueDate,
    classId: detail.class_id,
  };

  const feedbackAssignment: FeedbackFormAssignment = {
    id: detail.id,
    name,
    dueDate,
    classId: detail.class_id,
    dueAt,
    openDate,
    acceptUntil,
  };

  return (
    <div className="assignment-detail">
      <div className="assignment-detail__body">
        {kind === 'tsr' && (
          <TSRS
            key={`${detail.id}:${team.id}`}
            assignment={tsrsAssignment}
            zone={zone}
            classRole={role === 'ta' ? 'ta' : 'student'}
          />
        )}
        {kind === 'interest_form' && <InterestForm assignment={interestAssignment} />}
        {kind === 'feedback' && (
          <FeedbackForm assignment={feedbackAssignment} isSubmitted={state.isSubmitted ?? false} zone={zone} />
        )}
      </div>
    </div>
  );
};

export default AssignmentDetail;
