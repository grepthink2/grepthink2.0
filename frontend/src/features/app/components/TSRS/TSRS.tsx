import React, { useState, useRef, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { Alert } from '@/components/Alert/Alert';
import { Fold } from '@/components/Fold/Fold';
import { DrawnCheck } from '@/components/SwapLabel/SwapLabel';
import { api } from '@/lib/api';
import type { ApiAssignmentTsrEntry } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { usePreview } from '@/lib/previewContext';
import { useNow } from '@/lib/useNow';
import { submissionWindowNotice } from '@/features/app/utils/assignmentState';
import TsrsStepper from './TsrsStepper';
import ContributionsTab from './ContributionsTab';
import TeamFeedbackTab from './TeamFeedbackTab';
import type { TeamFeedbackTabHandle } from './TeamFeedbackTab';
import { isTeamFeedbackComplete } from './teamFeedbackValidation';
import { isSubmittedLate } from './tsrLateStatus';
import ScrumMasterTab from './ScrumMasterTab';
import type {
  TsrsTab,
  TeamMember,
  TsrsAssignment,
  ContributionMap,
  FeedbackEntry,
  ScrumMasterEntry,
} from './tsrsTypes';
import './TSRS.scss';

export type { TsrsAssignment };

/** Parse a week number from an assignment name, e.g. "TSR Week 3" → 3. */
function parseWeekFromName(name: string): number {
  const match = name.match(/week\s+(\d+)/i);
  return match ? parseInt(match[1], 10) : 1;
}

function entriesByEvaluatee(
  entries: ApiAssignmentTsrEntry[],
): Record<string, ApiAssignmentTsrEntry> {
  const map: Record<string, ApiAssignmentTsrEntry> = {};
  for (const entry of entries) {
    if (entry.evaluatee_id) {
      map[entry.evaluatee_id] = entry;
    }
  }
  return map;
}

/** 100% in even whole shares: what does not divide goes one each to the first members. */
function evenShares(members: TeamMember[]): ContributionMap {
  const each = Math.floor(100 / members.length);
  const over = 100 - each * members.length;
  return Object.fromEntries(members.map((m, i) => [m.id, each + (i < over ? 1 : 0)]));
}

/** The members with no saved answers who joined after the last of `entries` was sent. */
function joinedSince(members: TeamMember[], entries: ApiAssignmentTsrEntry[]): TeamMember[] {
  const answered = new Set(entries.map((e) => e.evaluatee_id));
  const sent = entries.map((e) => Date.parse(e.submitted_at ?? '')).filter(Number.isFinite);
  if (sent.length === 0) return [];
  const lastSent = Math.max(...sent);
  return members.filter((m) => !answered.has(m.id) && Date.parse(m.joinedAt ?? '') > lastSent);
}

const nameList = new Intl.ListFormat('en', { type: 'conjunction' });

const PREVIEW_MEMBERS: TeamMember[] = [1, 2, 3, 4].map((n) => ({
  id: `preview-member-${n}`,
  name: `Team Member ${n}`,
  role: 'student',
  isCurrentUser: n === 1,
}));

interface TSRSProps {
  assignment: TsrsAssignment;
  /** The school's IANA zone, where the open date starts; Pacific when not given. */
  zone?: string;
  /** The reader's role in the class, which says why there is no form for someone with no team. */
  classRole?: 'student' | 'ta';
}

const TSRS: React.FC<TSRSProps> = ({ assignment, zone, classRole = 'student' }) => {
  const navigate = useNavigate();
  const { user } = useUser();
  const { isPreviewing } = usePreview();
  // Ticks, so the window notice changes when the assignment opens or closes.
  const now = useNow(30000);
  const isPreviewMode = isPreviewing && !assignment.projectId;

  const projectId = assignment.projectId;
  const assignmentId = assignment.id;
  const userId = user?.id;
  /** What the two requests below load; null when nothing is fetched (preview, or no project). */
  const requestKey =
    !isPreviewMode && projectId ? JSON.stringify([projectId, assignmentId, userId ?? null]) : null;

  // ── Member loading ──────────────────────────────────────────
  const [loadedMembers, setLoadedMembers] = useState<TeamMember[]>([]);
  /** The request the member list last settled for, and its error. */
  const [membersResult, setMembersResult] = useState<{ key: string; error: string | null } | null>(null);
  const members = isPreviewMode ? PREVIEW_MEMBERS : loadedMembers;
  const membersLoading = requestKey !== null && membersResult?.key !== requestKey;
  const membersError =
    requestKey !== null && membersResult?.key === requestKey ? membersResult.error : null;

  // ── Prior-submission loading (for edit pre-fill) ─────────
  const [priorEntries, setPriorEntries] = useState<ApiAssignmentTsrEntry[]>([]);
  const [tsrIdByMemberId, setTsrIdByMemberId] = useState<Record<string, string>>({});
  /** The request the prior submission last settled for, and its error. */
  const [tsrsResult, setTsrsResult] = useState<{ key: string; error: string | null } | null>(null);
  const tsrsLoading = requestKey !== null && tsrsResult?.key !== requestKey;
  const tsrsError =
    requestKey !== null && tsrsResult?.key === requestKey ? tsrsResult.error : null;

  // ── Form initialisation ──────────────────────────────────
  /** The saved shares left nothing for someone who joined since. */
  const [sharesFull, setSharesFull] = useState(false);
  const [membersInitialized, setMembersInitialized] = useState(false);
  /** True when the form was pre-filled from an existing submission. */
  const [isEditMode, setIsEditMode] = useState(false);

  const isLoading = membersLoading || tsrsLoading;

  // Kick off both fetches in parallel when the projectId is known.
  useEffect(() => {
    if (!requestKey) return;

    let cancelled = false;

    api.getProjectMembers(projectId)
      .then(({ members: apiMembers }) => {
        if (cancelled) return;
        const teamMembers: TeamMember[] = apiMembers.map((m) => ({
          id: m.user_id,
          name: m.email ?? m.user_id,
          firstName: m.first_name?.trim() || undefined,
          role: m.project_role,
          isCurrentUser: m.user_id === userId,
          joinedAt: m.joined_at,
        }));
        setLoadedMembers(teamMembers);
        setMembersResult({ key: requestKey, error: null });
      })
      .catch((e) => {
        if (!cancelled) {
          setMembersResult({
            key: requestKey,
            error: e instanceof Error ? e.message : 'Failed to load team members',
          });
        }
      });

    api.getMyAssignmentTsrs(assignmentId)
      .then(({ tsrs }) => {
        if (cancelled) return;
        const forProject = tsrs.filter(
          (t) => !t.project_id || t.project_id === projectId,
        );
        setPriorEntries(forProject);
        const ids: Record<string, string> = {};
        for (const t of forProject) {
          if (t.evaluatee_id && t.tsr_id) {
            ids[t.evaluatee_id] = t.tsr_id;
          }
        }
        setTsrIdByMemberId(ids);
        setTsrsResult({ key: requestKey, error: null });
      })
      .catch((e) => {
        if (!cancelled) {
          setPriorEntries([]);
          setTsrIdByMemberId({});
          setTsrsResult({
            key: requestKey,
            error: (e instanceof Error && e.message) || 'Failed to load your previous submission',
          });
        }
      });

    return () => { cancelled = true; };
  }, [requestKey, projectId, assignmentId, userId]);

  // ── Form state ──────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<TsrsTab>('contributions');
  const [completedSteps, setCompletedSteps] = useState<Set<TsrsTab>>(new Set());
  const [contributions, setContributions] = useState<ContributionMap>({});
  const [feedback, setFeedback] = useState<Record<string, FeedbackEntry>>({});
  const [scrumData, setScrumData] = useState<Record<string, ScrumMasterEntry>>({});
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [contributionsError, setContributionsError] = useState<string | null>(null);
  const teamFeedbackTabRef = useRef<TeamFeedbackTabHandle>(null);

  // Pre-fill the form once, as soon as the members and any prior submission are in.
  if (!membersInitialized && !membersLoading && !tsrsLoading && members.length > 0) {
    const byEvaluatee = entriesByEvaluatee(priorEntries);
    const hasPrior = Object.keys(byEvaluatee).length > 0;

    setSharesFull(members.reduce((sum, m) => sum + (byEvaluatee[m.id]?.percent_contribution ?? 0), 0) >= 100);
    // The saved shares already add up, so someone they do not cover starts at 0.
    setContributions(
      members.some((m) => byEvaluatee[m.id])
        ? Object.fromEntries(members.map((m) => [m.id, byEvaluatee[m.id]?.percent_contribution ?? 0]))
        : evenShares(members),
    );

    setFeedback(
      Object.fromEntries(
        members.map((m) => [
          m.id,
          {
            contribution: byEvaluatee[m.id]?.positive_feedback ?? '',
            improvement: byEvaluatee[m.id]?.constructive_feedback ?? '',
          },
        ]),
      ),
    );

    setScrumData(
      Object.fromEntries(
        members.map((m) => [
          m.id,
          {
            tickets: byEvaluatee[m.id]?.scrum_master_tickets ?? '',
            assessment: byEvaluatee[m.id]?.scrum_master_assessment ?? '',
            notes: byEvaluatee[m.id]?.scrum_master_notes ?? '',
          },
        ]),
      ),
    );

    setMembersInitialized(true);
    if (hasPrior) setIsEditMode(true);
  }

  // The TSR's scrum master answers its Scrum Master step, even after handing the role on.
  const isScrumMaster = Boolean(userId) && assignment.scrumMasterId === userId;

  // Late = first submitted at or after the deadline (isSubmittedLate, the rule behind the
  // reviewer's late badge). Editing later does not change submitted_at.
  const submittedLate = priorEntries.some((e) => isSubmittedLate(e.submitted_at, assignment.dueAt));
  // Until they have answers of their own: priorEntries is what the form opened with.
  const newcomers = joinedSince(members, priorEntries).filter((m) => !tsrIdByMemberId[m.id]);
  // Outside the window the server refuses the submission (403): say so before anything is typed.
  const windowNotice = submissionWindowNotice(assignment, now, zone);

  const contributionsTotal = Object.values(contributions).reduce((s, v) => s + v, 0);

  // Whenever the open tab, the contribution total or the feedback changes, mark
  // the open step complete if it is now valid.
  const [stepCheckInputs, setStepCheckInputs] = useState({ activeTab, contributionsTotal, feedback });
  if (
    stepCheckInputs.activeTab !== activeTab ||
    stepCheckInputs.contributionsTotal !== contributionsTotal ||
    stepCheckInputs.feedback !== feedback
  ) {
    setStepCheckInputs({ activeTab, contributionsTotal, feedback });
    if (activeTab === 'contributions') {
      if (contributionsTotal === 100) {
        setCompletedSteps((prev) => new Set([...prev, 'contributions']));
      }
    } else if (activeTab === 'team_feedback') {
      if (isTeamFeedbackComplete(members, feedback)) {
        setCompletedSteps((prev) => new Set([...prev, 'team_feedback']));
      }
    }
  }

  const handleContributionChange = (c: ContributionMap) => {
    setContributions(c);
    setContributionsError(null);
    setCompletedSteps((prev) => {
      const next = new Set(prev);
      next.delete('contributions');
      return next;
    });
  };

  const validateAndNavigate = (target: TsrsTab) => {
    const steps: TsrsTab[] = isScrumMaster
      ? ['contributions', 'team_feedback', 'scrum_master']
      : ['contributions', 'team_feedback'];
    const currentIndex = steps.indexOf(activeTab);
    const targetIndex  = steps.indexOf(target);

    if (activeTab === 'contributions' && targetIndex > currentIndex) {
      if (contributionsTotal !== 100) {
        setContributionsError('Team contributions must add up to exactly 100%.');
        return;
      }
      setCompletedSteps((prev) => new Set([...prev, 'contributions']));
    }

    if (activeTab === 'team_feedback' && targetIndex > currentIndex) {
      if (teamFeedbackTabRef.current?.validateForNavigation() === false) return;
      setCompletedSteps((prev) => new Set([...prev, 'team_feedback']));
    }

    setContributionsError(null);
    setActiveTab(target);
  };

  const memberPayload = (member: TeamMember) => ({
    percent_contribution: contributions[member.id] ?? 0,
    positive_feedback: feedback[member.id]?.contribution ?? '',
    constructive_feedback: feedback[member.id]?.improvement ?? '',
    ...(isScrumMaster
      ? {
          scrum_master_tickets: scrumData[member.id]?.tickets ?? '',
          scrum_master_assessment: scrumData[member.id]?.assessment ?? '',
          scrum_master_notes: scrumData[member.id]?.notes ?? '',
        }
      : {}),
  });

  const handleSubmit = async () => {
    if (isPreviewMode || isSubmitting) return;

    // By the answers, not completedSteps: a saved submission is complete before its step is opened.
    if (isScrumMaster && !isTeamFeedbackComplete(members, feedback)) {
      // Render the Team Feedback tab now so its fields exist, then flag the missing ones.
      flushSync(() => setActiveTab('team_feedback'));
      teamFeedbackTabRef.current?.validateForNavigation();
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const week = parseWeekFromName(assignment.name);
      const updatedIds: Record<string, string> = { ...tsrIdByMemberId };

      // Waits for every answer, so that nobody can submit again while some are still being sent.
      const results = await Promise.allSettled(
        members.map(async (member) => {
          const payload = memberPayload(member);
          const existingId = tsrIdByMemberId[member.id];

          if (existingId) {
            const tsr = await api.updateAssignmentTsr(
              assignment.id,
              existingId,
              payload,
            );
            if (tsr.tsr_id) updatedIds[member.id] = tsr.tsr_id;
            return;
          }

          const { tsr } = await api.createProjectTsr(assignment.projectId, {
            evaluatee_id: member.id,
            ...payload,
            assignment_id: assignment.id,
            week,
          });
          if (tsr.id) updatedIds[member.id] = tsr.id;
        }),
      );
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) throw failed.reason;

      setTsrIdByMemberId(updatedIds);
      setIsEditMode(true);
      setSubmitted(true);
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Failed to submit. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="tsrs tsrs--loading">
        <p>{membersLoading ? 'Loading team members…' : 'Loading your previous submission…'}</p>
      </div>
    );
  }

  const loadError = membersError || tsrsError;
  if (loadError) {
    return (
      <div className="tsrs tsrs--error">
        <p className="tsrs__error-message">{loadError}</p>
      </div>
    );
  }

  if (!assignment.projectId && !isPreviewMode) {
    return (
      <div className="tsrs tsrs--error">
        <p className="tsrs__error-message">
          {classRole === 'ta' ? 'Students only' : 'Join a team first to fill in this TSR'}
        </p>
      </div>
    );
  }

  if (members.length === 0) {
    return (
      <div className="tsrs tsrs--error">
        <p className="tsrs__error-message">No team members found for this project.</p>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="tsrs__submitted">
        <div className="tsrs__submitted-icon"><DrawnCheck size={32} /></div>
        <h3 className="tsrs__submitted-title">Submission Received</h3>
        <p className="tsrs__submitted-sub">
          Your team status report for <strong>{assignment.name}</strong> has been submitted.
        </p>
        <div className="tsrs__submitted-actions">
          <button
            type="button"
            className="tsrs-btn tsrs-btn--secondary"
            onClick={() => setSubmitted(false)}
          >
            Edit
          </button>
          <button
            type="button"
            className="tsrs-btn tsrs-btn--primary"
            onClick={() => navigate('/app/assignments')}
          >
            Back to assignments
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="tsrs">
      {isEditMode && (
        <div className="tsrs__edit-banner">
          You are editing your previous submission. Save to update your answers.
        </div>
      )}

      {newcomers.length > 0 && (
        <Alert tone="info">
          {nameList.format(newcomers.map((m) => m.firstName ?? m.name))} joined the team after you last saved.{' '}
          {newcomers.length === 1 ? 'Their share starts' : 'Their shares start'} at 0%
          {sharesFull ? ": lower someone else's to give them one." : '.'}
        </Alert>
      )}

      {submittedLate && <p className="tsrs__late-note">Submitted after the deadline</p>}

      {/* One box, so that the gap under the notice folds with it. */}
      <div>
        <Fold open={windowNotice !== null}>
          <div className="tsrs__window-notice"><Alert tone="warning">{windowNotice}</Alert></div>
        </Fold>
        <TsrsStepper
          activeTab={activeTab}
          completedSteps={completedSteps}
          onTabClick={validateAndNavigate}
          showScrumMaster={isScrumMaster}
        />
      </div>

      <div className="tsrs__body">
        {activeTab === 'contributions' && (
          <ContributionsTab
            members={members}
            contributions={contributions}
            onContributionChange={handleContributionChange}
            onNext={() => validateAndNavigate('team_feedback')}
            error={contributionsError}
          />
        )}

        {activeTab === 'team_feedback' && (
          <TeamFeedbackTab
            ref={teamFeedbackTabRef}
            members={members}
            feedback={feedback}
            onFeedbackChange={setFeedback}
            onValidationSuccess={() =>
              setCompletedSteps((prev) => new Set([...prev, 'team_feedback']))
            }
            onFieldChange={() =>
              setCompletedSteps((prev) => {
                const next = new Set(prev);
                next.delete('team_feedback');
                return next;
              })
            }
            onBack={() => setActiveTab('contributions')}
            onNext={() => {
              if (isScrumMaster) {
                setActiveTab('scrum_master');
              } else {
                handleSubmit();
              }
            }}
            isFinalStep={!isScrumMaster}
            submitDisabled={windowNotice !== null}
          />
        )}

        {activeTab === 'scrum_master' && isScrumMaster && (
          <ScrumMasterTab
            members={members}
            data={scrumData}
            onDataChange={setScrumData}
            onFieldChange={() =>
              setCompletedSteps((prev) => {
                const next = new Set(prev);
                next.delete('scrum_master');
                return next;
              })
            }
            onBack={() => setActiveTab('team_feedback')}
            onSubmit={handleSubmit}
            submitDisabled={windowNotice !== null}
          />
        )}

        <Fold open={submitError !== null}>
          <div className="tsrs__submit-error"><Alert tone="error">{submitError}</Alert></div>
        </Fold>
      </div>

      {isSubmitting && (
        <div className="tsrs__submitting-overlay">
          <p>{isEditMode ? 'Saving changes…' : 'Submitting…'}</p>
        </div>
      )}
    </div>
  );
};

export default TSRS;
