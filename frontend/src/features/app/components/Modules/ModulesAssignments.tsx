import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { assignmentStatus, formatDeadline, pickerTextToIso } from '@/lib/dateUtils';
import { api } from '@/lib/api';
import type { ApiAssignment, ApiAssignmentType } from '@/lib/api';
import { assignmentKind } from '@features/app/assignmentKind';
import type { AssignmentTemplate } from '@features/app/components/Modules/CreateAssignmentModal';
import AddAssignmentButton from '@features/app/components/Modules/AddAssignmentButton';
import AssignmentList, { type Assignment } from '@features/app/components/Modules/AssignmentList';
import { submissionCounts, tsrStatsOf } from '@features/app/components/Modules/submissionStats';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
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

const TYPE_OF: Record<AssignmentTemplate, ApiAssignmentType> = {
  'Team Status Report': 'tsr',
  'Project Interest Form': 'interest_form',
  'Post Feedback': 'feedback',
  'Custom form': 'custom',
};

function mapApiAssignment(a: ApiAssignment): Assignment {
  return {
    id: a.id,
    title: a.Title,
    dueDate: formatDeadline(a),
    openDate: `${a.open_date} 00:00`,
    dueDatetime: `${a.close_date} 23:59`,
    ...submissionCounts(a),
    status: assignmentStatus(a),
    assignmentType: a.assignment_type,
    hasTsrResponses: a.has_tsr_responses ?? false,
    tsrStats: tsrStatsOf(a),
    hasFeedbackResponses: (a.feedback_submitted ?? 0) > 0,
    dueAt: a.due_at ?? null,
    acceptUntil: a.accept_until ?? null,
    form: assignmentKind(a.assignment_type) === 'custom'
      ? { status: a.form_status ?? 'none', hasChanges: a.form_has_changes ?? false, byTeam: a.form_filled_in_by === 'team' }
      : undefined,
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
 * with the rows on screen meanwhile. A dialog waits for the list its change made, and closes as that takes its place:
 * the rows are seen to move, and none can be opened on what it held before.
 */
export function ModulesAssignments({ classId, active, onChanged }: {
  classId: string;
  /** Its tab is the one shown. */
  active: boolean;
  /** An assignment was created, saved or deleted. */
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const { turnInRate, loading: turnInLoading, refetch: refetchTurnInStats } = useClassTurnInStats(classId);
  /** The last list read, and the assignment whose edit it was read after. null until the first one is in. */
  const [list, setList] = useState<{ assignments: Assignment[]; moved: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);
  // The browser's Back can leave the tab with a dialog open, one that is saving too. It goes at once, and the next one
  // is a new one: what the old one was waiting for is not its business.
  const [dialogs, setDialogs] = useState(0);
  if (!active && (createModalOpen || editingAssignment)) {
    setDialogs(dialogs + 1);
    setCreateModalOpen(false);
    setEditingAssignment(null);
  }

  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useStagger(bodyRef, list !== null);

  // Only the last reading asked for counts. One that fails leaves the rows, unless a change was just saved: they are
  // known to be old then, and saving one again would undo it.
  const reading = useRef(0);
  const read = useCallback((moved: string | null, afterChange = false): Promise<void> => {
    reading.current += 1;
    const own = reading.current;
    return loadAssignments(classId).then((result) => {
      if (own !== reading.current) return;
      if ('error' in result) {
        setError(result.error);
        if (afterChange) setList(null);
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
    void read(null);
    if (shownBefore.current) void refetchTurnInStats();
    shownBefore.current = true;
  }, [active, read, refetchTurnInStats]);
  useEffect(() => () => {
    reading.current += 1;
  }, []);

  const changed = async (moved: string | null = null) => {
    onChanged();
    void refetchTurnInStats();
    await read(moved, true);
  };

  const handleCreateAssignment = async (data: {
    name: string;
    openDate: string;
    dueDate: string;
    template: AssignmentTemplate;
    status: 'draft' | 'published';
  }) => {
    const assignment_type = TYPE_OF[data.template];
    const custom = assignment_type === 'custom';
    const created = await api.createAssignment({
      class_id: classId,
      title: data.name,
      open_date: data.openDate.split(' ')[0],
      close_date: data.dueDate.split(' ')[0],
      status: data.status === 'published' && !custom ? 'publish' : 'draft',
      assignment_type,
    });
    if (custom) {
      // Its questions come next, and it is published from there.
      onChanged();
      navigate(`/app/forms/assignment/${created.id}`, { state: { assignmentName: data.name } });
      return;
    }
    await changed();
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
    await changed(id);
  };

  const handleDeleteAssignment = async (id: string) => {
    await api.deleteAssignment(id);
    await changed();
    setEditingAssignment((now) => (now?.id === id ? null : now));
  };

  return (
    <>
      <div className="modules__layout">
        {/* ── Left ── */}
        <div className="modules__main">
          <AddAssignmentButton onClick={() => setCreateModalOpen(true)} />
          {!list && error !== null ? (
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
            <div>
              <Alert
                open={error !== null}
                tone="error"
                title="Couldn’t update this list"
                className="modules__stale"
                actions={<Button size="sm" variant="outline" onClick={() => void read(null)}>Try again</Button>}
              >
                {error}
              </Alert>
              <AssignmentList
                assignments={list.assignments}
                moved={list.moved}
                bodyRef={bodyRef}
                onEdit={setEditingAssignment}
                onViewTsr={(assignment) => {
                  if (assignmentKind(assignment.assignmentType) !== 'tsr' || !assignment.hasTsrResponses) {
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
            </div>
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
        key={`create ${dialogs}`}
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreateAssignment={handleCreateAssignment}
      />

      <AssignmentEditorModal
        key={`edit ${dialogs}`}
        assignment={editingAssignment}
        onClose={() => setEditingAssignment(null)}
        onSave={handleSaveAssignment}
        onDelete={handleDeleteAssignment}
      />
    </>
  );
}
