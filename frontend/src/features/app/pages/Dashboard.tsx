import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  ClipboardList,
  FileCheck2,
  FolderKanban,
  UserX,
  Users,
} from 'lucide-react';
import { useClass } from '@/lib/classContext';
import { api } from '@/lib/api';
import type { ApiAssignment, ApiProject, ApiRosterStudent } from '@/lib/api';
import { useClassTurnInStats } from '@features/app/hooks/useClassTurnInStats';
import ProjectHealth from '@features/app/components/Stats/ProjectHealth';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Fold } from '@/components/Fold/Fold';
import { useStagger } from '@/components/hooks/useStagger';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { StatCard } from '@/components/StatCard/StatCard';
import {
  buildProjectHealth,
  recentAssignments,
  summarizeRoster,
  type AssignmentStatus,
} from '@features/app/components/Dashboard/dashboardData';
import './Dashboard.scss';

const STATUS_PILL_LABEL: Record<AssignmentStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  closed: 'Closed',
};

type DashboardSource = 'projects' | 'assignments' | 'roster';

/** How the banner names each source that failed to load. */
const SOURCE_LABEL: Record<DashboardSource, string> = {
  projects: 'projects',
  assignments: 'assignments',
  roster: 'the roster',
};

/** "projects", "projects and the roster", "projects, assignments and the roster". */
function joinLabels(labels: string[]): string {
  if (labels.length < 2) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/** A completed dashboard load, and the class and attempt it was made for. */
interface DashboardLoad {
  key: string;
  projects: ApiProject[];
  assignments: ApiAssignment[];
  roster: ApiRosterStudent[];
  /** The sources whose request failed: their lists are empty and must not be read as zero. */
  failed: DashboardSource[];
}

const NO_PROJECTS: ApiProject[] = [];
const NO_ASSIGNMENTS: ApiAssignment[] = [];
const NO_ROSTER: ApiRosterStudent[] = [];
const NO_FAILURES: DashboardSource[] = [];

const Dashboard: React.FC = () => {
  const { selectedClass } = useClass();
  const navigate = useNavigate();
  const { turnInRate, stats: turnInStats } = useClassTurnInStats(selectedClass?.id);

  const classId = selectedClass?.id;
  // "Try again" bumps the attempt, which loads the class again.
  const [attempt, setAttempt] = useState(0);
  const loadKey = classId ? `${classId}#${attempt}` : null;

  // The last completed load, for the class and attempt in its key.
  const [loaded, setLoaded] = useState<DashboardLoad | null>(null);
  const loading = loadKey !== null && loaded?.key !== loadKey;
  const failed = loading ? NO_FAILURES : (loaded?.failed ?? NO_FAILURES);
  const projects = loaded?.projects ?? NO_PROJECTS;
  const assignments = loaded?.assignments ?? NO_ASSIGNMENTS;
  const roster = loaded?.roster ?? NO_ROSTER;
  const projectsFailed = failed.includes('projects');
  const assignmentsFailed = failed.includes('assignments');
  const rosterFailed = failed.includes('roster');

  useEffect(() => {
    if (!classId || !loadKey) return;

    let cancelled = false;

    const load = async () => {
      // Each request settles on its own: one failure leaves the other sources on screen.
      const [projectsRes, assignmentsRes, rosterRes] = await Promise.allSettled([
        api.getProjects(classId),
        api.getAssignments(classId),
        api.getClassRoster(classId),
      ]);
      if (cancelled) return;
      const failedSources: DashboardSource[] = [];
      if (projectsRes.status === 'rejected') failedSources.push('projects');
      if (assignmentsRes.status === 'rejected') failedSources.push('assignments');
      if (rosterRes.status === 'rejected') failedSources.push('roster');
      setLoaded({
        key: loadKey,
        projects: projectsRes.status === 'fulfilled' ? (projectsRes.value.projects ?? []) : [],
        assignments:
          assignmentsRes.status === 'fulfilled' ? (assignmentsRes.value.assignments ?? []) : [],
        roster: rosterRes.status === 'fulfilled' ? (rosterRes.value.students ?? []) : [],
        failed: failedSources,
      });
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [classId, loadKey]);

  const rosterSummary = useMemo(() => summarizeRoster(roster), [roster]);
  const projectHealth = useMemo(() => buildProjectHealth(projects), [projects]);
  const recentRows = useMemo(() => recentAssignments(assignments, 5), [assignments]);

  const studentsRegistered = selectedClass?.enrolled_count ?? 0;
  const activeProjects = projects.length;

  const submitted = turnInStats?.teamsSubmitted.count ?? 0;
  const submittedTotal = turnInStats?.teamsSubmitted.total ?? 0;

  // The rows and cards of a load arrive once; another class or a retry is another load.
  const rowsRef = useRef<HTMLUListElement>(null);
  const healthRef = useRef<HTMLDivElement>(null);
  const settledLoad = !loading && loaded !== null;
  useStagger(rowsRef, settledLoad, { arrivalKey: loaded?.key });
  useStagger(healthRef, settledLoad, { items: '.health-card', arrivalKey: loaded?.key });

  if (!selectedClass) {
    return (
      <div className="dashboard">
        <div className="dashboard__empty">
          <h2>No Class Selected</h2>
          <p>Please select a class from the sidebar to view the dashboard.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <Fold open={failed.length > 0}>
        <EmptyState
          variant="error"
          title={`Couldn't load ${joinLabels(failed.map((source) => SOURCE_LABEL[source]))}.`}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      </Fold>

      <section className="dashboard__metrics" aria-label="Class metrics">
        <StatCard
          label="Registered Students"
          value={studentsRegistered}
          icon={<Users size={16} aria-hidden="true" />}
          accent="primary"
          info={{ body: 'Students registered in GrepThink' }}
          loading={loading}
          onClick={() => navigate('/app/roster')}
        />
        <StatCard
          label="Active Projects"
          value={activeProjects}
          icon={<FolderKanban size={16} aria-hidden="true" />}
          accent="blue"
          failed={projectsFailed}
          loading={loading}
          onClick={() => navigate('/app/projects')}
        />
        <StatCard
          label="Turn-In Rate"
          value={`${turnInRate.rate}%`}
          icon={<FileCheck2 size={16} aria-hidden="true" />}
          accent="primary"
          onClick={() => navigate('/app/modules')}
        />
        <StatCard
          label="Not On Roster"
          value={rosterSummary.notOnRoster}
          icon={<UserX size={16} aria-hidden="true" />}
          accent="amber"
          // The hint comes from the roster that is still loading: a bar holds its line until it arrives.
          // A failed roster leaves the hint to the card's own "Could not load", never "All matched".
          hint={
            loading ? <Skeleton width="70%" height={11} />
            : rosterFailed ? undefined
            : rosterSummary.notOnRoster > 0 ? 'Registered but unmatched' : 'All matched'
          }
          failed={rosterFailed}
          loading={loading}
          onClick={() => navigate('/app/roster')}
        />
      </section>

      <section className="dashboard__content">
        {/* Primary: assignments */}
        <div className="dashboard__card dashboard__card--assignments">
          <div className="dashboard__card-header">
            <span className="dashboard__card-title">
              <ClipboardList size={18} aria-hidden /> Assignments
            </span>
            <button
              type="button"
              className="dashboard__card-link"
              onClick={() => navigate('/app/modules')}
            >
              All modules <ChevronRight size={16} aria-hidden />
            </button>
          </div>
          {loading ? (
            <ul className="dashboard__assignment-list" aria-busy="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <li key={i} className="dashboard__assignment-row">
                  <div className="dashboard__assignment-text">
                    <Skeleton width="55%" height={13} />
                    <Skeleton width="35%" height={11} />
                  </div>
                  <div className="dashboard__assignment-end">
                    <Skeleton width={64} height={20} radius={20} />
                  </div>
                </li>
              ))}
            </ul>
          ) : assignmentsFailed ? (
            <p className="dashboard__card-empty">Couldn&apos;t load assignments.</p>
          ) : recentRows.length === 0 ? (
            <p className="dashboard__card-empty">No assignments yet.</p>
          ) : (
            <ul ref={rowsRef} className="dashboard__assignment-list">
              {recentRows.map((a) => {
                const isTsr =
                  a.assignmentType !== 'interest_form' && a.assignmentType !== 'feedback';
                const canViewTsr = isTsr && a.hasTsrResponses;
                const isFeedback = a.assignmentType === 'feedback';
                const canViewFeedback = isFeedback && a.hasFeedbackResponses;
                const canView = canViewTsr || canViewFeedback;

                const handleTitleClick = () => {
                  if (canViewTsr) {
                    navigate(`/app/modules/tsr/${a.id}`, {
                      state: { assignmentName: a.title },
                    });
                  } else if (canViewFeedback) {
                    navigate(`/app/modules/feedback/${a.id}`, {
                      state: { assignmentName: a.title },
                    });
                  }
                };

                return (
                  <li key={a.id} className="dashboard__assignment-row">
                    <div className="dashboard__assignment-text">
                      {canView ? (
                        <button
                          type="button"
                          className="dashboard__assignment-title-link"
                          onClick={handleTitleClick}
                        >
                          {a.title}
                        </button>
                      ) : (
                        <span className="dashboard__assignment-title">{a.title}</span>
                      )}
                      <span className="dashboard__assignment-due">Due {a.dueLabel}</span>
                    </div>
                    <div className="dashboard__assignment-end">
                      {a.total > 0 && (
                        <span className="dashboard__assignment-count">
                          {a.submitted}/{a.total}
                        </span>
                      )}
                      <span className={`dashboard__pill dashboard__pill--${a.status}`}>
                        {STATUS_PILL_LABEL[a.status]}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Aside: TSR summary + project health */}
        <div className="dashboard__aside">
          <div className="dashboard__card">
            <div className="dashboard__card-header">
              <span className="dashboard__card-title">
                <FileCheck2 size={18} aria-hidden /> TSR Summary
              </span>
              <button
                type="button"
                className="dashboard__card-link"
                onClick={() => navigate('/app/modules')}
              >
                View <ChevronRight size={16} aria-hidden />
              </button>
            </div>
            <div className="dashboard__tsr">
              <span className="dashboard__tsr-num">
                {submitted}
                <span className="dashboard__tsr-total">/{submittedTotal}</span>
              </span>
              <span className="dashboard__tsr-label">teams complete</span>
            </div>
            {/* The count above says it. */}
            <ProgressBar decorative value={submitted} max={submittedTotal} />
            <div className="dashboard__tsr-meta">
              <span className="dashboard__tsr-current">{turnInRate.currentAssignment}</span>
              <span className="dashboard__tsr-due">Due {turnInRate.dueDate}</span>
            </div>
          </div>

          <div className="dashboard__card dashboard__card--health">
            <div className="dashboard__card-header">
              <span className="dashboard__card-title">
                <FolderKanban size={18} aria-hidden /> Project Health
              </span>
              <button
                type="button"
                className="dashboard__card-link"
                onClick={() => navigate('/app/projects')}
              >
                View all <ChevronRight size={16} aria-hidden />
              </button>
            </div>
            {loading ? (
              <div className="dashboard__health-skeleton" aria-busy="true">
                {Array.from({ length: 2 }).map((_, i) => (
                  <Skeleton key={i} height={96} radius={8} />
                ))}
              </div>
            ) : projectsFailed ? (
              <p className="dashboard__card-empty">Couldn&apos;t load project health.</p>
            ) : projectHealth.length === 0 ? (
              <p className="dashboard__card-empty">
                Sentiment appears once teams submit status reports.
              </p>
            ) : (
              <div ref={healthRef} className="dashboard__health-scroll">
                <ProjectHealth
                  projects={projectHealth}
                  onDetails={() => navigate('/app/projects')}
                />
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Dashboard;
