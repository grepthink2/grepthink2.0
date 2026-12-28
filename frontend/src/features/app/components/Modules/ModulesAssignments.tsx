import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { assignmentStatus, formatDeadline, pickerTextToIso } from '@/lib/dateUtils';
import { api } from '@/lib/api';
import type { ApiAssignment } from '@/lib/api';
import AddAssignmentButton from '@features/app/components/Modules/AddAssignmentButton';
import AssignmentList, { type Assignment } from '@features/app/components/Modules/AssignmentList';
import { tsrStatsOf } from '@features/app/components/Modules/submissionStats';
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

/** The class's assignments with their turn-in rates, where they are created and edited: Modules' first tab. Key it by class. */
export function ModulesAssignments({ classId, onChanged }: {
  classId: string;
  /** An assignment was created, saved or deleted. */
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const { turnInRate, loading: turnInLoading, refetch: refetchTurnInStats } = useClassTurnInStats(classId);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);

  useEffect(() => {
    let ignore = false;
    void loadAssignments(classId).then((result) => {
      if (ignore) return;
      if ('error' in result) setError(result.error);
      else setAssignments(result.assignments);
      setLoading(false);
    });
    return () => {
      ignore = true;
    };
  }, [classId]);

  // Reload after a change, with the skeleton up until the list is back.
  const reloadAssignments = async () => {
    setLoading(true);
    setError(null);
    const result = await loadAssignments(classId);
    if ('error' in result) setError(result.error);
    else setAssignments(result.assignments);
    setLoading(false);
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
    onChanged();
    await reloadAssignments();
    await refetchTurnInStats();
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
    onChanged();
    await reloadAssignments();
    await refetchTurnInStats();
  };

  const handleDeleteAssignment = async (id: string) => {
    await api.deleteAssignment(id);
    onChanged();
    await reloadAssignments();
    await refetchTurnInStats();
    setEditingAssignment(null);
  };

  return (
    <>
      <div className="modules__layout">
        {/* ── Left ── */}
        <div className="modules__main">
          <AddAssignmentButton onClick={() => setCreateModalOpen(true)} />
          {loading ? (
            <TableSkeleton
              block="assignment-list"
              title="Assignment Count"
              headers={['Title', 'Due Date', 'Submissions', 'Status', 'Actions']}
              rows={6}
              cellWidths={['70%', '80px', '60%', '64px', '56px']}
            />
          ) : error ? (
            <p className="modules__error">{error}</p>
          ) : (
            <AssignmentList
              assignments={assignments}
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
          <AssignmentTurnInRate data={turnInRate} loading={turnInLoading} />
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
