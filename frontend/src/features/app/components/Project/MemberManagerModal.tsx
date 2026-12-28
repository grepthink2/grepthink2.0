import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Users, UserPlus, Check, XCircle, Trash2, Mail } from 'lucide-react';
import { api } from '@/lib/api';
import type {
  ApiProject,
  ApiProjectMember,
  ApiProjectJoinRequest,
  ApiStudent,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useClassRole } from '@/lib/classContext';
import { CLASS_ROLE_LABELS } from '@features/app/config/routePermissions';
import './MemberManagerModal.scss';

import {
  canUnseatProductOwner,
  emailToDisplayName,
  getInitials,
  projectRoleLabel,
} from '@/features/app/utils/memberUtils';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Fold, FoldList } from '@/components/Fold/Fold';
import { settled } from '@/components/hooks/motion';
import { useReorder } from '@/components/hooks/useReorder';
import { useStagger } from '@/components/hooks/useStagger';
import { Modal } from '@/components/Modal/Modal';
import { SearchField } from '@/components/SearchField/SearchField';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { TabPanel, Tabs } from '@/components/Tabs/Tabs';
import { MessageButton } from '@features/messages/components/MessageButton';

/** Their role in this class (Student or TA), not the account role: an account that may create
 * classes can be a student or TA in this one. */
function classRoleLabel(student: ApiStudent): string {
  return CLASS_ROLE_LABELS[student.enrollment_role];
}

export interface MemberManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  classId: string;
  project: ApiProject;
  /** The team, from the parent. The modal shows this list and never reads the members itself. */
  initialMembers: ApiProjectMember[];
  /**
   * Called after an accept, a remove or an add, so the parent can reload the team it passes in. While the
   * promise it returns is pending, the row that asked stays as it is.
   */
  onMembersChange?: () => void | Promise<unknown>;
}

/** The class list of the Add Members tab, and the opening of the dialog it was read in. */
interface Roster {
  opening: number;
  students: ApiStudent[];
}

/** What an Add Members button can say. Together they hold its width. */
const ADD_LABEL = <><UserPlus size={16} />Add</>;
const INVITE_LABEL = <><UserPlus size={16} />Invite</>;
const ADDING_LABEL = <><UserPlus size={16} />Adding...</>;
const ADDED_LABEL = <><Check size={16} />Added</>;
const INVITED_LABEL = <><Mail size={16} />Invited</>;
const UNSEND_LABEL = <><XCircle size={16} />Unsend</>;
const CANCELLING_LABEL = 'Cancelling…';
const INSTRUCTOR_LABELS = [ADD_LABEL, ADDING_LABEL, ADDED_LABEL];
const MANAGER_LABELS = [INVITE_LABEL, ADDING_LABEL, ADDED_LABEL, INVITED_LABEL, UNSEND_LABEL, CANCELLING_LABEL];

type TabId = 'current' | 'add';

const MemberManagerModal: React.FC<MemberManagerModalProps> = ({
  isOpen,
  onClose,
  projectId,
  classId,
  project,
  initialMembers: members,
  onMembersChange,
}) => {
  const { user } = useAuth();
  const currentUserId = user?.id ?? null;
  const [activeTab, setActiveTab] = useState<TabId>('current');
  const [requests, setRequests] = useState<ApiProjectJoinRequest[]>([]);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);
  /** userId → requestId for pending team invites (non-instructor flow) */
  const [invitedMap, setInvitedMap] = useState<Record<string, string>>({});
  /** userId being hovered in the Invited button (to show Unsend) */
  const [unsendHoverId, setUnsendHoverId] = useState<string | null>(null);
  const [unsendingId, setUnsendingId] = useState<string | null>(null);

  const isInstructor = useClassRole(classId) === 'instructor';
  const viewerRole = members.find((m) => m.user_id === currentUserId)?.project_role;
  const canRemoveProductOwner = canUnseatProductOwner(isInstructor, viewerRole);
  const showingAddTab = isOpen && activeTab === 'add';
  const tabsId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const teamRef = useRef<HTMLDivElement>(null);
  const rosterRef = useRef<HTMLUListElement>(null);

  // Each opening starts with an empty search and no stale error. Closing keeps what is shown while the dialog leaves.
  const [openedWith, setOpenedWith] = useState({ isOpen, projectId, opening: 0 });
  const { opening } = openedWith;
  if (openedWith.isOpen !== isOpen || openedWith.projectId !== projectId) {
    setOpenedWith({ isOpen, projectId, opening: isOpen ? opening + 1 : opening });
    if (isOpen) {
      setActionError(null);
      setSearchQuery('');
    }
  }

  // The skeleton stands in for the class once per opening: back on the tab, the list is there while it
  // is read again. The list arrives once, too, and a search is not an arrival.
  const students = roster?.opening === opening ? roster.students : null;
  useStagger(rosterRef, students !== null, { arrivalKey: String(roster?.opening) });

  const memberIds = useMemo(() => new Set(members.map((m) => m.user_id)), [members]);
  // Someone whose request was accepted is in the team as soon as the parent has read it again, and in the
  // same update no longer among the requests: they glide from one list to the other.
  const shownRequests = requests.filter((r) => !r.user_id || !memberIds.has(r.user_id));
  const [team, setTeam] = useState<{ members: ApiProjectMember[]; joined: string | null; joins: number; lastJoins: number }>(
    { members, joined: null, joins: 0, lastJoins: 0 },
  );
  if (team.members !== members) {
    const joined = requests.find(
      ({ user_id: id }) => id && memberIds.has(id) && !team.members.some((m) => m.user_id === id),
    )?.user_id ?? null;
    const joins = team.joins + (joined ? 1 : 0);
    setTeam({ members, joined, joins, lastJoins: joined && shownRequests.length === 0 ? joins : team.lastJoins });
  }
  // A person who glides neither folds out of the one list nor into the other: both start afresh with this key,
  // and the requests' section with them only when its last one joined. The other cards keep their focus.
  const joinKey = String(team.joins);
  useReorder(teamRef, {
    order: [...shownRequests.map((r) => r.request_id), '|', ...members.map((m) => m.user_id)].join(' '),
    moved: team.joined,
  });

  const teamSize = typeof project.team_size === 'number' && Number.isFinite(project.team_size)
    ? project.team_size
    : 0;
  const currentCount = members.length;
  const spotsRemaining = teamSize > 0 ? Math.max(0, teamSize - currentCount) : 0;
  const summaryText = teamSize > 0
    ? `${currentCount}/${teamSize} members • ${spotsRemaining} spots available`
    : `${currentCount} members`;

  // What the list shows stays when a read after a decision fails.
  const refetchRequests = async () => {
    try {
      const res = await api.getProjectJoinRequests(projectId);
      setRequests(res.requests ?? []);
    } catch {
      // the requests left on screen are still the last ones known
    }
  };

  // The join requests load on each opening, and again after a decision. The members come from the
  // parent, which reloads them after a change, so a new member list loads nothing here.
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const load = async () => {
      let found: ApiProjectJoinRequest[] = [];
      try {
        found = (await api.getProjectJoinRequests(projectId)).requests ?? [];
      } catch {
        // no requests to show
      }
      // A quick answer waits for the dialog to come to rest, so that one thing moves at a time.
      if (sheetRef.current) await settled(sheetRef.current);
      if (active) setRequests(found);
    };
    void load();
    return () => {
      active = false;
    };
  }, [isOpen, projectId]);

  // The class and the invitations already out, together: an "Invite" never turns into "Invited" by itself.
  useEffect(() => {
    if (!showingAddTab) return;
    let active = true;
    const load = async () => {
      const [found, invites] = await Promise.all([
        api.getClassStudents(classId).then((res) => res.students ?? [], () => null),
        isInstructor ? null : api.getProjectPendingInvites(projectId).then((res) => res.invites, () => null),
      ]);
      if (!active) return;
      setRoster((prev) => {
        if (found) return { opening, students: found };
        return prev?.opening === opening ? prev : { opening, students: [] };
      });
      if (invites) setInvitedMap(Object.fromEntries(invites.map((inv) => [inv.user_id, inv.request_id])));
    };
    void load();
    return () => {
      active = false;
    };
  }, [showingAddTab, opening, classId, projectId, isInstructor]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (students ?? []).filter((s) => {
      if (!q) return true;
      const email = (s.email ?? '').toLowerCase();
      const role = classRoleLabel(s).toLowerCase();
      const name = emailToDisplayName(s.email).toLowerCase();
      return name.includes(q) || email.includes(q) || role.includes(q);
    });
  }, [students, searchQuery]);

  const handleAccept = async (requestId: string) => {
    setActionError(null);
    setAcceptingId(requestId);
    try {
      await api.acceptProjectJoinRequest(requestId);
      // The card waits for the team that has the person in it, which takes them out of the requests. Dropped
      // here as well, it would be gone in the same update, with nobody to glide.
      await onMembersChange?.();
      void refetchRequests();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to accept request');
    } finally {
      setAcceptingId(null);
    }
  };

  const handleDecline = async (requestId: string) => {
    setActionError(null);
    setDecliningId(requestId);
    try {
      await api.rejectProjectJoinRequest(requestId);
      setRequests((prev) => prev.filter((r) => r.request_id !== requestId));
      void refetchRequests();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to decline request');
    } finally {
      setDecliningId(null);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    setActionError(null);
    setRemovingMemberId(userId);
    try {
      await api.removeProjectMember(projectId, userId);
      await onMembersChange?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove member');
    } finally {
      setRemovingMemberId(null);
    }
  };

  const handleInvite = async (userId: string) => {
    setActionError(null);
    setInvitingId(userId);
    setUnsendHoverId(null); // the pointer that invited has not come to unsend
    try {
      const res = await api.addProjectMember(projectId, { user_id: userId, role: 'member' });
      // An owner, Product Owner or admin gets the invitation back (it names who invited them);
      // the class instructor gets the membership.
      if ('invited_by' in res) {
        setInvitedMap((prev) => ({ ...prev, [userId]: res.id }));
      } else {
        await onMembersChange?.();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add member');
    } finally {
      setInvitingId(null);
    }
  };

  const handleUnsend = async (userId: string) => {
    const requestId = invitedMap[userId];
    if (!requestId || unsendingId) return;
    setActionError(null);
    setUnsendingId(userId);
    try {
      await api.cancelTeamInvite(requestId);
      setInvitedMap((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to cancel invite');
    } finally {
      setUnsendingId(null);
      setUnsendHoverId(null);
    }
  };

  const changeTab = (tab: TabId) => {
    setActiveTab(tab);
    setActionError(null); // it was about the other tab
  };

  const requestCard = (req: ApiProjectJoinRequest) => {
    const name = emailToDisplayName(req.email);
    const isAccepting = acceptingId === req.request_id;
    const isDeclining = decliningId === req.request_id;
    return (
      <div className="member-manager__row">
        <div
          className="member-manager__card member-manager__card--request"
          data-reorder-id={req.user_id ?? req.request_id}
        >
          <div className="member-manager__avatar">{getInitials(name, req.email ?? '')}</div>
          <div className="member-manager__card-main">
            <span className="member-manager__name">{name}</span>
            <span className="member-manager__email">{req.email}</span>
            {req.message && (
              <p className="member-manager__request-note">
                &ldquo;{req.message}&rdquo;
              </p>
            )}
          </div>
          <div className="member-manager__card-actions">
            <div className="member-manager__request-decision">
              <button
                type="button"
                className="member-manager__btn member-manager__btn--accept"
                onClick={() => handleAccept(req.request_id)}
                disabled={isAccepting || isDeclining}
                aria-label={`Accept ${name}`}
              >
                <Check size={16} />
                {isAccepting ? 'Accepting...' : 'Accept'}
              </button>
              <button
                type="button"
                className="member-manager__btn member-manager__btn--decline"
                onClick={() => handleDecline(req.request_id)}
                disabled={isAccepting || isDeclining}
                aria-label={`Decline ${name}`}
              >
                <XCircle size={16} />
                {isDeclining ? 'Declining...' : 'Decline'}
              </button>
            </div>
            {req.user_id && (
              <div className="member-manager__request-message">
                <MessageButton
                  toUserId={req.user_id}
                  toUserName={name}
                  className="member-manager__btn member-manager__btn--message"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const memberCard = (m: ApiProjectMember) => {
    const name = emailToDisplayName(m.email);
    const isRemoving = removingMemberId === m.user_id;
    const isSelfOwner = currentUserId != null && m.user_id === currentUserId && m.project_role === 'owner';
    const canRemove = !isSelfOwner && (m.project_role !== 'product owner' || canRemoveProductOwner);
    return (
      <div className="member-manager__row">
        <div className="member-manager__card member-manager__card--member" data-reorder-id={m.user_id}>
          <div className="member-manager__avatar">{getInitials(name, m.email ?? '')}</div>
          <div className="member-manager__card-main">
            <span className="member-manager__name">{name}</span>
            <span className="member-manager__email">{m.email}</span>
          </div>
          <div className="member-manager__card-right">
            <span className="member-manager__role-tag">{projectRoleLabel(m.project_role)}</span>
            {canRemove && (
              <button
                type="button"
                className="member-manager__btn member-manager__btn--remove"
                onClick={() => handleRemoveMember(m.user_id)}
                disabled={isRemoving}
                aria-label={`Remove ${name}`}
                title="Remove member"
              >
                <Trash2 size={16} />
                {isRemoving ? 'Removing...' : 'Remove'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  /**
   * One button for every state, so the focus on it is never lost: `aria-disabled` where a press does
   * nothing for the moment, `disabled` only where one never could.
   */
  const addButton = (studentId: string, name: string) => {
    const isAlreadyMember = memberIds.has(studentId);
    const isInviting = invitingId === studentId;
    const isInvited = !isInstructor && Boolean(invitedMap[studentId]);
    const isUnsending = unsendingId === studentId;
    const isHoveringUnsend = unsendHoverId === studentId;
    const canInvite = spotsRemaining > 0 && !isAlreadyMember && !isInvited;

    let look = 'invite';
    let label: React.ReactNode = isInstructor ? ADD_LABEL : INVITE_LABEL;
    let spoken = `${isInstructor ? 'Add' : 'Invite'} ${name}`;
    let press: (() => void) | undefined = () => void handleInvite(studentId);
    if (isAlreadyMember) {
      look = 'added';
      label = ADDED_LABEL;
      spoken = `${name} is already on the team`;
      press = undefined;
    } else if (isInvited) {
      look = isHoveringUnsend ? 'invited member-manager__btn--unsend' : 'invited';
      label = isUnsending ? CANCELLING_LABEL : isHoveringUnsend ? UNSEND_LABEL : INVITED_LABEL;
      spoken = isHoveringUnsend ? `Cancel invite for ${name}` : `${name} has been invited`;
      press = isUnsending ? undefined : () => void handleUnsend(studentId);
    } else if (isInviting) {
      label = ADDING_LABEL;
      spoken = `Adding... ${name}`;
      press = undefined;
    }
    return (
      <button
        type="button"
        className={`member-manager__btn member-manager__btn--${look}`}
        onClick={press}
        disabled={!isAlreadyMember && !isInvited && !isInviting && !canInvite}
        aria-disabled={press ? undefined : true}
        onMouseEnter={() => setUnsendHoverId(studentId)}
        onMouseLeave={() => setUnsendHoverId(null)}
        aria-label={spoken}
      >
        {/* Busy and hovered are the same label's own words, which change at once. */}
        <SwapLabel
          name={isAlreadyMember ? 'added' : isInvited ? 'invited' : 'add'}
          widest={isInstructor ? INSTRUCTOR_LABELS : MANAGER_LABELS}
        >
          {label}
        </SwapLabel>
      </button>
    );
  };

  return (
    <Modal
      ref={sheetRef}
      open={isOpen}
      onClose={onClose}
      className="member-manager"
      title="Team Management"
      subtitle={summaryText}
      glideKey={activeTab === 'add' && !students ? 'add-loading' : activeTab}
      tabs={
        <>
          <Tabs
            idBase={tabsId}
            ariaLabel="Team management sections"
            activation="manual"
            tabs={[
              { value: 'current', label: 'Current Members', icon: <Users size={16} />, count: currentCount },
              { value: 'add', label: 'Add Members', icon: <UserPlus size={16} /> },
            ]}
            value={activeTab}
            onChange={changeTab}
          />
          {/* In the pinned head, so it is in view however far the list has scrolled. */}
          <Alert tone="error" className="member-manager__error" open={actionError !== null}>
            {actionError}
          </Alert>
        </>
      }
      footer={
        <div className="member-manager__footer">
          <span className="member-manager__spots">
            <span className="member-manager__spots-dot" aria-hidden />
            {spotsRemaining} spots remaining
          </span>
          <Button onClick={onClose}>Done</Button>
        </div>
      }
    >
      <TabPanel idBase={tabsId} value="current" active={activeTab === 'current'}>
        <div ref={teamRef}>
          <Fold key={team.lastJoins} open={shownRequests.length > 0}>
            <section className="member-manager__section member-manager__section--requests">
              <h3 className="member-manager__section-title">Project Requests</h3>
              <FoldList
                className="member-manager__list"
                items={shownRequests}
                itemKey={(req) => req.request_id}
                renderItem={requestCard}
                resetKey={joinKey}
              />
            </section>
          </Fold>
          <section className="member-manager__section">
            <h3 className="member-manager__section-title" data-reorder-id="members-title">
              {shownRequests.length > 0 ? 'Current Members' : 'Members'}
            </h3>
            <FoldList
              className="member-manager__list"
              items={members}
              itemKey={(m) => m.user_id}
              renderItem={memberCard}
              resetKey={joinKey}
              empty={<p className="member-manager__empty">No members yet.</p>}
            />
          </section>
        </div>
      </TabPanel>

      <TabPanel idBase={tabsId} value="add" active={activeTab === 'add'}>
        <SearchField
          className="member-manager__search"
          label="Search members"
          placeholder="Search by name, email, or skills..."
          value={searchQuery}
          onChange={setSearchQuery}
          fullWidth
        />
        {!students ? (
          <ul className="member-manager__list" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <li key={i} className="member-manager__row">
                <div className="member-manager__card">
                  <div className="member-manager__avatar member-manager__avatar--grey">
                    <Skeleton circle height={40} />
                  </div>
                  <div className="member-manager__card-main">
                    <Skeleton width="45%" height={13} />
                    <Skeleton width="60%" height={11} style={{ marginTop: 4 }} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul ref={rosterRef} className="member-manager__list">
            {filteredStudents.length === 0 ? (
              <li className="member-manager__empty">
                {students.length === 0 ? 'No students in this class.' : 'No matches for your search.'}
              </li>
            ) : (
              filteredStudents.map((s) => {
                const name = emailToDisplayName(s.email);
                const roleLabel = classRoleLabel(s);
                return (
                  <li key={s.id} className="member-manager__row">
                    <div className="member-manager__card">
                      <div className="member-manager__avatar member-manager__avatar--grey">
                        {getInitials(name, s.email ?? '')}
                      </div>
                      <div className="member-manager__card-main">
                        <span className="member-manager__name">{name}</span>
                        <span className="member-manager__email">{s.email}</span>
                        {roleLabel && (
                          <div className="member-manager__skills">
                            <span className="member-manager__skill-tag">{roleLabel}</span>
                          </div>
                        )}
                      </div>
                      {addButton(s.id, name)}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        )}
      </TabPanel>
    </Modal>
  );
};

export default MemberManagerModal;
