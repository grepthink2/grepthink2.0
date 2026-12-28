import React, { useLayoutEffect, useRef } from 'react';
import { Clock, Video, Plus, Users, CircleCheck, Minus, ChevronDown, ChevronUp } from 'lucide-react';
import { getInitials } from '@features/app/utils/memberUtils';
import { Fold } from '@/components/Fold/Fold';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import HandInLink from '@features/documents/components/HandInLink';
import type { HandIns } from '@features/documents/utils/handIns';
import { Fade } from './Fade';
import {
  ATTENDANCE_OPTIONS,
  STATUS_LABEL,
  formatMeeting,
  type AttendanceRow,
  type AttendanceStatus,
  type TeamMeetingItem,
} from './taTypes';
import './TeamMeetingCard.scss';

interface TaOption {
  id: string;
  name: string;
}

interface TeamMeetingCardProps {
  item: TeamMeetingItem;
  weekNumber: number;
  /** Which meeting in the week the check-in reflects; omitted when 1/week. */
  meetingInWeek?: number;
  /** Can edit Zoom + mark attendance (instructor or assigned TA). */
  editable: boolean;
  /** Can expand the inline check-in roster. */
  expandable: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
  roster?: AttendanceRow[];
  rosterLoading?: boolean;
  /** Student view: show the student's own status instead of a team tally. */
  ownStatus?: AttendanceStatus;
  /** Instructor view: render an assign-TA dropdown in the ASSIGNED TA cell. */
  assignable?: boolean;
  taOptions?: TaOption[];
  onAssignTa?: (taId: string | null) => void;
  onAddZoom?: () => void;
  onMark?: (personId: string, status: 'present' | 'late' | 'absent') => void;
  onMarkAllPresent?: () => void;
  /** Staff: the team's documents, made and handed in, as a link to its Documents tab; none for a team with none. */
  documents?: HandIns;
}

/** Small circular initials avatar (self-contained; mirrors the app's avatar look). */
const Avatar: React.FC<{ name: string; email?: string | null; size: number }> = ({ name, email, size }) => (
  <span
    className="ta-card__avatar"
    style={{ width: size, height: size, fontSize: Math.round(size * 0.34) }}
    aria-hidden="true"
  >
    {getInitials(name || '', email || '')}
  </span>
);

const AttendanceToggle: React.FC<{
  value: AttendanceStatus;
  onChange?: (s: 'present' | 'late' | 'absent') => void;
}> = ({ value, onChange }) => (
  <div className="ta-toggle" role="group" aria-label="Attendance status">
    {ATTENDANCE_OPTIONS.map((opt) => (
      <button
        key={opt.value}
        type="button"
        className={`ta-toggle__seg ta-toggle__seg--${opt.value} ${value === opt.value ? 'is-selected' : ''}`}
        aria-pressed={value === opt.value}
        onClick={() => onChange?.(opt.value)}
      >
        {opt.label}
      </button>
    ))}
  </div>
);

const HAS_ZOOM = <span className="ta-card__pill ta-card__pill--ok">Meets weekly</span>;
const NO_ZOOM = <span className="ta-card__pill ta-card__pill--warn">No Zoom link yet</span>;
const JOIN = <><Video size={16} /> Join Zoom</>;
const ADD = <><Plus size={16} /> Add Zoom link</>;
/** The two Zoom buttons as plain boxes: they hold the width the button keeps as one becomes the other. */
const ZOOM_WIDTHS = [
  <span className="ta-card__btn ta-card__btn--join">{JOIN}</span>,
  <span className="ta-card__btn ta-card__btn--add">{ADD}</span>,
];

const TeamMeetingCard: React.FC<TeamMeetingCardProps> = ({
  item,
  weekNumber,
  meetingInWeek,
  editable,
  expandable,
  expanded = false,
  onToggleExpand,
  roster,
  rosterLoading,
  ownStatus,
  assignable = false,
  taOptions = [],
  onAssignTa,
  onAddZoom,
  onMark,
  onMarkAllPresent,
  documents,
}) => {
  const meeting = formatMeeting(item.meetingDay, item.meetingTime);
  const hasZoom = !!item.zoomUrl;
  const isStudentView = ownStatus !== undefined;

  // A control that goes hands the keyboard to the one that takes its place.
  const zoomRef = useRef<HTMLSpanElement>(null);
  const chevronRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!document.activeElement?.closest('[inert]') || !zoomRef.current?.contains(document.activeElement)) return;
    const controls = Array.from(zoomRef.current.querySelectorAll<HTMLElement>('a, button'));
    controls.find((el) => !el.closest('[inert]'))?.focus();
  }, [hasZoom]);

  return (
    <div className={`ta-card ${expanded ? 'ta-card--expanded' : ''}`}>
      <div className="ta-card__header">
        <Avatar name={item.teamName} size={40} />
        <div className="ta-card__name-block">
          <span className="ta-card__name">{item.teamName}</span>
          <span className="ta-card__sub">
            {item.total} {item.total === 1 ? 'member' : 'members'}
          </span>
          {documents && documents.total > 0 && (
            <HandInLink projectId={item.projectId} teamName={item.teamName} counts={documents} />
          )}
        </div>
        <span className="ta-card__status">
          <SwapLabel name={hasZoom ? 'ok' : 'warn'} widest={editable ? [HAS_ZOOM, NO_ZOOM] : undefined}>
            {hasZoom ? HAS_ZOOM : NO_ZOOM}
          </SwapLabel>
        </span>
        {expandable && (
          <button
            ref={chevronRef}
            type="button"
            className="ta-card__chevron"
            onClick={onToggleExpand}
            aria-label={expanded ? 'Collapse' : 'Expand check-in'}
            aria-expanded={expanded}
          >
            <SwapLabel name={expanded ? 'up' : 'down'}>
              {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </SwapLabel>
          </button>
        )}
      </div>

      <div className="ta-card__meta">
        <div className="ta-card__col">
          <span className="ta-card__label">MEETING TIME</span>
          <span className="ta-card__value">
            <Clock size={16} className="ta-card__value-icon" />
            <SwapLabel name={meeting ?? ''}>
              {meeting ?? <span className="ta-card__muted">Not scheduled</span>}
            </SwapLabel>
          </span>
        </div>

        <div className="ta-card__col">
          <span className="ta-card__label">ASSIGNED TA</span>
          {assignable ? (
            <select
              className="ta-card__ta-select"
              value={item.assignedTa?.id ?? ''}
              onChange={(e) => onAssignTa?.(e.target.value || null)}
            >
              <option value="">Unassigned</option>
              {taOptions.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          ) : item.assignedTa ? (
            <span className="ta-card__value">
              <Avatar name={item.assignedTa.name} email={item.assignedTa.email} size={20} />
              {item.assignedTa.name}
            </span>
          ) : (
            <span className="ta-card__value ta-card__muted">
              <Minus size={16} className="ta-card__value-icon" />
              Unassigned
            </span>
          )}
        </div>

        <div className="ta-card__col">
          <span className="ta-card__label">{isStudentView ? 'YOUR STATUS' : 'ATTENDANCE'}</span>
          {isStudentView ? (
            <span className={`ta-card__value ta-card__own ta-card__own--${ownStatus}`}>
              {ownStatus === 'unmarked' ? 'Not marked yet' : `You: ${STATUS_LABEL[ownStatus]}`}
            </span>
          ) : item.total > 0 && (item.present > 0 || hasZoom) ? (
            <span className="ta-card__value">
              <CircleCheck size={16} className="ta-card__value-icon ta-card__value-icon--ok" />
              {item.present} / {item.total} present
            </span>
          ) : (
            <span className="ta-card__value ta-card__muted">
              <Minus size={16} className="ta-card__value-icon" />
              Not taken
            </span>
          )}
        </div>
      </div>

      <div className="ta-card__actions">
        {editable ? (
          <span className="ta-card__zoom" ref={zoomRef}>
            <SwapLabel name={hasZoom ? 'join' : 'add'} widest={ZOOM_WIDTHS}>
              {hasZoom ? (
                <a className="ta-card__btn ta-card__btn--join" href={item.zoomUrl!} target="_blank" rel="noreferrer">
                  {JOIN}
                </a>
              ) : (
                <button type="button" className="ta-card__btn ta-card__btn--add" onClick={onAddZoom}>
                  {ADD}
                </button>
              )}
            </SwapLabel>
          </span>
        ) : hasZoom ? (
          <a className="ta-card__btn ta-card__btn--join" href={item.zoomUrl!} target="_blank" rel="noreferrer">
            {JOIN}
          </a>
        ) : (
          <span className="ta-card__btn ta-card__btn--disabled">
            <Video size={16} /> Link not posted yet
          </span>
        )}
        {expandable && (
          <Fade open={!expanded}>
            <button
              type="button"
              className="ta-card__btn ta-card__btn--checkin"
              onClick={() => { chevronRef.current?.focus(); onToggleExpand?.(); }}
            >
              <Users size={16} /> Check-in
            </button>
          </Fade>
        )}
      </div>

      <Fold open={expanded} className="ta-card__fold">
        <div className="ta-card__roster">
          <div className="ta-card__roster-head">
            <span className="ta-card__roster-title">
              Check-in · Week {weekNumber}{meetingInWeek ? ` · Meeting ${meetingInWeek}` : ''}
            </span>
            {editable && (
              <button type="button" className="ta-card__mark-all" onClick={onMarkAllPresent}>
                Mark all present
              </button>
            )}
          </div>
          {rosterLoading ? (
            <div aria-busy="true">
              {/* A row for each member, as tall as theirs: the card keeps its height when they come in. */}
              {Array.from({ length: item.total || 1 }).map((_, i) => (
                <div className="ta-card__student" key={i}>
                  <Skeleton circle height={24} />
                  <span className="ta-card__student-name"><Skeleton width="40%" height={12} /></span>
                  <Skeleton width={180} height={30} />
                </div>
              ))}
            </div>
          ) : roster && roster.length > 0 ? (
            roster.map((r) => (
              <div className="ta-card__student" key={r.personId}>
                <Avatar name={r.name} email={r.email} size={24} />
                <span className="ta-card__student-name">{r.name}</span>
                {editable ? (
                  <AttendanceToggle value={r.status} onChange={(s) => onMark?.(r.personId, s)} />
                ) : (
                  <span className={`ta-card__status-pill ta-card__status-pill--${r.status}`}>
                    {STATUS_LABEL[r.status]}
                  </span>
                )}
              </div>
            ))
          ) : (
            <p className="ta-card__roster-empty">No students on this team yet.</p>
          )}
        </div>
      </Fold>
    </div>
  );
};

export default TeamMeetingCard;
