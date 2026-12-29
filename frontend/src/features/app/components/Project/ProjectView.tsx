import React, { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Check,
  ChevronDown,
  Code,
  Database,
  LogOut,
  MonitorCog,
  MonitorSmartphone,
  SquarePen,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import './ProjectView.scss';
import { useAuth } from '@/lib/auth';
import { useClass, useClassRole } from '@/lib/classContext';
import MarkdownText from '@/components/Markdown/MarkdownText';
import { Menu, MenuItem } from '@/components/Menu/Menu';
import { Popover } from '@/components/Popover/Popover';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { Avatar } from '@/components/Avatar/Avatar';
import { AVATAR_PX } from '@/components/Avatar/avatarHelpers';
import ProjectMembersPopover from './ProjectMembersPopover';
import SprintProgressCard from './SprintProgressCard';
import type { ProjectMember } from './projectMembers';
import RequestModal from './RequestModal';
import MemberManagerModal from './MemberManagerModal';
import EditProjectModal, { type EditProjectTab } from '../EditProject/EditProjectModal';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { TeamMeetingsList } from '../TeamMeetings/TeamMeetingsList';
import { toProjectMeetingPayload, toTeamMeeting } from '../TeamMeetings/teamMeetingRows';
import { showTeamMeetingsCard, type TeamMeeting, type TeamMeetingPayload } from '../TeamMeetings/teamMeetingsModel';
import type { SchedulePerson } from '@features/schedule/scheduleModel';
import { api } from '@/lib/api';
import type { ApiProject, ApiProjectMember, ApiProjectTA } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { useSchoolTimezone } from '@/lib/institutions';
import { canUnseatProductOwner, getMemberCopyEmail } from '@/features/app/utils/memberUtils';

// The team's chat card, for its members: a chunk of its own, loaded when one opens the page.
const ChatCard = lazy(() => import('@features/chat/ChatCard'));
const ReviewGuideCard = lazy(() => import('@features/forms/components/review/ReviewGuideCard'));
/** The chat card's place until it knows whether there is one, so the card under it stays where it is. */
const CHAT_SPACE = <div className="project-view__chat-space" aria-hidden="true" />;

/** What the button of someone who is not on the team can say. Together they hold its width. */
const JOIN_LABEL = <><UserPlus size={18} />Request to Join</>;
const REQUESTED_LABEL = <><Check size={18} />Requested</>;
const UNSEND_LABEL = <><X size={18} />Unsend</>;
const CANCELLING_LABEL = 'Cancelling…';
const REQUEST_LABELS = [JOIN_LABEL, REQUESTED_LABEL, UNSEND_LABEL, CANCELLING_LABEL];

/** Stacks skeleton rows with the cards' inner rhythm. */
const SKELETON_STACK: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 'var(--gt-space-sm)' };

/**
 * Loading placeholder for the project page. It uses the page's own cards and class names, so the
 * skeleton and the loaded page share their geometry.
 */
export const ProjectViewSkeleton: React.FC = () => (
  <div className="project-view" aria-busy="true">
    <div className="project-view__card project-view__header">
      <div className="project-view__header-content">
        <div className="project-view__header-left">
          <div className="project-view__identity">
            <Skeleton width={AVATAR_PX.xl} height={AVATAR_PX.xl} radius="var(--gt-radius-sm)" />
            <div className="project-view__identity-text">
              <div className="project-view__title">
                <Skeleton width={260} height={28} />
              </div>
              <div className="project-view__class-name">
                <Skeleton width={120} height={14} />
              </div>
              <div className="project-view__stats">
                <Skeleton width={110} height={20} />
              </div>
            </div>
          </div>
          <div className="project-view__divider" />
          <div className="project-view__skills-list">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} width={70} height={24} />
            ))}
          </div>
        </div>
      </div>
    </div>
    <div className="project-view__content">
      <div className="project-view__card project-view__description" style={SKELETON_STACK}>
        <Skeleton width="90%" height={14} />
        <Skeleton width="80%" height={14} />
        <Skeleton width="95%" height={14} />
        <Skeleton width="60%" height={14} />
      </div>
      <div className="project-view__aside">
        <div className="project-view__card" style={SKELETON_STACK}>
          <Skeleton width={120} height={18} />
          <Skeleton width={180} height={14} />
          <div style={{ display: 'flex', gap: 'var(--gt-space-sm)' }}>
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} width={56} height={40} />
            ))}
          </div>
        </div>
      </div>
    </div>
  </div>
);

/** Roles that can manage the project (add/drop members, edit project). */
const MANAGER_ROLES = ['owner', 'admin', 'product owner'] as const;

/** How the team's meetings loaded. 'forbidden' is a viewer outside the team, who gets no card. */
type MeetingsStatus = 'loading' | 'ready' | 'error' | 'forbidden';

/** The answer to one load: which project and attempt it belongs to, so an older one reads as loading. */
interface MeetingsLoad {
  projectId: string;
  attempt: number;
  status: Exclude<MeetingsStatus, 'loading'>;
  meetings: TeamMeeting[];
  canManage: boolean;
}

/**
 * The team's meetings, one set for both of the page's views of them: the card and the Edit Project
 * Meetings tab, where the Product Owner adds, edits and deletes. Each change updates the set in place.
 */
function useTeamMeetings(projectId: string | undefined) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<MeetingsLoad | null>(null);
  useEffect(() => {
    if (!projectId) return undefined;
    let cancelled = false;
    // A promise chain: react-hooks/set-state-in-effect accepts setState in its callbacks.
    api.getProjectMeetings(projectId).then(
      (res) => {
        if (cancelled) return;
        setLoad({ projectId, attempt, status: 'ready', meetings: res.meetings.map(toTeamMeeting), canManage: res.can_manage });
      },
      (err: unknown) => {
        if (cancelled) return;
        const status = err instanceof ApiError && err.status === 403 ? 'forbidden' : 'error';
        setLoad({ projectId, attempt, status, meetings: [], canManage: false });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projectId, attempt]);

  const current = load && load.projectId === projectId && load.attempt === attempt ? load : null;
  const status: MeetingsStatus = current?.status ?? 'loading';
  const edit = (change: (meetings: TeamMeeting[]) => TeamMeeting[]) =>
    setLoad((prev) => (prev ? { ...prev, meetings: change(prev.meetings) } : prev));

  return {
    status,
    meetings: current?.meetings ?? [],
    canManage: current?.canManage ?? false,
    retry: () => setAttempt((n) => n + 1),
    /** Resolves with the new meeting, so the Meetings tab can put focus on its row. */
    create: async (value: TeamMeetingPayload) => {
      if (!projectId) return undefined;
      const meeting = toTeamMeeting(await api.createProjectMeeting(projectId, toProjectMeetingPayload(value)));
      edit((meetings) => [...meetings, meeting]);
      return meeting;
    },
    update: async (meetingId: string, value: TeamMeetingPayload) => {
      if (!projectId) return;
      const row = await api.updateProjectMeeting(projectId, meetingId, toProjectMeetingPayload(value));
      edit((meetings) => meetings.map((m) => (m.id === meetingId ? toTeamMeeting(row) : m)));
    },
    remove: async (meetingId: string) => {
      if (!projectId) return;
      await api.deleteProjectMeeting(projectId, meetingId);
      edit((meetings) => meetings.filter((m) => m.id !== meetingId));
    },
  };
}

/** "3 spots available", "1 spot available", or "Team full" once nobody else fits. */
function spotsText(spots: number): string {
  if (spots <= 0) return 'Team full';
  return spots === 1 ? '1 spot available' : `${spots} spots available`;
}

function getRoleIcon(roleId: string) {
  switch (roleId) {
    case 'designer':
      return <Brush size={18} />;
    case 'frontend':
      return <MonitorSmartphone size={18} />;
    case 'backend':
      return <MonitorCog size={18} />;
    case 'database':
      return <Database size={18} />;
    default:
      return <Code size={18} />;
  }
}

function getRoleLabel(roleId: string) {
  switch (roleId) {
    case 'designer':
      return 'Designer';
    case 'frontend':
      return 'Frontend Developer';
    case 'backend':
      return 'Backend Engineer';
    case 'database':
      return 'Database';
    default:
      return roleId;
  }
}

/** The project page's reads that failed: true for each one that did. */
export interface ProjectLoadFailures {
  /** A reload of the project after a change (a failed first load is the parent's error page). */
  project?: boolean;
  members?: boolean;
  tas?: boolean;
}

/** The alert's title for the reads that failed, or null when none did. */
function loadFailureTitle({ project, members, tas }: ProjectLoadFailures = {}): string | null {
  if (members && tas) return 'Couldn’t load the team’s members and TAs';
  if (members) return 'Couldn’t load the team’s members';
  if (tas) return 'Couldn’t load the team’s TAs';
  if (project) return 'Couldn’t refresh the project';
  return null;
}

interface ProjectViewProps {
  projectId?: string;
  projectTitle: string;
  /** The logo the Create Project preview shows, before there is a `project` to hold it. */
  logoUrl?: string | null;
  teamSize?: string;
  /** The project's class, shown under the title when known. */
  className?: string;
  descriptionMarkdown: string;
  skills: string[];
  selectedRoles: string[];
  /** The team as the header's members panel lists it. */
  members?: ProjectMember[];
  /** TAs assigned to oversee this project; the members panel lists them apart from the team. */
  tas?: ApiProjectTA[];
  /** Current user's role on this project (from API). Enables owner/admin to see management buttons. */
  userRoleOnProject?: string | null;
  /** Required for Team Management modal (Add/Drop Members). */
  classId?: string;
  /** Full project from API (for team_size, etc.). Required when classId is set. */
  project?: ApiProject | null;
  /** Raw project members from API. Required when classId is set. */
  projectMembers?: ApiProjectMember[];
  /** Called after member/request changes so parent can refetch. The promise settles once it has. */
  onMembersChange?: () => void | Promise<unknown>;
  /**
   * The reads that failed in the parent's latest load: the members, the TAs, or a reload of the
   * project itself. The page says so, with a Try again that calls `onRetryLoad`, and shows no
   * member list in place of one it does not have.
   */
  loadFailures?: ProjectLoadFailures;
  onRetryLoad?: () => void;
  /** Called after the project is successfully deleted so the parent can navigate away. */
  onDelete?: () => void;
  /**
   * Called when the current user (student) leaves the project. A rejection stays on the page as an
   * alert with its reason.
   */
  onLeave?: () => Promise<void> | void;
  /** request_id of the current user's pending join request, if any. */
  pendingRequestId?: string | null;
  /** Called after a join request is successfully sent, with its request_id. */
  onRequestSent?: (requestId: string) => void;
  /** Called after the pending join request is cancelled. */
  onRequestCancelled?: () => void;
}

const ProjectView: React.FC<ProjectViewProps> = ({
  projectId,
  projectTitle,
  logoUrl,
  teamSize: teamSizeInput = '',
  className = '',
  descriptionMarkdown,
  skills,
  selectedRoles,
  members = [],
  tas = [],
  userRoleOnProject,
  classId,
  project,
  projectMembers = [],
  onMembersChange,
  loadFailures,
  onRetryLoad,
  onDelete,
  onLeave,
  pendingRequestId = null,
  onRequestSent,
  onRequestCancelled,
}) => {
  const { user } = useAuth();
  const { selectedClass, classes } = useClass();
  const rolesId = useId();
  const meetingsId = useId();
  // Your role in the project's class. The Create Project preview has no class yet: the project
  // goes to the selected class.
  const classRole = useClassRole(classId ?? selectedClass?.id);
  const isInstructor = classRole === 'instructor';
  const canManageProject =
    isInstructor ||
    (userRoleOnProject != null && MANAGER_ROLES.includes(userRoleOnProject as (typeof MANAGER_ROLES)[number]));
  // A failed members read is no team: the page shows no member list, count or spots for it.
  const membersUnavailable = Boolean(loadFailures?.members);
  const loadFailureMessage = loadFailureTitle(loadFailures);
  // The creator of a project nobody is left in may delete it (they left the team or moved to
  // another one); the backend also requires that they are still enrolled in the class. An empty
  // list from a failed read is not an empty team.
  const canDeleteEmptyProject =
    !canManageProject &&
    !membersUnavailable &&
    Boolean(projectId && project && user?.id) &&
    project?.created_by === user?.id &&
    projectMembers.length === 0;
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  // Why the last deletion was refused, shown in the confirm dialog.
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [requestedHovered, setRequestedHovered] = useState(false);
  const [cancellingRequest, setCancellingRequest] = useState(false);
  // Pointing at a pending request offers to unsend it.
  const unsending = Boolean(pendingRequestId) && requestedHovered;
  const [memberManagerOpen, setMemberManagerOpen] = useState(false);
  // Why "Leave project" was refused, until it is dismissed or asked again.
  const [leaveError, setLeaveError] = useState<string | null>(null);
  /** The tab Edit Project is open on; null while it is closed. */
  const [editProjectTab, setEditProjectTab] = useState<EditProjectTab | null>(null);
  const [joinedOpen, setJoinedOpen] = useState(false);
  const joinedButtonRef = useRef<HTMLButtonElement>(null);

  // Esc, a click outside and "Leave project" all close the Joined menu here. Focus on its item
  // would go down with it, so it goes back to the Joined button, without scrolling: after a click
  // outside, the browser then moves it to whatever was clicked. Stable, so Popover keeps its listeners.
  const closeJoined = useCallback(() => {
    if (document.activeElement?.closest('.project-view__joined-menu')) {
      joinedButtonRef.current?.focus({ preventScroll: true });
    }
    setJoinedOpen(false);
  }, []);

  // What the members panel's "Copy all emails" writes: each member's roster (edu) email first.
  const copyEmails = useMemo(
    () => projectMembers.map(getMemberCopyEmail).filter((email): email is string => Boolean(email)),
    [projectMembers],
  );

  // The class instructor and class TAs may manage project admins.
  const canManageAdmins = Boolean(classId) && (classRole === 'instructor' || classRole === 'ta');

  // The chat card, and the way to "How you'll be reviewed", are for the team's own members (a row in the member list, whatever its role):
  // the API answers anyone else, class staff included, with a 403.
  const viewerIsMember = Boolean(user?.id) && projectMembers.some((m) => m.user_id === user?.id);

  // Team meetings: every member reads them, only the team's Product Owner changes them. Times show on
  // the viewer's clock, with the school's zone (its institution's) for campus time.
  const viewerIsProductOwner = userRoleOnProject === 'product owner';
  const teamMeetings = useTeamMeetings(projectId);
  const meetingsStatus = teamMeetings.status === 'forbidden' ? null : teamMeetings.status;
  const canManageMeetings = viewerIsProductOwner && teamMeetings.canManage;
  const projectClass = classId ? classes.find((c) => c.id === classId) : selectedClass;
  const schoolZone = useSchoolTimezone(projectClass?.institution?.id);
  // Members see the card once a meeting exists; the Product Owner sees it empty too, to add one.
  const showMeetingsCard =
    Boolean(projectId) &&
    meetingsStatus !== null &&
    showTeamMeetingsCard(teamMeetings.meetings, { canManage: canManageMeetings, status: meetingsStatus });
  // Each row's organizer face: the team's members by id.
  const meetingPeople = Object.fromEntries(
    members
      .filter((m): m is ProjectMember & { id: string } => Boolean(m.id))
      .map((m): [string, SchedulePerson] => [m.id, { id: m.id, name: m.displayName, avatarUrl: m.imageUrl, you: m.id === user?.id }]),
  );

  const handleCancelRequest = useCallback(async () => {
    if (!pendingRequestId || cancellingRequest) return;
    setCancellingRequest(true);
    try {
      await api.cancelJoinRequest(pendingRequestId);
      onRequestCancelled?.();
    } catch {
      // stay in requested state on failure
    } finally {
      setCancellingRequest(false);
      setRequestedHovered(false);
    }
  }, [pendingRequestId, cancellingRequest, onRequestCancelled]);

  const handleLeave = async () => {
    setLeaveError(null);
    try {
      await onLeave?.();
    } catch (err) {
      setLeaveError(err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.');
    }
  };

  // The confirm dialog is busy while this runs; a refusal stays in it, with the API's reason.
  const handleDeleteEmptyProject = async () => {
    if (!projectId) return;
    setDeleteError(null);
    try {
      await api.deleteProject(projectId);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete project');
      return;
    }
    setConfirmDeleteOpen(false);
    onDelete?.();
  };

  const displayTitle = projectTitle.trim() ? projectTitle : 'Project Title';
  const totalMembers = parseInt(teamSizeInput.trim(), 10);
  const hasValidTeamSize = !isNaN(totalMembers) && totalMembers >= 1;
  const spotsAvailable = hasValidTeamSize ? totalMembers - members.length : null;
  // The sprint card needs a project and the roles card a role. The Create Project preview starts
  // with neither, and then the description takes the whole row.
  const hasAside = Boolean(projectId) || selectedRoles.length > 0;

  return (
    <div className="project-view">
      {leaveError && (
        <Alert tone="error" title="Couldn’t leave the project" onDismiss={() => setLeaveError(null)}>
          {leaveError}
        </Alert>
      )}
      {loadFailureMessage && (
        <Alert
          tone="error"
          title={loadFailureMessage}
          actions={
            onRetryLoad && (
              <Button size="sm" variant="outline" onClick={onRetryLoad}>
                Try again
              </Button>
            )
          }
        />
      )}
      <header className="project-view__card project-view__header">
        <div className="project-view__header-content">
          <div className="project-view__header-left">
            {/* The project's logo, or its initials when it has none (or the image fails to load). */}
            <div className="project-view__identity">
              <Avatar name={displayTitle} src={project?.image_url || logoUrl || undefined} size="xl" square decorative />
              <div className="project-view__identity-text">
                <h1 className="project-view__title">{displayTitle}</h1>
                {className && <p className="project-view__class-name">{className}</p>}
                <div className="project-view__stats">
                  {!membersUnavailable && (
                    <ProjectMembersPopover
                      members={members}
                      tas={tas}
                      teamSize={hasValidTeamSize ? totalMembers : null}
                      copyEmails={copyEmails}
                      currentUserId={user?.id}
                    />
                  )}
                  {!membersUnavailable && spotsAvailable !== null && (
                    <span className="project-view__stat">{spotsText(spotsAvailable)}</span>
                  )}
                </div>
              </div>
            </div>
            {skills.length > 0 && (
              <>
                <div className="project-view__divider" />
                <div className="project-view__looking-for">
                  <Code size={16} aria-hidden="true" />
                  <span>Looking for:</span>
                  <div className="project-view__skills-list">
                    {skills.map((skill) => (
                      <span key={skill} className="project-view__skill-tag">
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
          {/* The Create Project preview has no project yet, so nothing to join or manage. */}
          {projectId && (
            <div className="project-view__header-right">
              {canManageProject ? (
                <div className="project-view__instructor-actions">
                  <button
                    type="button"
                    className="project-view__request-button"
                    onClick={() => projectId && project && classId && setMemberManagerOpen(true)}
                    // Team Management lists the members it is given: none to give after a failed read.
                    disabled={!projectId || !project || !classId || membersUnavailable}
                  >
                    <UserPlus size={18} />
                    Add/Drop Members
                  </button>
                  <button
                    type="button"
                    className="project-view__request-button"
                    onClick={() => projectId && project && setEditProjectTab('details')}
                    disabled={!projectId || !project}
                  >
                    <SquarePen size={18} />
                    Edit Project/Roles
                  </button>
                </div>
              ) : canManageAdmins ? (
                <button
                  type="button"
                  className="project-view__request-button"
                  onClick={() => projectId && project && setEditProjectTab('details')}
                  disabled={!projectId || !project}
                >
                  <SquarePen size={18} />
                  Manage Admins
                </button>
              ) : userRoleOnProject != null && userRoleOnProject !== '' ? (
                <Popover
                  open={joinedOpen}
                  onClose={closeJoined}
                  align="end"
                  padded={false}
                  anchor={
                    <button
                      ref={joinedButtonRef}
                      type="button"
                      className="project-view__request-button project-view__joined-btn"
                      aria-haspopup="menu"
                      aria-expanded={joinedOpen}
                      onClick={() => setJoinedOpen((o) => !o)}
                    >
                      <Users size={18} />
                      Joined
                      <ChevronDown size={16} />
                    </button>
                  }
                >
                  <Menu
                    ariaLabel="Project membership"
                    autoFocus
                    onClose={closeJoined}
                    className="project-view__joined-menu"
                  >
                    <MenuItem
                      destructive
                      icon={<LogOut size={15} aria-hidden="true" />}
                      onSelect={() => {
                        closeJoined();
                        void handleLeave();
                      }}
                    >
                      Leave project
                    </MenuItem>
                  </Menu>
                </Popover>
              ) : (
                <div className="project-view__instructor-actions">
                  {/* One button before and after a request, so the focus on it stays. */}
                  <button
                    type="button"
                    className={[
                      'project-view__request-button',
                      pendingRequestId ? 'project-view__request-button--requested' : '',
                      unsending ? 'project-view__request-button--unsend' : '',
                    ].filter(Boolean).join(' ')}
                    aria-disabled={cancellingRequest || undefined}
                    onMouseEnter={() => setRequestedHovered(true)}
                    onMouseLeave={() => setRequestedHovered(false)}
                    onClick={() => {
                      if (pendingRequestId) void handleCancelRequest();
                      else setRequestModalOpen(true);
                    }}
                  >
                    {/* Hovered and busy are the same label's own words, which change at once. */}
                    <SwapLabel name={pendingRequestId ? 'requested' : 'join'} widest={REQUEST_LABELS}>
                      {!pendingRequestId
                        ? JOIN_LABEL
                        : cancellingRequest
                          ? CANCELLING_LABEL
                          : unsending
                            ? UNSEND_LABEL
                            : REQUESTED_LABEL}
                    </SwapLabel>
                  </button>
                  {!pendingRequestId && canDeleteEmptyProject && (
                    <button
                      type="button"
                      className="project-view__request-button project-view__request-button--danger"
                      onClick={() => {
                        setDeleteError(null);
                        setConfirmDeleteOpen(true);
                      }}
                    >
                      <Trash2 size={18} />
                      Delete Project
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <div className={`project-view__content${hasAside ? '' : ' project-view__content--single'}`}>
        <section className="project-view__card project-view__description" aria-label="Project description">
          {descriptionMarkdown.trim() ? (
            <MarkdownText variant="document">{descriptionMarkdown}</MarkdownText>
          ) : (
            <p className="project-view__muted">No description yet.</p>
          )}
        </section>

        {hasAside && (
          <div className="project-view__aside">
            {projectId && <SprintProgressCard key={projectId} projectId={projectId} projectName={displayTitle} />}
            <Fold key={`meetings-${projectId}`} open={showMeetingsCard}>
              {meetingsStatus && (
                <section className="project-view__card" aria-labelledby={meetingsId}>
                  <div className="project-view__card-head">
                    <h3 id={meetingsId} className="project-view__section-title">
                      Team meetings
                    </h3>
                    {canManageMeetings && meetingsStatus === 'ready' && teamMeetings.meetings.length > 0 && (
                      <button type="button" className="gt-tm__link" onClick={() => setEditProjectTab('meetings')}>
                        Manage
                      </button>
                    )}
                  </div>
                  <TeamMeetingsList
                    variant="card"
                    meetings={teamMeetings.meetings}
                    status={meetingsStatus}
                    schoolZone={schoolZone}
                    canManage={canManageMeetings}
                    teamName={displayTitle}
                    people={meetingPeople}
                    // The team page lists every upcoming meeting: a "+n more" link would go to Home's
                    // schedule, which shows only the week from today, so later meetings would be nowhere.
                    maxUpcoming={Infinity}
                    onManage={() => setEditProjectTab('meetings')}
                    onRetry={teamMeetings.retry}
                  />
                </section>
              )}
            </Fold>
            {projectId && viewerIsMember && (
              // A card that fails to load leaves the page as it is.
              <ErrorBoundary fallback={null} resetKey={projectId}>
                <Suspense fallback={CHAT_SPACE}>
                  <ChatCard key={projectId} projectId={projectId} placeholder={CHAT_SPACE} />
                </Suspense>
              </ErrorBoundary>
            )}
            {projectId && classId && viewerIsMember && (
              <ErrorBoundary fallback={null} resetKey={projectId}>
                <Suspense fallback={null}>
                  <ReviewGuideCard classId={classId} />
                </Suspense>
              </ErrorBoundary>
            )}
            {selectedRoles.length > 0 && (
              <section className="project-view__card project-view__roles" aria-labelledby={rolesId}>
                <h3 id={rolesId} className="project-view__section-title">
                  Roles needed
                </h3>
                <ul className="project-view__roles-list">
                  {selectedRoles.map((roleId) => (
                    <li key={roleId} className="project-view__role-item">
                      <span className="project-view__role-icon-wrap">{getRoleIcon(roleId)}</span>
                      <span className="project-view__role-label">{getRoleLabel(roleId)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>

      {projectId && (
        <RequestModal
          isOpen={requestModalOpen}
          projectId={projectId}
          onClose={() => setRequestModalOpen(false)}
          onSuccess={(requestId) => {
            onRequestSent?.(requestId);
          }}
        />
      )}
      {projectId && project && classId && (
        <MemberManagerModal
          isOpen={memberManagerOpen}
          onClose={() => setMemberManagerOpen(false)}
          projectId={projectId}
          classId={classId}
          project={project}
          initialMembers={projectMembers}
          onMembersChange={onMembersChange}
        />
      )}
      {projectId && project && (
        <EditProjectModal
          isOpen={editProjectTab !== null}
          initialTab={editProjectTab ?? undefined}
          onClose={() => setEditProjectTab(null)}
          project={project}
          projectMembers={projectMembers}
          canManageAdmins={canManageAdmins}
          canEditProjectDetails={canManageProject}
          canChangeProductOwner={canUnseatProductOwner(isInstructor, userRoleOnProject)}
          viewerIsProductOwner={viewerIsProductOwner}
          meetingsList={{
            meetings: teamMeetings.meetings,
            status: meetingsStatus ?? 'error',
            schoolZone,
            onCreate: teamMeetings.create,
            onUpdate: teamMeetings.update,
            onDelete: teamMeetings.remove,
            onRetry: teamMeetings.retry,
          }}
          onProjectChange={onMembersChange}
          onDelete={onDelete}
        />
      )}
      {canDeleteEmptyProject && (
        <ConfirmDialog
          open={confirmDeleteOpen}
          destructive
          title="Delete project?"
          message={`Nobody is left in "${project?.name ?? projectTitle}". Deleting it removes the project for good; this cannot be undone.`}
          confirmLabel="Delete"
          busyLabel="Deleting…"
          error={deleteError}
          onCancel={() => setConfirmDeleteOpen(false)}
          onConfirm={handleDeleteEmptyProject}
        />
      )}
    </div>
  );
};

export default ProjectView;
