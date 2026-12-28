import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useClass } from '@/lib/classContext';
import { api } from '@/lib/api';
import type { ApiStaffingProjectRank } from '@/lib/api';
import AssignSummaryBar from './AssignSummaryBar';
import StaffingTable from './StaffingTable';
import { summarizeSeats, type RankedStaffingProject } from './assignTypes';
import { Alert } from '@/components/Alert/Alert';
import { useStagger } from '@/components/hooks/useStagger';
import './Staffing.scss';

/**
 * Adapt the backend's project-rank shape (which already carries breadth /
 * depth / strength + ranks) to the frontend's RankedStaffingProject shape.
 */
function toRankedStaffingProject(row: ApiStaffingProjectRank): RankedStaffingProject {
  return {
    id:         row.project_id,
    name:       row.project_name ?? 'Untitled project',
    sponsor:    '',
    popularity: row.strength,
    seatsTaken: row.num_staff,
    totalSeats: row.team_size,
    breadth:    row.breadth,
    depth:      row.depth,
    strength:   row.strength,
    bRank:      row.breadth_rank,
    dRank:      row.depth_rank,
    sRank:      row.strength_rank,
    sumRanks:   row.sum_of_ranks,
    totalRank:  row.total_rank,
  };
}

/** The ranked projects and the number of students not yet placed, for one class. */
async function fetchStaffingSummary(classId: string) {
  const [rankRes, assignRes] = await Promise.all([
    api.getStaffingProjectRank(classId),
    api.getStaffingAssignments(classId),
  ]);
  return {
    rankedProjects: rankRes.projects.map(toRankedStaffingProject),
    unassignedCount: assignRes.assignments.filter((a) => !a.assigned_project_id).length,
  };
}

const Staffing: React.FC = () => {
  const navigate = useNavigate();
  const { selectedClass } = useClass();
  const classId = selectedClass?.id ?? null;

  const [rankedProjects, setRankedProjects] = useState<RankedStaffingProject[]>([]);
  const [unassignedCount, setUnassignedCount] = useState(0);
  // The class of the rows on show: none until a first read, and the last one's while the next is read.
  const [shownClassId, setShownClassId] = useState<string | null>(null);
  const [loading, setLoading] = useState(classId !== null);
  const [error, setError] = useState<string | null>(null);
  // The last seat change that failed. It is kept apart from `error`, which
  // `refresh` resets, so it survives the reload after the failure.
  const [actionError, setActionError] = useState<string | null>(null);

  // A different class loads from scratch; with no class, drop the old class's data.
  const [prevClassId, setPrevClassId] = useState(classId);
  if (prevClassId !== classId) {
    setPrevClassId(classId);
    setActionError(null);
    if (classId) {
      setLoading(true);
      setError(null);
    } else {
      setRankedProjects([]);
      setUnassignedCount(0);
      setLoading(false);
    }
  }

  const tableRef = useRef<HTMLDivElement>(null);
  useStagger(tableRef, !loading, { items: 'tbody tr', arrivalKey: shownClassId ?? undefined });

  useEffect(() => {
    if (!classId) return;
    let ignore = false;
    fetchStaffingSummary(classId)
      .then((summary) => {
        if (ignore) return;
        setRankedProjects(summary.rankedProjects);
        setUnassignedCount(summary.unassignedCount);
        setShownClassId(classId);
      })
      .catch((err: unknown) => {
        if (!ignore) setError(err instanceof Error ? err.message : 'Failed to load staffing data');
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [classId]);

  // Reload under the rows on show, to reconcile after a failed seat change.
  const refresh = async () => {
    if (!classId) return;
    setError(null);
    try {
      const summary = await fetchStaffingSummary(classId);
      setRankedProjects(summary.rankedProjects);
      setUnassignedCount(summary.unassignedCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load staffing data');
    }
  };

  const seatSummary = useMemo(() => summarizeSeats(rankedProjects), [rankedProjects]);

  // The PATCH /api/projects/:id endpoint already supports updating
  // team_size; we use that to drive the seats stepper. team_size only
  // affects ``totalSeats`` / availability — breadth/depth/strength are
  // derived from interest_form rows and don't change here, so we update
  // local state optimistically and skip the round-trip refresh. On error
  // we re-fetch to reconcile.
  const handleAddSeat = async (projectId: string) => {
    const target = rankedProjects.find((p) => p.id === projectId);
    if (!target) return;
    const newTotal = target.totalSeats + 1;
    setActionError(null);
    setRankedProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, totalSeats: newTotal } : p)),
    );
    try {
      await api.updateProject(projectId, { team_size: newTotal });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add seat');
      void refresh();
    }
  };

  const handleRemoveSeat = async (projectId: string) => {
    const target = rankedProjects.find((p) => p.id === projectId);
    if (!target || target.totalSeats <= 0) return;
    // Don't let the seat count drop below the number of currently
    // staffed members — the backend would still accept it, but the UI
    // would render a negative availability that's confusing.
    if (target.totalSeats - 1 < target.seatsTaken) return;
    const newTotal = Math.max(target.totalSeats - 1, 0);
    setActionError(null);
    setRankedProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, totalSeats: newTotal } : p)),
    );
    try {
      await api.updateProject(projectId, { team_size: newTotal });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove seat');
      void refresh();
    }
  };

  if (!selectedClass) {
    return (
      <div className="staffing-page">
        <p>Select a class from the sidebar to staff projects.</p>
      </div>
    );
  }

  return (
    <div className="staffing-page">
      <div className="staffing-page__header">
        <div className="staffing-page__title-group">
          <h2 className="staffing-page__title">Project Staffing</h2>
          <p className="staffing-page__subtitle">
            Set the number of seats for each project before assigning students.
          </p>
        </div>
        <button
          className="staffing-page__continue-btn"
          onClick={() => navigate('/app/assign-projects')}
        >
          Continue to Assign
          <ArrowRight size={16} />
        </button>
      </div>

      <AssignSummaryBar
        summary={{ studentsUnassigned: unassignedCount, ...seatSummary }}
      />

      {/* One block, so that an error brings its own gap and leaves none behind. */}
      <div>
        <Alert open={actionError !== null} tone="error" className="staffing-page__error">{actionError}</Alert>
        <Alert open={error !== null} tone="error" className="staffing-page__error">{error}</Alert>
        {(loading || shownClassId === classId) && (
          <StaffingTable
            ref={tableRef}
            projects={rankedProjects}
            loading={loading}
            onAddSeat={handleAddSeat}
            onRemoveSeat={handleRemoveSeat}
          />
        )}
      </div>
    </div>
  );
};

export default Staffing;
