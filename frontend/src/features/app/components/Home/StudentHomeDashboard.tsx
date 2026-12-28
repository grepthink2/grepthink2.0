import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useLocation } from 'react-router-dom';
import { Clock, X } from 'lucide-react';
import { useClass } from '@/lib/classContext';
import { useUser } from '@/lib/auth';
import { useSchoolTimezone } from '@/lib/institutions';
import { usePreview } from '@/lib/previewContext';
import { api } from '@/lib/api';
import { lazyModal } from '@/lib/lazyModal';
import {
  avatarBgFromEmail,
  displayNameFromEmail,
  formatAwaitingMeta,
  formatRequestedMeta,
  incomingRowsFromApi,
  initialsFromEmail,
  outgoingRowsFromApi,
  type IncomingRequestRow,
  type OutgoingRequestRow,
} from '@/features/app/utils/joinRequests';
import type { AppOutletContext } from '@/features/app/appOutletContext';
import { passFocus } from './passFocus';
import type { RequestsTab } from './RequestsModal';
import MoveInInvite from '@features/connector/components/MoveInInvite';
import { HomeScheduleCard } from '@features/schedule/components/HomeScheduleCard';
import { OfficeHoursButton } from '@features/officeHours/OfficeHoursButton';
import { Alert } from '@/components/Alert/Alert';
import { Avatar } from '@/components/Avatar/Avatar';
import { AVATAR_PX } from '@/components/Avatar/avatarHelpers';
import { Button } from '@/components/Button/Button';
import { FoldList } from '@/components/Fold/Fold';
import { useStagger } from '@/components/hooks/useStagger';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import './StudentHomeDashboard.scss';

// Loads on first open: the kit's dialog and tabs stay out of the first download.
const RequestsModal = lazyModal(() => import('./RequestsModal'), (p) => p.isOpen);

interface TeamMemberRow {
  userId: string;
  displayName: string;
  roleLabel: string;
  avatarUrl?: string;
}

function displayNameFromParts(
  firstName: string | undefined,
  lastName: string | undefined,
  email: string | undefined,
): string {
  const parts = [firstName?.trim(), lastName?.trim()].filter(Boolean);
  if (parts.length > 0) return parts.join(' ');
  if (!email) return 'Member';
  const local = email.split('@')[0] ?? 'Member';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

/** The caller's teams in a class: all of my projects intersected with the class's projects. */
async function fetchMyClassProjects(classId: string): Promise<{ id: string; name: string }[]> {
  const [{ projects: mine }, { projects: inClass }] = await Promise.all([
    api.getProjects(),
    api.getProjects(classId),
  ]);
  const myIds = new Set(mine.map((p) => p.id));
  return inClass.filter((p) => myIds.has(p.id)).map((p) => ({ id: p.id, name: p.name }));
}

/** Join requests to my projects plus team invites to me; null if a read fails. */
async function fetchIncomingRequestRows(classId: string): Promise<IncomingRequestRow[] | null> {
  try {
    const [{ requests }, invitesRes] = await Promise.all([
      api.getIncomingJoinRequests(classId),
      api.getPendingTeamInvites(classId),
    ]);
    return incomingRowsFromApi(requests, invitesRes.requests ?? []);
  } catch {
    return null;
  }
}

/** My own join requests; null if the read fails. */
async function fetchOutgoingRequestRows(classId: string): Promise<OutgoingRequestRow[] | null> {
  try {
    const { requests } = await api.getMyJoinRequests(classId);
    return outgoingRowsFromApi(requests ?? []);
  } catch {
    return null;
  }
}

interface ClassTeams {
  classId: string;
  projects: { id: string; name: string }[];
}

/** The two sides of the Requests card for one class; a side is null until its first answer. */
interface ClassRequests {
  classId: string | undefined;
  incoming: IncomingRequestRow[] | null;
  outgoing: OutgoingRequestRow[] | null;
}

/** What the caller is answering, by request id. */
type RequestAction = 'accept' | 'reject' | 'dismiss';

/** One card of the Requests list, the incoming ones first. */
type RequestCardRow = { side: 'incoming'; row: IncomingRequestRow } | { side: 'outgoing'; row: OutgoingRequestRow };

const NO_TEAM_PROJECTS: ClassTeams['projects'] = [];
const NO_TEAM_MEMBERS: TeamMemberRow[] = [];

/** A join request to one of the caller's teams, or a team's invitation to the caller. */
function IncomingRequestCard({
  row, answering, onAccept, onReject,
}: {
  row: IncomingRequestRow;
  answering: RequestAction | undefined;
  onAccept: (row: IncomingRequestRow) => void;
  onReject: (row: IncomingRequestRow) => void;
}) {
  const who = displayNameFromEmail(row.counterpartyEmail);
  const requestedMeta = formatRequestedMeta(row.requestedAt);
  const busy = answering !== undefined;
  return (
    <div className="student-home__request-card" data-row={row.requestId}>
      <div className="student-home__request-top">
        <div
          className="student-home__avatar"
          style={{ backgroundColor: avatarBgFromEmail(row.counterpartyEmail) }}
        >
          {initialsFromEmail(row.counterpartyEmail)}
        </div>
        <div className="student-home__request-main">
          <h3 className="student-home__request-title">{row.projectName}</h3>
          <p className="student-home__request-sub">
            {row.kind === 'team_invite'
              ? `${who} invited you to join this project`
              : `${who} wants to join this project`}
          </p>
          {row.message ? (
            <p className="student-home__request-message">
              &ldquo;{row.message}&rdquo;
            </p>
          ) : null}
          <div className="student-home__badges">
            <span className="student-home__badge">
              {row.memberCount} {row.memberCount === 1 ? 'Member' : 'Members'}
            </span>
            <span className="student-home__badge">Incoming</span>
          </div>
          {requestedMeta ? (
            <div className="student-home__awaiting">
              <Clock size={14} aria-hidden />
              {requestedMeta}
            </div>
          ) : null}
          <div className="student-home__request-actions">
            <Button
              size="sm"
              loading={answering === 'accept'}
              loadingLabel="Accepting…"
              disabled={busy && answering !== 'accept'}
              data-action="accept"
              onClick={() => onAccept(row)}
            >
              Accept
            </Button>
            <Button
              size="sm"
              variant="danger"
              loading={answering === 'reject'}
              loadingLabel="Denying…"
              disabled={busy && answering !== 'reject'}
              data-action="reject"
              onClick={() => onReject(row)}
            >
              Deny
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A request the caller sent, waiting or denied. */
function OutgoingRequestCard({
  row, answering, onDismiss,
}: {
  row: OutgoingRequestRow;
  answering: RequestAction | undefined;
  onDismiss: (row: OutgoingRequestRow) => void;
}) {
  const denied = row.status === 'rejected';
  const awaitingMeta = formatAwaitingMeta(row.requestedAt);
  return (
    <div className="student-home__request-card" data-row={row.requestId}>
      <div className="student-home__request-top">
        {row.imageUrl ? (
          <img
            src={row.imageUrl}
            alt={row.projectName}
            className="student-home__avatar student-home__avatar--thumbnail"
          />
        ) : (
          <div
            className="student-home__avatar"
            style={{ backgroundColor: avatarBgFromEmail(row.projectName) }}
          >
            {row.projectName.trim()[0]?.toUpperCase() ?? '?'}
          </div>
        )}
        <div className="student-home__request-main">
          <h3 className="student-home__request-title">{row.projectName}</h3>
          <p className="student-home__request-sub">
            {denied
              ? 'Your request to join this project was denied'
              : row.courseLabel ?? 'Pending project join request'}
          </p>
          <div className="student-home__badges">
            <span className="student-home__badge">
              {row.memberCount} {row.memberCount === 1 ? 'Member' : 'Members'}
            </span>
            {row.sponsorCompany ? (
              <span className="student-home__badge">Company Sponsored</span>
            ) : null}
            {denied ? (
              <span className="student-home__badge student-home__badge--denied">
                Denied
              </span>
            ) : (
              <span className="student-home__badge student-home__badge--purple">
                Outgoing
              </span>
            )}
          </div>
          {denied ? (
            <div className="student-home__request-actions">
              <Button
                size="sm"
                variant="danger"
                iconLeft={<X size={16} aria-hidden />}
                loading={answering === 'dismiss'}
                loadingLabel="Dismissing…"
                data-action="dismiss"
                onClick={() => onDismiss(row)}
              >
                Dismiss
              </Button>
            </div>
          ) : awaitingMeta ? (
            <div className="student-home__awaiting">
              <Clock size={14} aria-hidden />
              {awaitingMeta}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const StudentHomeDashboard: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { openJoinClassModal } = useOutletContext<AppOutletContext>();
  // `classes` is every class the account is in: none at all is when Home offers to join one.
  const { selectedClass, classes } = useClass();
  const { user } = useUser();
  const { isPreviewing } = usePreview();
  const schoolZone = useSchoolTimezone(selectedClass?.institution?.id);

  const classId = selectedClass?.id;

  // The caller's teams, tagged with the class they were loaded for so the
  // team card never shows one class's teams under another class.
  const [myClassProjects, setMyClassProjects] = useState<ClassTeams | null>(null);
  const [selectedTeamProjectId, setSelectedTeamProjectId] = useState<string | null>(null);
  // Loaded members, tagged with the project they were loaded for: a load is in
  // flight while the tag doesn't match the selected project.
  const [loadedMembers, setLoadedMembers] = useState<{
    projectId: string;
    rows: TeamMemberRow[];
  } | null>(null);

  const [requests, setRequests] = useState<ClassRequests>({ classId: undefined, incoming: [], outgoing: [] });
  // By request, so that answering one leaves another's button as it is.
  const [answering, setAnswering] = useState<Record<string, RequestAction | undefined>>({});
  const [incomingRequestError, setIncomingRequestError] = useState<string | null>(null);
  /** The tab the requests window opened on; null while it is closed. */
  const [requestsTab, setRequestsTab] = useState<RequestsTab | null>(null);

  // A notification can send the user here asking for one side of the requests
  // modal. It opens while rendering; the effect below then clears the tab from history.
  const tabFromNav = (location.state as { openRequests?: RequestsTab } | null)?.openRequests;
  const [prevTabFromNav, setPrevTabFromNav] = useState<RequestsTab>();
  if (prevTabFromNav !== tabFromNav) {
    setPrevTabFromNav(tabFromNav);
    if (tabFromNav) setRequestsTab(tabFromNav);
  }

  useEffect(() => {
    if (tabFromNav) navigate(location.pathname, { replace: true, state: {} });
  }, [tabFromNav, navigate, location.pathname]);

  // A class switch reloads both request lists (see the effect below) and
  // clears the last accept/deny error; with no class the lists are empty.
  if (requests.classId !== classId) {
    const start = classId === undefined ? [] : null;
    setRequests({ classId, incoming: start, outgoing: start });
    setIncomingRequestError(null);
  }
  // Both sides show together, once both are in.
  const requestsReady = requests.incoming !== null && requests.outgoing !== null;
  const requestCards: RequestCardRow[] = requestsReady
    ? [
        ...(requests.incoming ?? []).map((row): RequestCardRow => ({ side: 'incoming', row })),
        ...(requests.outgoing ?? []).map((row): RequestCardRow => ({ side: 'outgoing', row })),
      ]
    : [];

  const teamsForClass =
    classId !== undefined && myClassProjects?.classId === classId ? myClassProjects : null;
  const teamProjectsInClass = teamsForClass?.projects ?? NO_TEAM_PROJECTS;
  // Members show only for one of the selected class's teams.
  const teamProjectId =
    selectedTeamProjectId !== null &&
    teamProjectsInClass.some((p) => p.id === selectedTeamProjectId)
      ? selectedTeamProjectId
      : null;
  const teamMembers =
    teamProjectId !== null && loadedMembers?.projectId === teamProjectId
      ? loadedMembers.rows
      : NO_TEAM_MEMBERS;
  const teamLoading =
    (classId !== undefined && teamsForClass === null) ||
    (teamProjectId !== null && loadedMembers?.projectId !== teamProjectId);

  const teamListRef = useRef<HTMLUListElement>(null);
  useStagger(teamListRef, !teamLoading && teamMembers.length > 0, { arrivalKey: teamsForClass?.classId });
  const requestsRef = useRef<HTMLDivElement>(null);
  const requestsHeadingRef = useRef<HTMLHeadingElement>(null);
  useStagger(requestsRef, requestsReady, { items: '.student-home__request-card', arrivalKey: requests.classId });

  // The number of the newest read of each side. An older one that lands late is dropped, and so is one that was under
  // way when a request was answered: it may still hold that request. Rows stay on show while a side is read again,
  // and when that read fails.
  const reads = useRef({ incoming: 0, outgoing: 0 });

  const refreshIncomingRequests = useCallback(async () => {
    if (!classId) return;
    reads.current.incoming += 1;
    const read = reads.current.incoming;
    const incoming = await fetchIncomingRequestRows(classId);
    if (read !== reads.current.incoming) return;
    setRequests((now) => (now.classId === classId ? { ...now, incoming: incoming ?? now.incoming ?? [] } : now));
  }, [classId]);

  const refreshOutgoingRequests = useCallback(async () => {
    if (!classId) return;
    reads.current.outgoing += 1;
    const read = reads.current.outgoing;
    const outgoing = await fetchOutgoingRequestRows(classId);
    if (read !== reads.current.outgoing) return;
    setRequests((now) => (now.classId === classId ? { ...now, outgoing: outgoing ?? now.outgoing ?? [] } : now));
  }, [classId]);

  const refreshAllRequests = useCallback(async () => {
    await Promise.all([refreshIncomingRequests(), refreshOutgoingRequests()]);
  }, [refreshIncomingRequests, refreshOutgoingRequests]);

  useEffect(() => {
    void refreshAllRequests();
  }, [refreshAllRequests]);

  const setAction = useCallback((requestId: string, action: RequestAction | undefined) => {
    setAnswering((now) => ({ ...now, [requestId]: action }));
  }, []);

  /** Takes an answered request out, with the focus passed on first if it is on that card. */
  const dropRequest = useCallback((side: 'incoming' | 'outgoing', requestId: string) => {
    reads.current[side] += 1;
    passFocus(requestsRef.current, requestId, requestsHeadingRef.current);
    setRequests((now) =>
      side === 'incoming'
        ? { ...now, incoming: now.incoming && now.incoming.filter((r) => r.requestId !== requestId) }
        : { ...now, outgoing: now.outgoing && now.outgoing.filter((r) => r.requestId !== requestId) },
    );
  }, []);

  useEffect(() => {
    if (!classId) return;

    let cancelled = false;

    const loadTeamProjects = async () => {
      try {
        const projects = await fetchMyClassProjects(classId);
        if (cancelled) return;
        setMyClassProjects({ classId, projects });
        setSelectedTeamProjectId((prev) => {
          if (prev && projects.some((p) => p.id === prev)) return prev;
          return projects[0]?.id ?? null;
        });
      } catch {
        if (!cancelled) {
          // A failed teams read shows no team instead of loading forever.
          setMyClassProjects({ classId, projects: [] });
          setSelectedTeamProjectId(null);
        }
      }
    };

    loadTeamProjects();
    return () => {
      cancelled = true;
    };
  }, [classId]);

  useEffect(() => {
    if (!teamProjectId) return;

    let cancelled = false;

    const loadMembers = async () => {
      try {
        const { members } = await api.getProjectMembers(teamProjectId);
        if (cancelled) return;

        const rows: TeamMemberRow[] = members.map((m) => ({
          userId: m.user_id,
          displayName: displayNameFromParts(m.first_name, m.last_name, m.email),
          roleLabel: m.project_role || 'Member',
          avatarUrl: m.image_url,
        }));

        setLoadedMembers({ projectId: teamProjectId, rows });
      } catch {
        if (!cancelled) setLoadedMembers({ projectId: teamProjectId, rows: [] });
      }
    };

    loadMembers();
    return () => {
      cancelled = true;
    };
  }, [teamProjectId]);

  const handleAcceptIncoming = useCallback(
    async (row: IncomingRequestRow) => {
      setIncomingRequestError(null);
      setAction(row.requestId, 'accept');
      try {
        await api.acceptProjectJoinRequest(row.requestId);
        dropRequest('incoming', row.requestId);
        if (selectedClass) {
          const classId = selectedClass.id;
          const projects = await fetchMyClassProjects(classId);
          setMyClassProjects({ classId, projects });
          setSelectedTeamProjectId((prev) => {
            if (prev && projects.some((p) => p.id === prev)) return prev;
            return projects[0]?.id ?? null;
          });
        }
      } catch {
        setIncomingRequestError('Could not accept this request. Please try again.');
        await refreshIncomingRequests();
      } finally {
        setAction(row.requestId, undefined);
      }
    },
    [dropRequest, refreshIncomingRequests, selectedClass, setAction],
  );

  const handleRejectIncoming = useCallback(
    async (row: IncomingRequestRow) => {
      setIncomingRequestError(null);
      setAction(row.requestId, 'reject');
      try {
        await api.rejectProjectJoinRequest(row.requestId);
        dropRequest('incoming', row.requestId);
      } catch {
        setIncomingRequestError('Could not deny this request. Please try again.');
        await refreshIncomingRequests();
      } finally {
        setAction(row.requestId, undefined);
      }
    },
    [dropRequest, refreshIncomingRequests, setAction],
  );

  const handleDismissOutgoing = useCallback(
    async (row: OutgoingRequestRow) => {
      setAction(row.requestId, 'dismiss');
      try {
        await api.dismissJoinRequest(row.requestId);
        dropRequest('outgoing', row.requestId);
      } catch {
        await refreshOutgoingRequests();
      } finally {
        setAction(row.requestId, undefined);
      }
    },
    [dropRequest, refreshOutgoingRequests, setAction],
  );

  return (
    <div className="student-home">
      {classes.length === 0 && (
        <Alert
          className="student-home__join-banner"
          actions={
            <Button size="sm" onClick={() => openJoinClassModal()}>
              Join Class
            </Button>
          }
        >
          Looks like you&apos;re not in any class yet. Join one with the class code your instructor
          gave you.
        </Alert>
      )}
      <div className="student-home__grid">
        <div className="student-home__column student-home__column--main">
          <section className="student-home__card" aria-labelledby="schedule-heading">
            <div className="student-home__card-header">
              <h2 id="schedule-heading" className="student-home__card-title">
                Schedule
              </h2>
              <OfficeHoursButton classId={classId} schoolZone={schoolZone} />
            </div>
            <HomeScheduleCard classId={classId} schoolZone={schoolZone} preview={isPreviewing} />
          </section>
        </div>

        <div className="student-home__column student-home__column--aside">
          <section className="student-home__card" aria-labelledby="team-heading">
            <div className="student-home__card-header">
              <h2 id="team-heading" className="student-home__card-title">
                Your team
              </h2>
              {teamProjectsInClass.length === 1 && (
                <span className="student-home__team-project">{teamProjectsInClass[0].name}</span>
              )}
              {teamProjectsInClass.length >= 2 && teamProjectId ? (
                <select
                  id="team-project-select"
                  className="student-home__team-project-select"
                  aria-label="Select project to view team"
                  value={teamProjectId}
                  onChange={(e) => setSelectedTeamProjectId(e.target.value || null)}
                >
                  {teamProjectsInClass.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            {teamLoading ? (
              <ul className="student-home__team-list" aria-busy="true">
                {Array.from({ length: 4 }).map((_, i) => (
                  <li key={i} className="student-home__team-item">
                    <div className="student-home__team-avatar-wrap">
                      <Skeleton circle height={AVATAR_PX.lg} />
                    </div>
                    <div className="student-home__team-text">
                      <Skeleton width="60%" height={13} />
                      <Skeleton width="40%" height={11} style={{ marginTop: 6 }} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : teamMembers.length === 0 ? (
              <p className="student-home__empty">
                {selectedClass
                  ? 'Join a project in this class to see your teammates here.'
                  : 'Select a class and join a project to see your team.'}
              </p>
            ) : (
              <ul className="student-home__team-list" ref={teamListRef}>
                {teamMembers.map((m) => {
                  const isYou = user?.id === m.userId;
                  return (
                    <li key={m.userId} className="student-home__team-item">
                      <div className="student-home__team-avatar-wrap">
                        <Avatar name={m.displayName} src={m.avatarUrl} size="lg" decorative />
                      </div>
                      <div className="student-home__team-text">
                        <span className="student-home__team-name">
                          {m.displayName}
                          {isYou && <span className="student-home__you">(You)</span>}
                        </span>
                        <span className="student-home__team-role">{m.roleLabel}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="student-home__card" aria-labelledby="requests-heading">
            <div className="student-home__card-header">
              <h2 id="requests-heading" ref={requestsHeadingRef} tabIndex={-1} className="student-home__card-title">
                Requests
              </h2>
              <button
                type="button"
                className="student-home__link"
                onClick={() => setRequestsTab('incoming')}
              >
                See All
              </button>
            </div>
            {incomingRequestError ? (
              <p className="student-home__request-feedback" role="alert">
                {incomingRequestError}
              </p>
            ) : null}
            <div className="student-home__requests-list" ref={requestsRef}>
              {requestsReady ? (
                <FoldList
                  as="div"
                  items={requestCards}
                  itemKey={({ side, row }) => `${side} ${row.requestId}`}
                  itemClassName="student-home__request-row"
                  resetKey={requests.classId}
                  empty={<p className="student-home__empty student-home__empty--requests">No pending requests.</p>}
                  renderItem={(card) => (card.side === 'incoming' ? (
                    <IncomingRequestCard
                      row={card.row}
                      answering={answering[card.row.requestId]}
                      onAccept={(row) => void handleAcceptIncoming(row)}
                      onReject={(row) => void handleRejectIncoming(row)}
                    />
                  ) : (
                    <OutgoingRequestCard
                      row={card.row}
                      answering={answering[card.row.requestId]}
                      onDismiss={(row) => void handleDismissOutgoing(row)}
                    />
                  ))}
                />
              ) : (
                <div aria-busy="true">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className="student-home__request-row">
                      <div className="student-home__request-card">
                        <div className="student-home__request-top">
                          <Skeleton circle height={40} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <Skeleton width="50%" height={13} />
                            <Skeleton width="70%" height={11} style={{ marginTop: 6 }} />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      <RequestsModal
        isOpen={requestsTab !== null}
        initialTab={requestsTab ?? undefined}
        onClose={() => setRequestsTab(null)}
        classId={selectedClass?.id}
        onRequestsChanged={() => void refreshAllRequests()}
      />
      <MoveInInvite
        projectId={teamProjectId}
        teamName={teamProjectsInClass.find((p) => p.id === teamProjectId)?.name}
      />
    </div>
  );
};

export default StudentHomeDashboard;
