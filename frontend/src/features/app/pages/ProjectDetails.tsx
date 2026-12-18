import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import type { ApiProject, ApiProjectMember, ApiProjectTA } from '@/lib/api';
import { useClass, useClassRole } from '@/lib/classContext';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/lib/previewContext';
import { projectRoleLabel } from '@/features/app/utils/memberUtils';
import ProjectView, {
  ProjectViewSkeleton,
  type ProjectLoadFailures,
} from '@features/app/components/Project/ProjectView';
import './ProjectDetails.scss';

/** The team's members and TAs, each null when its read failed (the page says so, not "nobody"). */
function loadTeam(projectId: string): Promise<[ApiProjectMember[] | null, ApiProjectTA[] | null]> {
  return Promise.all([
    api.getProjectMembers(projectId).then(
      (res) => res.members ?? [],
      () => null,
    ),
    api.getProjectTAs(projectId).then(
      (res) => res.tas ?? [],
      () => null,
    ),
  ]);
}

const ProjectDetails: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const { selectedClass, classes } = useClass();
  const { user } = useAuth();
  const { isPreviewing, enterPreview } = usePreview();
  const location = useLocation();
  const navigate = useNavigate();

  // "Preview as a member of this project" navigates here with a one-shot flag
  // (rather than entering preview on the instructor Projects page, which would
  // bounce to Home). Now that we're on the shared detail route, flip into
  // preview, then strip the flag so exiting preview here doesn't re-trigger it.
  useEffect(() => {
    const state = location.state as { previewAsMember?: boolean } | null;
    if (state?.previewAsMember && projectId && !isPreviewing) {
      enterPreview(projectId);
      const { previewAsMember: _consumed, ...rest } = state;
      navigate(location.pathname, { state: rest, replace: true });
    }
  }, [location.state, location.pathname, projectId, isPreviewing, enterPreview, navigate]);
  const [project, setProject] = useState<ApiProject | null>(null);
  const [members, setMembers] = useState<ApiProjectMember[]>([]);
  const [tas, setTas] = useState<ApiProjectTA[]>([]);
  /** The reads that failed in the latest load; the page says so above the project. */
  const [loadFailures, setLoadFailures] = useState<ProjectLoadFailures>({});
  /** How the latest load finished, and which project it was for. */
  const [loadStatus, setLoadStatus] = useState<{ projectId: string; error: string | null } | null>(null);
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null);
  // Your role in the project's class (the selected class until the project loads).
  const classRole = useClassRole(project?.class_id ?? selectedClass?.id);

  useEffect(() => {
    if (!projectId) return;

    let isMounted = true;

    const fetchData = async () => {
      let error: string | null = null;
      try {
        const [projectRes, [membersRes, tasRes]] = await Promise.all([api.getProject(projectId), loadTeam(projectId)]);
        if (!isMounted) return;
        setProject(projectRes.project);
        setMembers(membersRes ?? []);
        setTas(tasRes ?? []);
        setLoadFailures({ members: membersRes === null, tas: tasRes === null });

        const classId = projectRes.project.class_id;
        if (classId) {
          const requestsRes = await api.getMyJoinRequests(classId).catch(() => ({ requests: [] }));
          if (isMounted) {
            const pending = requestsRes.requests.find(
              (r) => r.project_id === projectId && r.status === 'pending'
            );
            setPendingRequestId(pending?.request_id ?? null);
          }
        }
      } catch (err) {
        error = err instanceof Error ? err.message : 'Failed to load project';
      }
      if (isMounted) setLoadStatus({ projectId, error });
    };

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [projectId]);

  // Sync project name into location state so the header breadcrumb shows it (students and direct/refresh nav)
  useEffect(() => {
    if (!project || !location.pathname) return;
    const state = location.state as { projectName?: string } | null;
    if (state?.projectName === project.name) return;
    navigate(location.pathname, {
      state: { ...state, projectName: project.name },
      replace: true,
    });
  }, [project, location.pathname, location.state, navigate]);

  // A refused leave rejects: ProjectView keeps the page and shows why.
  const handleLeaveProject = useCallback(async () => {
    if (!projectId || !user) return;
    await api.removeProjectMember(projectId, user.id);
    navigate('/app/browse-projects');
  }, [projectId, user, navigate]);

  // After a change, and from the page's Try again. A failed project read keeps the project shown
  // and the page says the refresh failed; a failed members or TAs read leaves its list empty, and
  // the page says that read failed (ProjectView hides the member list then).
  const refreshProjectAndMembers = useCallback(async () => {
    if (!projectId) return;
    const [projectRes, [membersRes, tasRes]] = await Promise.all([
      api.getProject(projectId).catch(() => null),
      loadTeam(projectId),
    ]);
    if (projectRes) setProject(projectRes.project);
    setMembers(membersRes ?? []);
    setTas(tasRes ?? []);
    setLoadFailures({ project: projectRes === null, members: membersRes === null, tas: tasRes === null });
  }, [projectId]);

  // Until the load for this project settles, show the skeleton.
  const loading = Boolean(projectId) && loadStatus?.projectId !== projectId;
  const error = projectId ? (loadStatus?.error ?? null) : 'Missing project ID';

  // The header's actions follow your class role, so wait for the classes too.
  if (loading || classRole === undefined) {
    return (
      <div className="project-details">
        <ProjectViewSkeleton />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="project-details">
        <div className="project-details__empty">
          <h2>Unable to load project</h2>
          {error && <p>{error}</p>}
        </div>
      </div>
    );
  }

  // Only the project's own class: any other class name here would be wrong.
  const className = classes.find((c) => c.id === project.class_id)?.name ?? '';
  const teamSize =
    typeof project.team_size === 'number' && Number.isFinite(project.team_size)
      ? String(project.team_size)
      : undefined;
  const descriptionMarkdown = project.description ?? '';
  const skills = project.skills ?? [];
  const selectedRoles = project.looking_for_roles ?? [];

  const teamMembers = members.map((m) => ({
    id: m.user_id,
    displayName: [m.first_name, m.last_name].filter(Boolean).join(' ') || m.email || 'Unknown',
    roleLabel: projectRoleLabel(m.project_role),
    email: m.email,
    githubUrl: m.github ? `https://github.com/${m.github}` : undefined,
    linkedInUrl: m.linkedin ? `https://linkedin.com/in/${m.linkedin}` : undefined,
    imageUrl: m.image_url ?? undefined,
  }));

  return (
    <div className="project-details">
      <ProjectView
        projectId={project.id}
        projectTitle={project.name}
        teamSize={teamSize}
        className={className}
        descriptionMarkdown={descriptionMarkdown}
        skills={skills}
        selectedRoles={selectedRoles}
        members={teamMembers}
        tas={tas}
        userRoleOnProject={project.user_role}
        classId={project.class_id}
        project={project}
        projectMembers={members}
        onMembersChange={refreshProjectAndMembers}
        loadFailures={loadFailures}
        onRetryLoad={refreshProjectAndMembers}
        onLeave={handleLeaveProject}
        onDelete={() => navigate(classRole === 'instructor' ? '/app/projects' : '/app/browse-projects')}
        pendingRequestId={pendingRequestId}
        onRequestSent={(id) => setPendingRequestId(id)}
        onRequestCancelled={() => setPendingRequestId(null)}
      />
    </div>
  );
};

export default ProjectDetails;

