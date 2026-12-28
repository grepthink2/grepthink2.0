import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UserCog } from 'lucide-react';
import { api, type ApiTAMeetingSchedule, type ApiAttendanceEntry } from '@/lib/api';
import { Alert } from '@/components/Alert/Alert';
import { Fold } from '@/components/Fold/Fold';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { useStagger } from '@/components/hooks/useStagger';
import { useClass } from '@/lib/classContext';
import { handInsByTeam, type HandIns } from '@features/documents/utils/handIns';
import TeamMeetingCard from './TeamMeetingCard';
import WeekNavigator from './WeekNavigator';
import AddZoomModal from './AddZoomModal';
import DesignateTAsModal from './DesignateTAsModal';
import { useAfterDialog } from './useAfterDialog';
import {
  meetingsPerWeekOptions,
  toTeamMeetingItem,
  type AttendanceRow,
  type AttendanceStatus,
  type TeamMeetingItem,
} from './taTypes';
import './TAManagement.scss';

type Scope = 'all' | 'mine' | 'my-team';

interface TAScheduleViewProps {
  title: string;
  subtitle?: string;
  scope: Scope;
  /** Can edit Zoom + mark attendance. */
  editable: boolean;
  /** Instructor: assign a TA per team + manage class TAs + set cadence. */
  assignable: boolean;
  /** Student: show the viewer's own status instead of team tallies. */
  readOnlyOwn?: boolean;
  emptyMessage: string;
}

const fetchSchedule = (scope: Scope, classId: string, week: number | null, meeting: number | null) => {
  const w = week ?? undefined;
  const m = meeting ?? undefined; // omit -> server picks the current/next meeting
  if (scope === 'mine') return api.getMyAssignedTeams(classId, w, m);
  if (scope === 'my-team') return api.getMyTeamSchedule(classId, w, m);
  return api.getTAMeetingSchedule(classId, w, m);
};

const toRoster = (entries: ApiAttendanceEntry[]): AttendanceRow[] =>
  entries.map((e) => ({ personId: e.person_id, name: e.name ?? e.email ?? 'Student', email: e.email, status: e.status }));

/** A refused change's message, or `fallback` when the failure has none. */
const errorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;

/** Which week and meeting a schedule is of. */
const meetingKey = (week: number, meeting: number): string => JSON.stringify([week, meeting]);

/** The roster shown while a team's attendance loads (one shared array, so memoized handlers stay put). */
const NO_ROWS: AttendanceRow[] = [];

const TAScheduleView: React.FC<TAScheduleViewProps> = ({
  title, subtitle, scope, editable, assignable, readOnlyOwn = false, emptyMessage,
}) => {
  const { selectedClass } = useClass();
  const classId = selectedClass?.id ?? null;

  const [week, setWeek] = useState<number | null>(null);
  // null = "auto": let the server default to the meeting happening now / next.
  const [meeting, setMeeting] = useState<number | null>(null);
  // Bumped after a change to fetch the schedule / the TA options again.
  const [scheduleReloads, setScheduleReloads] = useState(0);
  const [taOptionsReloads, setTaOptionsReloads] = useState(0);
  /** The latest schedule response and the request it answered; it stays on screen while the next one loads. */
  const [scheduleResult, setScheduleResult] = useState<{
    key: string;
    /** Whose list it is: the scope and class it was asked for. */
    owner: string;
    /** The meeting of the week it shows. */
    meeting: number;
    schedule: ApiTAMeetingSchedule | null;
    error: string | null;
  } | null>(null);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  /** The latest roster response and the request it answered. */
  const [rosterResult, setRosterResult] = useState<{ key: string; rows: AttendanceRow[] } | null>(null);

  const [taOptions, setTaOptions] = useState<{ id: string; name: string }[]>([]);
  const [zoomTeam, setZoomTeam] = useState<TeamMeetingItem | null>(null);
  const [designateOpen, setDesignateOpen] = useState(false);
  /** A cadence change in flight: saving it, then waiting for the schedule to reload. */
  const [cadenceSave, setCadenceSave] = useState<'saving' | 'reloading' | null>(null);
  /** Why the last attendance mark, TA assignment or cadence change was refused; its optimistic change is undone. */
  const [actionError, setActionError] = useState<string | null>(null);

  // Reset week/meeting when switching classes; with no class, drop the schedule.
  const [prevClassId, setPrevClassId] = useState(classId);
  if (prevClassId !== classId) {
    setPrevClassId(classId);
    setWeek(null);
    setMeeting(null);
    setExpandedId(null);
    setActionError(null);
    if (!classId) setScheduleResult(null);
  }

  const scheduleKey = classId ? JSON.stringify([scope, classId, week, meeting, scheduleReloads]) : null;
  const owner = JSON.stringify([scope, classId]);
  // Another class's list is never shown, only an earlier one of this class.
  const schedule = scheduleResult?.owner === owner ? scheduleResult.schedule : null;
  const loading = scheduleKey !== null && scheduleResult?.key !== scheduleKey;
  /** The last list is on screen while the next one loads: nothing in it can be read as the new week's, or changed. */
  const stale = loading && schedule !== null;
  const error = scheduleResult?.error ?? null;

  useEffect(() => {
    if (!classId || !scheduleKey) return;
    let active = true;
    fetchSchedule(scope, classId, week, meeting)
      .then((res) => {
        if (!active) return;
        setScheduleResult({
          key: scheduleKey, owner, meeting: meeting ?? res.meeting_in_week ?? 1, schedule: res, error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setScheduleResult({
          key: scheduleKey,
          owner,
          meeting: meeting ?? 1,
          schedule: null,
          error: err instanceof Error ? err.message : 'Failed to load schedule',
        });
      });
    return () => { active = false; };
  }, [classId, scope, owner, week, meeting, scheduleKey]);

  // Staff: every document of the class's teams, in one request for the page, counted per team for
  // each card's hand-in link. Never asked for a student's own team; a refusal (403) shows nothing.
  const [documents, setDocuments] = useState<{ classId: string; byTeam: Map<string, HandIns> } | null>(null);
  useEffect(() => {
    if (!classId || scope === 'my-team') return;
    let active = true;
    api.getClassDocuments(classId)
      .then((res) => {
        if (active) setDocuments({ classId, byTeam: handInsByTeam(res.documents) });
      })
      .catch(() => {
        if (active) setDocuments({ classId, byTeam: new Map() });
      });
    return () => { active = false; };
  }, [classId, scope]);
  const handIns = documents?.classId === classId ? documents.byTeam : null;

  // A cadence change keeps its select disabled until the schedule it reloads has landed.
  if (cadenceSave === 'reloading' && !loading) {
    setCadenceSave(null);
  }
  const savingCadence = cadenceSave !== null;

  // Load class TA options (for the assign-TA dropdown) — instructor only.
  useEffect(() => {
    if (!assignable || !classId) return;
    let active = true;
    api.getClassTaRoster(classId)
      .then((res) => {
        if (active) setTaOptions(res.tas.filter((t) => t.is_ta).map((t) => ({ id: t.user_id, name: t.name ?? 'TA' })));
      })
      .catch(() => {
        if (active) setTaOptions([]);
      });
    return () => { active = false; };
  }, [assignable, classId, taOptionsReloads]);

  const effWeek = schedule?.week_number ?? 1;
  const totalWeeks = schedule?.total_weeks ?? 1;
  const meetingsPerWeek = schedule?.meetings_per_week ?? 1;
  const meetingDuration = schedule?.meeting_duration_minutes ?? null;
  const teams = useMemo(() => (schedule?.teams ?? []).map(toTeamMeetingItem), [schedule]);
  // The meeting of the list on show: the user's pick when it was asked for, else the server's
  // current/next choice (echoed back as meeting_in_week).
  const effMeeting = schedule ? (scheduleResult?.meeting ?? 1) : 1;
  // What is asked for, which is ahead of the list on show while that loads.
  const askedWeek = week ?? effWeek;
  const askedMeeting = meeting ?? effMeeting;
  const comingUp = !stale ? null
    : askedWeek !== effWeek ? `Loading week ${askedWeek}…`
      : askedMeeting !== effMeeting ? `Loading meeting ${askedMeeting}…` : null;

  const listRef = useRef<HTMLDivElement>(null);
  useStagger(listRef, teams.length > 0, { arrivalKey: scheduleResult?.owner });

  // Keep an explicit selection within cadence; otherwise fall back to auto.
  if (meeting != null && meeting > meetingsPerWeek) {
    setMeeting(null);
  }

  // (Re)load the expanded team's roster whenever the team, week, or meeting changes.
  const rosterKey = expandedId ? JSON.stringify([expandedId, effWeek, effMeeting]) : null;
  const rosterLoading = rosterKey !== null && rosterResult?.key !== rosterKey;
  const roster = rosterResult !== null && rosterResult.key === rosterKey ? rosterResult.rows : NO_ROWS;

  useEffect(() => {
    if (!expandedId || !rosterKey) return;
    let active = true;
    api.getTeamAttendance(expandedId, effWeek, effMeeting)
      .then((res) => { if (active) setRosterResult({ key: rosterKey, rows: toRoster(res.entries) }); })
      .catch(() => { if (active) setRosterResult({ key: rosterKey, rows: [] }); });
    return () => { active = false; };
  }, [expandedId, effWeek, effMeeting, rosterKey]);

  // Student view: the schedule already carries the viewer's own status per team
  // for the resolved meeting, so no per-team attendance requests are needed.
  const ownStatusMap = useMemo(() => {
    const map: Record<string, AttendanceStatus> = {};
    for (const t of schedule?.teams ?? []) map[t.project_id] = t.viewer_status ?? 'unmarked';
    return map;
  }, [schedule]);

  const patchTeam = useCallback((projectId: string, patch: Partial<TeamMeetingItem>, of?: string) => {
    setScheduleResult((result) => {
      const prev = result?.schedule;
      if (!result || !prev) return result;
      // A change made to one meeting never lands on the list of another.
      if (of !== undefined && of !== meetingKey(prev.week_number, result.meeting)) return result;
      return {
        ...result,
        schedule: {
          ...prev,
          teams: prev.teams.map((t) => {
            if (t.project_id !== projectId) return t;
            return {
              ...t,
              zoom_url: patch.zoomUrl !== undefined ? patch.zoomUrl : t.zoom_url,
              meeting_day: patch.meetingDay !== undefined ? patch.meetingDay : t.meeting_day,
              meeting_time: patch.meetingTime !== undefined ? patch.meetingTime : t.meeting_time,
              attendance_present: patch.present !== undefined ? patch.present : t.attendance_present,
              assigned_ta: patch.assignedTa !== undefined
                ? (patch.assignedTa ? { id: patch.assignedTa.id, name: patch.assignedTa.name, email: patch.assignedTa.email } : null)
                : t.assigned_ta,
            };
          }),
        },
      };
    });
  }, []);

  const handleToggleExpand = useCallback((projectId: string) => {
    setExpandedId((cur) => (cur === projectId ? null : projectId));
    // Expanding a team (again) always shows a fresh load of its roster.
    setRosterResult(null);
  }, []);

  const presentCount = (rows: AttendanceRow[]) => rows.filter((r) => r.status === 'present').length;

  /** The meeting on show, for a change that belongs to it alone. */
  const shownKey = meetingKey(effWeek, effMeeting);

  /** Replaces the rows of the roster loaded for `key` (an optimistic mark or its rollback). */
  const setRosterRows = useCallback((key: string | null, rows: AttendanceRow[]) => {
    setRosterResult((cur) => (cur !== null && cur.key === key ? { key: cur.key, rows } : cur));
  }, []);

  const handleMark = useCallback(async (projectId: string, personId: string, status: 'present' | 'late' | 'absent') => {
    const prevRows = roster;
    const nextRows = roster.map((r) => (r.personId === personId ? { ...r, status } : r));
    setRosterRows(rosterKey, nextRows);
    patchTeam(projectId, { present: presentCount(nextRows) }, shownKey);
    setActionError(null);
    try {
      await api.upsertAttendance(projectId, effWeek, personId, status, effMeeting);
    } catch (err) {
      setRosterRows(rosterKey, prevRows);
      patchTeam(projectId, { present: presentCount(prevRows) }, shownKey);
      setActionError(errorMessage(err, 'Could not save attendance'));
    }
  }, [roster, rosterKey, shownKey, effWeek, effMeeting, patchTeam, setRosterRows]);

  const handleMarkAll = useCallback(async (projectId: string) => {
    const prevRows = roster;
    const nextRows = roster.map((r) => ({ ...r, status: 'present' as AttendanceStatus }));
    setRosterRows(rosterKey, nextRows);
    patchTeam(projectId, { present: nextRows.length }, shownKey);
    setActionError(null);
    try {
      await api.markAllPresent(projectId, effWeek, effMeeting);
    } catch (err) {
      setRosterRows(rosterKey, prevRows);
      patchTeam(projectId, { present: presentCount(prevRows) }, shownKey);
      setActionError(errorMessage(err, 'Could not save attendance'));
    }
  }, [roster, rosterKey, shownKey, effWeek, effMeeting, patchTeam, setRosterRows]);

  const handleAssignTa = useCallback(async (projectId: string, taId: string | null) => {
    const opt = taId ? taOptions.find((o) => o.id === taId) ?? null : null;
    patchTeam(projectId, { assignedTa: opt ? { id: opt.id, name: opt.name } : null });
    setActionError(null);
    try {
      await api.assignProjectTA(projectId, taId);
    } catch (err) {
      // The schedule is read again, so the card shows the TA the server has.
      setScheduleReloads((n) => n + 1);
      setActionError(errorMessage(err, 'Could not assign the TA'));
    }
  }, [taOptions, patchTeam]);

  const handleSetCadence = useCallback(async (patch: { meetings_per_week?: number; meeting_duration_minutes?: number }) => {
    if (!classId) return;
    setCadenceSave('saving');
    setActionError(null);
    try {
      await api.setMeetingCadence(classId, patch);
      setCadenceSave('reloading');
      setScheduleReloads((n) => n + 1);
    } catch (err) {
      // The schedule stays as it was.
      setCadenceSave(null);
      setActionError(errorMessage(err, 'Could not change meetings per week'));
    }
  }, [classId]);

  const { sheetRef: zoomSheetRef, after: afterZoom } = useAfterDialog(zoomTeam !== null);

  if (!selectedClass) {
    return (
      <div className="ta-page">
        <div className="ta-page__empty">
          <h2>No Class Selected</h2>
          <p>Please select a class from the sidebar to view the meeting schedule.</p>
        </div>
      </div>
    );
  }

  const cadenceLabel = `${meetingsPerWeek}×/week${meetingDuration ? ` · ${meetingDuration} min` : ''}`;

  return (
    <div className="ta-page">
      <header className="ta-page__topbar">
        <div className="ta-page__heading">
          <h2 className="ta-page__title">{title}</h2>
          <span className="ta-page__subtitle">{subtitle ?? 'Weekly meetings'}</span>
        </div>
        <div className="ta-page__topbar-actions">
          {assignable && (
            <button type="button" className="ta-page__manage-btn" onClick={() => setDesignateOpen(true)}>
              <UserCog size={16} /> Manage TAs
            </button>
          )}
          {schedule && (
            <WeekNavigator
              weekNumber={effWeek}
              totalWeeks={totalWeeks}
              weekOf={schedule.week_of}
              onPrev={() => setWeek(Math.max(1, askedWeek - 1))}
              onNext={() => setWeek(Math.min(totalWeeks, askedWeek + 1))}
            />
          )}
        </div>
      </header>

      <div className="ta-page__section-head">
        <span className="ta-page__section-title">
          {scope === 'my-team' ? 'My team' : scope === 'mine' ? 'My assigned teams' : 'Teams'}
        </span>
        {schedule && <span className="ta-page__count">{teams.length}</span>}
        {schedule && (
          assignable ? (
            <label className="ta-page__cadence-edit">
              <span>Meetings/week</span>
              <select
                value={meetingsPerWeek}
                disabled={savingCadence}
                onChange={(e) => handleSetCadence({ meetings_per_week: Number(e.target.value) })}
              >
                {meetingsPerWeekOptions(meetingsPerWeek).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              {meetingDuration != null && <span className="ta-page__cadence-dur">· {meetingDuration} min</span>}
            </label>
          ) : (
            <span className="ta-page__cadence">{cadenceLabel}</span>
          )
        )}
      </div>

      {schedule && (
        <Fold open={meetingsPerWeek > 1}>
          <div className="ta-page__meetings">
            <SegmentedControl
              ariaLabel="Meeting within the week"
              value={String(askedMeeting)}
              onChange={(value) => setMeeting(Number(value))}
              options={Array.from({ length: meetingsPerWeek }, (_, i) => ({ value: String(i + 1), label: `Meeting ${i + 1}` }))}
            />
          </div>
        </Fold>
      )}

      <div className="ta-page__divider" />

      <Alert
        open={actionError !== null}
        tone="error"
        style={{ marginBottom: 'var(--gt-space-md)' }}
        onDismiss={() => setActionError(null)}
      >
        {actionError}
      </Alert>

      {loading && !schedule ? (
        <div className="ta-page__list" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <div className="ta-card" key={i}>
              <div className="ta-card__header">
                <div className="ta-card__name-block">
                  <Skeleton width={140} height={14} />
                  <Skeleton width={80} height={11} style={{ marginTop: 6 }} />
                </div>
              </div>
              <div className="ta-card__meta">
                <div className="ta-card__col">
                  <Skeleton width={90} height={10} />
                  <Skeleton width={110} height={13} style={{ marginTop: 6 }} />
                </div>
                <div className="ta-card__col">
                  <Skeleton width={90} height={10} />
                  <Skeleton width={110} height={13} style={{ marginTop: 6 }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="ta-page__empty"><p>Error: {error}</p></div>
      ) : (
        <div className="ta-page__shown" aria-busy={stale}>
          <p className="ta-page__loading" role="status">{comingUp}</p>
          <div className={stale ? 'ta-page__stale' : undefined} inert={stale}>
            {teams.length === 0 ? (
              <div className="ta-page__empty ta-page__empty--stack">
                <p className="ta-page__empty-text">{emptyMessage}</p>
              </div>
            ) : (
              // Another meeting's cards are new ones: they take the last ones' place at once.
              <div className="ta-page__list" key={shownKey} ref={listRef}>
                {teams.map((team) => (
                  <TeamMeetingCard
                    key={team.projectId}
                    item={team}
                    weekNumber={effWeek}
                    meetingInWeek={meetingsPerWeek > 1 ? effMeeting : undefined}
                    editable={editable}
                    expandable={editable}
                    expanded={expandedId === team.projectId}
                    onToggleExpand={() => handleToggleExpand(team.projectId)}
                    roster={expandedId === team.projectId ? roster : undefined}
                    rosterLoading={expandedId === team.projectId && rosterLoading}
                    ownStatus={readOnlyOwn ? (ownStatusMap[team.projectId] ?? 'unmarked') : undefined}
                    assignable={assignable}
                    taOptions={taOptions}
                    onAssignTa={(taId) => handleAssignTa(team.projectId, taId)}
                    onAddZoom={() => setZoomTeam(team)}
                    onMark={(personId, status) => handleMark(team.projectId, personId, status)}
                    onMarkAllPresent={() => handleMarkAll(team.projectId)}
                    documents={handIns?.get(team.projectId)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <AddZoomModal
        isOpen={zoomTeam !== null}
        team={zoomTeam}
        meetingInWeek={effMeeting}
        onClose={() => setZoomTeam(null)}
        onSaved={(projectId, fields) => afterZoom(() => patchTeam(projectId, fields, shownKey))}
        sheetRef={zoomSheetRef}
      />
      <DesignateTAsModal
        isOpen={designateOpen}
        classId={classId}
        onClose={() => setDesignateOpen(false)}
        onChanged={() => { setTaOptionsReloads((n) => n + 1); setScheduleReloads((n) => n + 1); }}
      />
    </div>
  );
};

export default TAScheduleView;
