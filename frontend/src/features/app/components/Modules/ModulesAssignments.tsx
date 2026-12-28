import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { assignmentStatus, formatDeadline, pickerTextToIso } from '@/lib/dateUtils';
import { api } from '@/lib/api';
import type { ApiAssignment } from '@/lib/api';
import AddAssignmentButton from '@features/app/components/Modules/AddAssignmentButton';
import AssignmentList, { type Assignment } from '@features/app/components/Modules/AssignmentList';
import { tsrStatsOf } from '@features/app/components/Modules/submissionStats';
import { useStagger } from '@/components/hooks/useStagger';
import { TableSkeleton } from '@/components/Skeleton/TableSkeleton';
import AssignmentTurnInRate from '@/features/app/components/Stats/AssignmentTurnInRate';
import { lazyModal } from '@/lib/lazyModal';
import { useClassTurnInStats } from '@features/app/hooks/useClassTurnInStats';
import '@features/app/components/Stats/ProjectHealth.scss';

// Both load on first open; the assignment forms pull in the date picker.
const CreateAssignmentModal = lazyModal(
  () => import('@features/app/components/Modules/CreateAssignmentModal'),
  (p) => p.isOpen,
);
const AssignmentEditorModal = lazyModal(
  () => import('@features/app/components/Modules/AssignmentEditorModal'),
  (p) => p.assignment !== null,
);

function mapApiAssignment(a: ApiAssignment): Assignment {
  return {
    id: a.id,
    title: a.Title,
    dueDate: formatDeadline(a),
    openDate: `${a.open_date} 00:00`,
    dueDatetime: `${a.close_date} 23:59`,
    submitted: a.assignment_type === 'feedback'
      ? (a.feedback_submitted ?? 0)
      : (a.teams_complete ?? 0),
    total: a.assignment_type === 'feedback'
      ? (a.feedback_total ?? 0)
      : (a.teams_total ?? 0),
    status: assignmentStatus(a),
    assignmentType: a.assignment_type,
    hasTsrResponses: a.has_tsr_responses ?? false,
    tsrStats: tsrStatsOf(a),
    hasFeedbackResponses: (a.feedback_submitted ?? 0) > 0,
    dueAt: a.due_at ?? null,
    acceptUntil: a.accept_until ?? null,
  };
}

/** A class's assignments, soonest due first, or the message from a failed read. */
async function loadAssignments(
  classId: string,
): Promise<{ assignments: Assignment[] } | { error: string }> {
  try {
    const result = await api.getAssignments(classId);
    return {
      assignments: (result.assignments ?? [])
        .sort((a, b) => a.close_date.localeCompare(b.close_date))
        .map(mapApiAssignment),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Failed to load assignments' };
  }
}

/**
 * The class's assignments with their turn-in rates, where they are created and edited: Modules' first tab. Key it by
 * class. It stays mounted behind the other tab, and reads the list again each time it is shown and after each change,
 * with the rows on screen meanwhile. A dialog closes once its change is saved, so the list is seen to change.
 */
export function ModulesAssignments({ classId, active, onChanged }: {
  classId: string;
  /** Its tab is the one shown. */
  active: boolean;
  /** An assignment was created, saved or deleted. */
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const { turnInRate, refetch: refetchTurnInStats } = useClassTurnInStats(classId);
  /** The last list read, and the assignment whose edit it was read after. null until the first one is in. */
  const [list, setList] = useState<{ assignments: Assignment[]; moved: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);
  // The browser's Back can leave the tab with a dialog open.
  if (!active && (createModalOpen || editingAssignment)) {
    setCreateModalOpen(false);
    setEditingAssignment(null);
  }

  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useStagger(bodyRef, list !== null && error === null);

  // Only the last reading asked for counts.
  const reading = useRef(0);
  const read = useCallback((moved: string | null) => {
    reading.current += 1;
    const own = reading.current;
    void loadAssignments(classId).then((result) => {
      if (own !== reading.current) return;
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setError(null);
      setList({ assignments: result.assignments, moved });
    });
  }, [classId]);

  // The turn-in rates read themselves the first time.
  const shownBefore = useRef(false);
  useEffect(() => {
    if (!active) return;
    read(null);
    if (shownBefore.current) void refetchTurnInStats();
    shownBefore.current = true;
  }, [active, read, refetchTurnInStats]);
  useEffect(() => () => {
    reading.current += 1;
  }, []);

  const changed = (moved: string | null = null) => {
    onChanged();
    read(moved);
    void refetchTurnInStats();
  };

  const handleCreateAssignment = async (data: {
    name: string;
    openDate: string;
    dueDate: string;
    template: 'Team Status Report' | 'Project Interest Form' | 'Post Feedback';
    status: 'draft' | 'published';
  }) => {
    const assignment_type =
      data.template === 'Project Interest Form'
        ? 'interest_form'
        : data.template === 'Post Feedback'
        ? 'feedback'
        : 'tsr';
    await api.createAssignment({
      class_id: classId,
      title: data.name,
      open_date: data.openDate.split(' ')[0],
      close_date: data.dueDate.split(' ')[0],
      status: data.status === 'published' ? 'publish' : 'draft',
      assignment_type,
    });
    changed();
  };

  const handleSaveAssignment = async (
    id: string,
    data: {
      name: string;
      openDate: string;
      dueDate: string;
      status: 'draft' | 'published';
      /** "yyyy-MM-dd HH:mm" in the viewer's local time; null clears the window; undefined leaves it. */
      acceptUntil?: string | null;
    },
  ) => {
    // The picker's text is the viewer's local time, and pickerTextToIso reads it that way, so the
    // instant sent is the one the instructor meant.
    const acceptUntilIso = data.acceptUntil ? pickerTextToIso(data.acceptUntil) : null;
    await api.updateAssignment(id, {
      title: data.name,
      open_date: data.openDate.split(' ')[0],
      close_date: data.dueDate.split(' ')[0],
      status: data.status === 'published' ? 'publish' : 'draft',
      ...(data.acceptUntil === null
        ? { clear_accept_until: true }
        : acceptUntilIso
          ? { accept_until: acceptUntilIso }
          : {}),
    });
    changed(id);
  };

  const handleDeleteAssignment = async (id: string) => {
    await api.deleteAssignment(id);
    setEditingAssignment(null);
    changed();
  };

  return (
    <>
      <div className="modules__layout">
        {/* ── Left ── */}
        <div className="modules__main">
          <AddAssignmentButton onClick={() => setCreateModalOpen(true)} />
          {error ? (
            <p className="modules__error">{error}</p>
          ) : !list ? (
            <TableSkeleton
              block="assignment-list"
              title="Assignment Count"
              headers={['Title', 'Due Date', 'Submissions', 'Status', 'Actions']}
              rows={6}
              cellWidths={['70%', '80px', '60%', '64px', '56px']}
            />
          ) : (
            <AssignmentList
              assignments={list.assignments}
              moved={list.moved}
              bodyRef={bodyRef}
              onEdit={setEditingAssignment}
              onViewTsr={(assignment) => {
                if (assignment.assignmentType === 'interest_form' || !assignment.hasTsrResponses) {
                  return;
                }
                navigate(`/app/modules/tsr/${assignment.id}`, {
                  state: { assignmentName: assignment.title },
                });
              }}
              onViewFeedback={(assignment) => {
                if (!assignment.hasFeedbackResponses) return;
                navigate(`/app/modules/feedback/${assignment.id}`, {
                  state: { assignmentName: assignment.title },
                });
              }}
            />
          )}
        </div>

        {/* ── Right ── */}
        <div className="modules__stats">
          <AssignmentTurnInRate data={turnInRate} />
          <div className="project-health">
            <h3 className="project-health__heading">Project Health</h3>
            <div className="project-health__coming-soon">
              <p>Coming Soon</p>
            </div>
          </div>
        </div>
      </div>

      <CreateAssignmentModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreateAssignment={handleCreateAssignment}
      />

      <AssignmentEditorModal
        assignment={editingAssignment}
        onClose={() => setEditingAssignment(null)}
        onSave={handleSaveAssignment}
        onDelete={handleDeleteAssignment}
      />
    </>
  );
}
