import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Alert } from '@/components/Alert/Alert';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { InlineConfirm } from '@/components/ConfirmDialog/ConfirmDialog';
import { Fold, FoldList } from '@/components/Fold/Fold';
import { useReorder } from '@/components/hooks/useReorder';
import { useStagger } from '@/components/hooks/useStagger';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { useNow } from '@/lib/useNow';
import { ScheduleDayHeader } from '@features/schedule/components/ScheduleDayHeader';
import { ScheduleIcon } from '@features/schedule/components/ScheduleIcon';
import { ScheduleItem } from '@features/schedule/components/ScheduleItem';
import {
  dayKey,
  fmtTimeRange,
  groupByDay,
  viewerZone,
  zoneDiffers,
  zoneLabel,
  type ScheduleItemData,
  type SchedulePerson,
} from '@features/schedule/scheduleModel';
import { FadeLayer } from './FadeLayer';
import { TeamMeetingForm } from './TeamMeetingForm';
import {
  endsAtOf,
  fmtMeetingWhen,
  fmtMinutes,
  isLive,
  isoMinutes,
  splitMeetings,
  toScheduleItem,
  type TeamMeeting,
  type TeamMeetingPayload,
} from './teamMeetingsModel';
import './teamMeetings.scss';

const SAVE_ERROR = 'Couldn’t save this meeting. Your changes are still here — try again.';
const DELETE_ERROR = 'Couldn’t delete. Try again.';
/** How long the live region stays empty before a message: long enough for a screen reader to see the change. */
const ANNOUNCE_DELAY_MS = 100;

/** What the Meetings tab tells the Edit Project footer about its editor. */
export interface TeamMeetingsEditorState {
  /** An add or edit form is open and its draft differs from what it opened with. */
  dirty: boolean;
  /** A meeting create, update or delete request is in flight. */
  busy: boolean;
}

export interface TeamMeetingsListProps {
  /** manage = Edit Project → Meetings tab (Product Owner); card = the project-page "Team meetings" card body. @default 'manage' */
  variant?: 'manage' | 'card';
  meetings?: TeamMeeting[];
  /** @default 'ready' */
  status?: 'ready' | 'loading' | 'error';
  /** Pin the clock (tests, demos); otherwise ticks every 30s. */
  now?: Date;
  /** Viewer's IANA zone; defaults to the browser's. All times render in it. */
  zone?: string;
  /** The class's school's IANA zone (`useSchoolTimezone`). When it differs, "Times in … · campus is PT" appears once and each time's title carries the campus time. */
  schoolZone: string;
  /** Product Owner: Add / Edit / Delete (manage) or the quiet "Add one" line when empty (card). @default false */
  canManage?: boolean;
  /** Team label for the ScheduleItem context line (card). */
  teamName?: string;
  /** createdBy id → person, for the organizer avatar (card). */
  people?: Record<string, SchedulePerson>;

  /**
   * Resolve on success, reject on failure: the list shows the inline error and keeps the draft.
   * onCreate resolves with the new meeting, so focus can land on its row (Add meeting otherwise).
   */
  onCreate?: (value: TeamMeetingPayload) => Promise<TeamMeeting | void> | void;
  onUpdate?: (id: string, value: TeamMeetingPayload) => Promise<unknown> | void;
  onDelete?: (id: string) => Promise<unknown> | void;
  /**
   * manage: told when a meeting becomes, or stops being, unsaved or saving, and told it is neither once
   * the list goes. The Edit Project footer holds Done and Save Changes meanwhile.
   */
  onEditorChange?: (state: TeamMeetingsEditorState) => void;
  onRetry?: () => void;
  /** card: "Add one", which opens the Edit Project modal on the Meetings tab. */
  onManage?: () => void;
  onJoin?: (item: ScheduleItemData) => void;
  /**
   * card: "+n more · See your week on Home" target, Home's schedule card; `?day=` (the first meeting left
   * out, on the viewer's calendar) opens the week holding it. @default '/app/home'
   */
  scheduleHref?: string;
  /** card: upcoming rows before "+n more". @default 5 */
  maxUpcoming?: number;

  /** Initial uncontrolled state (demos / tests). */
  defaultEditingId?: 'new' | string | null;
  defaultConfirmId?: string | null;
  defaultPastOpen?: boolean;
  className?: string;
}

/**
 * A team's one-off meetings. Port of design/components/domain/TeamMeetingsList.jsx (the handoff in
 * design/design_handoff_team_meetings/).
 * `variant="manage"` is the Edit Project → Meetings tab (Product Owner only): upcoming first, "Past (n)"
 *   collapsed, Edit / Delete per row. "Add meeting" opens TeamMeetingForm above the list, Edit puts it in
 *   place of the row, Delete confirms inline. One editor at a time. A meeting in progress carries the kit's
 *   `<Badge status="live" />`, the badge the card's schedule rows show (the design reuses their green pill).
 * `variant="card"` is the project-page "Team meetings" card body for every member: upcoming meetings as
 *   compact ScheduleItem rows grouped by day, "Past meetings (n)" collapsed, and for the Product Owner a
 *   quiet "Add one" line when there are none (showTeamMeetingsCard() says whether to render the card).
 */
export function TeamMeetingsList({
  variant = 'manage', meetings = [], status = 'ready', now: nowProp, zone, schoolZone, canManage = false,
  teamName, people = {}, onCreate, onUpdate, onDelete, onRetry, onManage, onJoin, onEditorChange,
  scheduleHref = '/app/home', maxUpcoming = 5, defaultEditingId = null, defaultConfirmId = null, defaultPastOpen = false,
  className = '',
}: TeamMeetingsListProps) {
  const now = useNow(30000, nowProp);
  const vz = zone || viewerZone();
  /** 'new' or the id of the meeting being edited. */
  const [editing, setEditing] = useState<string | null>(defaultEditingId);
  /** Counts the editors opened: each is a new form, even when the last one is still leaving. */
  const [editorOpening, setEditorOpening] = useState(0);
  const [confirmId, setConfirmId] = useState<string | null>(defaultConfirmId);
  const [pastOpen, setPastOpen] = useState(defaultPastOpen);
  /** The row an editor or delete confirm was opened on, and the list it was in then. */
  const [held, setHeld] = useState<HeldRow | null>(null);
  /** The row whose editor has just closed: held in its old place for the one commit that takes the form away. */
  const [closing, setClosing] = useState<string | null>(null);
  /** The meeting saved last: the one that glides, ringed, when its new time moves it. */
  const [saved, setSaved] = useState<string | null>(null);
  /** What is being saved: 'new', a meeting id, or `del:<id>` for a delete. */
  const [busy, setBusy] = useState<string | null>(null);
  /** Which of those keys failed last time. */
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  /** The open form's draft differs from what it opened with (the form says so as it changes). */
  const [formDirty, setFormDirty] = useState(false);
  /** The live region's text, and the message on its way in (see say()). */
  const [announce, setAnnounce] = useState('');
  const [message, setMessage] = useState<{ text: string } | null>(null);
  /** Where focus goes once an editor or a delete confirm closes and takes the focused control with it. */
  const [refocus, setRefocus] = useState<Refocus | null>(null);
  /** The tab. Its Edit, Delete and Add meeting buttons carry `data-focus-key`: `edit:<id>`, `delete:<id>`, `add`. */
  const root = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  // The Edit Project footer holds Done and Save Changes while a meeting is unsaved or saving, and
  // hears that nothing is once the list goes (the modal closing).
  const editorDirty = editing !== null && formDirty;
  const inFlight = busy !== null;
  useEffect(() => {
    onEditorChange?.({ dirty: editorDirty, busy: inFlight });
  }, [editorDirty, inFlight, onEditorChange]);
  useEffect(() => () => onEditorChange?.({ dirty: false, busy: false }), [onEditorChange]);

  // The region empties first and the message lands a moment later, so the same message twice
  // ("Meeting added." for a second meeting) is still a change, and is read out again.
  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => setAnnounce(message.text), ANNOUNCE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [message]);
  const say = (text: string) => {
    setAnnounce('');
    setMessage({ text });
  };

  // So a row moves from the place it has as a row: with the form still there, the rows under it would come
  // from a form's height away. Both commits are over before the browser paints.
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the row's place without its form has to be on the page first
    if (closing) setClosing(null);
  }, [closing]);

  useEffect(() => {
    if (!refocus || closing) return;
    // A row on its way out still has its buttons, inert.
    const buttons = [...(root.current?.querySelectorAll<HTMLButtonElement>('button[data-focus-key]') ?? [])]
      .filter((button) => !button.closest('[inert]'));
    const onScreen = (key: string) => buttons.find((button) => button.dataset.focusKey === key);
    const target = [...refocus.to, 'add'].map(onScreen).find((button) => button);
    // A row that is still unfolding has no height to scroll to: its Fold brings the focus into view after.
    target?.focus({ preventScroll: Boolean(target.closest('.gt-fold--shut, [data-folding]')) });
  }, [refocus, closing]);

  const split = splitMeetings(meetings, now);
  const inPastNow = (id: string): boolean => split.past.some((m) => m.id === id);
  // A row with an open editor or delete confirm stays in the list it was in when that opened, until
  // it closes: folding Past can't hide it, and a meeting that ends meanwhile keeps its form and draft
  // (React keeps a row's state only while the row stays in one list). A new time moves it once the form is gone.
  const openId = editing && editing !== 'new' ? editing : (confirmId ?? closing);
  const hold = !openId ? null : held?.id === openId ? held : { id: openId, inPast: inPastNow(openId) };
  const { upcoming, past } = holdRow(split, hold);
  const holdsPast = !!hold?.inPast && past.some((m) => m.id === hold.id);
  const showPast = pastOpen || holdsPast;
  // The meetings arrive once, day by day on the card. A save, a retry or the clock is not an arrival.
  useStagger(listRef, status === 'ready', {
    items: variant === 'card' ? '.gt-sched-day, .gt-sched-item' : '.gt-tm__list > li',
  });
  // A meeting saved with a new time glides to its new place. One that changes lists folds out of the one and into the other.
  const upId = (id: string) => `up:${id}`;
  const pastId = (id: string) => `past:${id}`;
  useReorder(root, {
    order: [...upcoming.map((m) => upId(m.id)), ...past.map((m) => pastId(m.id))].join(' '),
    moved: saved && (inPastNow(saved) ? pastId(saved) : upId(saved)),
  });
  const differs = zoneDiffers(vz, schoolZone, now);
  const zoneNote = differs ? `Times in ${zoneLabel(vz, now)} · campus is ${zoneLabel(schoolZone, now)}` : null;
  const campusRange = (m: TeamMeeting): string | undefined =>
    differs ? `${fmtTimeRange({ startsAt: m.startsAt, endsAt: endsAtOf(m) }, schoolZone)} ${zoneLabel(schoolZone, m.startsAt)}` : undefined;

  const run = async <T,>(key: string, action: () => Promise<T> | T, done: (result: T) => void) => {
    setBusy(key);
    setFailed((f) => ({ ...f, [key]: false }));
    try {
      done(await action());
    } catch {
      setFailed((f) => ({ ...f, [key]: true }));
    } finally {
      setBusy(null);
    }
  };
  // Closing an editor or a confirm unmounts the button that had focus: it moves to the first of `to`
  // that is on screen, else to Add meeting.
  const closeForm = (...to: string[]) => {
    setClosing(editing === 'new' ? null : editing);
    setEditing(null);
    setRefocus({ to });
  };
  const closeConfirm = (...to: string[]) => {
    setConfirmId(null);
    setRefocus({ to });
  };
  const save = (key: string, value: TeamMeetingPayload) =>
    key === 'new'
      ? run(key, () => onCreate?.(value), (created) => {
          closeForm(...(created ? [`edit:${created.id}`] : []));
          say('Meeting added.');
        })
      : run(key, () => onUpdate?.(key, value), () => {
          closeForm(`edit:${key}`);
          setSaved(key);
          say('Meeting saved.');
        });
  const remove = (m: TeamMeeting) => {
    // Once it is gone, focus goes to the row after it on screen, else the one before it.
    const shown = [...upcoming, ...(showPast ? past : [])];
    const at = shown.findIndex((x) => x.id === m.id);
    const near = [shown[at + 1], shown[at - 1]].flatMap((x) => (x ? [`edit:${x.id}`] : []));
    return run(`del:${m.id}`, () => onDelete?.(m.id), () => {
      closeConfirm(...near);
      say('Meeting deleted.');
    });
  };
  // An editor or a confirm opens without the error its last attempt left behind, and holds its row.
  const heldRow = (id: string): HeldRow => ({ id, inPast: inPastNow(id), startsAt: meetings.find((m) => m.id === id)?.startsAt });
  const startEdit = (key: string) => {
    setConfirmId(null);
    setFailed((f) => ({ ...f, [key]: false }));
    setFormDirty(false);
    if (key !== 'new') setHeld(heldRow(key));
    setSaved(null);
    setEditing(key);
    setEditorOpening(editorOpening + 1);
  };
  const startDelete = (id: string) => {
    setFailed((f) => ({ ...f, [`del:${id}`]: false }));
    setHeld(heldRow(id));
    setSaved(null);
    setConfirmId(id);
  };
  const cls = ['gt-tm', `gt-tm--${variant}`, className].filter(Boolean).join(' ');

  /* ── card: compact ScheduleItem rows grouped by day ─────────────────────────────────────── */
  if (variant === 'card') {
    if (status === 'loading') {
      return (
        <div className={cls} role="status" aria-busy="true" aria-label="Loading team meetings">
          {[0, 1].map((i) => <CardSkeleton key={i} />)}
        </div>
      );
    }
    if (status === 'error') return <div className={cls}><LoadError onRetry={onRetry} /></div>;
    if (!upcoming.length && !past.length) {
      return canManage ? (
        <div className={cls}>
          <p className="gt-tm__quiet">
            No team meetings yet. <button type="button" className="gt-tm__link" onClick={onManage}>Add one</button>
          </p>
        </div>
      ) : null;
    }
    const shown = upcoming.slice(0, maxUpcoming);
    const more = upcoming.length - shown.length;
    const moreHref = more > 0 ? `${scheduleHref}?day=${dayKey(upcoming[shown.length].startsAt, vz)}` : scheduleHref;
    // The card's own title is an h3 on the project page, so its day headings are h4s.
    const days = (list: TeamMeeting[]) => groupByDay(list.map((m) => toScheduleItem(m, { teamName, people })), { zone: vz, now });
    const day = (group: ReturnType<typeof days>[number]) => (
      <>
        <ScheduleDayHeader dayKey={group.key} now={now} zone={vz} as="h4" />
        <ol className="gt-sched__items">
          {group.items.map((item) => (
            <ScheduleItem key={item.id} item={item} now={now} zone={vz} schoolZone={schoolZone} showSchoolTime={differs} onJoin={onJoin} />
          ))}
        </ol>
      </>
    );
    return (
      <div className={cls}>
        <div ref={listRef} className="gt-sched gt-sched--compact">
          <FoldList
            as="div"
            items={days(shown)}
            itemKey={(group) => group.key}
            renderItem={day}
            empty={<p className="gt-tm__quiet">No upcoming meetings.</p>}
          />
          {more > 0 && (
            <p className="gt-tm__more">
              <a className="gt-tm__link" href={moreHref}>
                +{more} more · See your week on Home<ScheduleIcon name="arrow-right" size={13} />
              </a>
            </p>
          )}
          <Fold open={past.length > 0}>
            <div className="gt-tm__past">
              <button
                type="button"
                className="gt-tm__past-toggle"
                aria-expanded={pastOpen}
                aria-controls={`${uid}-past`}
                onClick={() => setPastOpen(!pastOpen)}
              >
                <ScheduleIcon name="chevron-right" size={14} />Past meetings ({past.length})
              </button>
              <div id={`${uid}-past`}>
                <Fold open={pastOpen}>
                  <FoldList as="div" items={days(past)} itemKey={(group) => group.key} renderItem={day} />
                </Fold>
              </div>
            </div>
          </Fold>
          {zoneNote && (
            <div className="gt-sched__footer">
              <span className="gt-sched__zone"><ScheduleIcon name="globe" size={13} />{zoneNote}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ── manage: the Meetings tab ───────────────────────────────────────────────────────────── */
  const summary = (m: TeamMeeting, isPastRow: boolean): ReactNode => {
    const when = fmtMeetingWhen(m, vz, now);
    const live = !isPastRow && isLive(m, now);
    return (
      <div
        className={['gt-tm-row', isPastRow ? 'gt-tm-row--past' : '', live ? 'gt-tm-row--live' : ''].filter(Boolean).join(' ')}
        aria-current={live ? 'true' : undefined}
      >
        <span className="gt-tm-row__tile"><ScheduleIcon name="users" size={16} /></span>
        <div className="gt-tm-row__main">
          <div className="gt-tm-row__head">
            <span className="gt-tm-row__title">{m.title}</span>
            <FadeLayer open={live}><Badge status="live" /></FadeLayer>
          </div>
          <div className="gt-tm-row__when" title={campusRange(m)}>
            <time className="gt-tm-row__day" dateTime={m.startsAt}>{when.day}</time>
            <span className="gt-tm-row__sep" aria-hidden="true">·</span>
            <span className="gt-tm-row__range">
              <time dateTime={m.startsAt}>{when.start}</time> – <time dateTime={endsAtOf(m)}>{when.end}</time>
            </span>
            <time className="gt-tm-row__dur" dateTime={isoMinutes(m.durationMinutes)}>{fmtMinutes(m.durationMinutes)}</time>
            {m.location && <span className="gt-tm-row__place"><ScheduleIcon name="map-pin" size={12} />{m.location}</span>}
            {m.zoomUrl && (
              <a className="gt-tm-row__place gt-tm-row__place--link" href={m.zoomUrl} target="_blank" rel="noreferrer">
                <ScheduleIcon name="video" size={12} />Zoom
              </a>
            )}
          </div>
          {m.note && <p className="gt-tm-row__note" title={m.note}>{m.note}</p>}
        </div>
        {canManage && (
          <div className="gt-tm-row__actions">
            <button
              type="button"
              className="gt-tm__btn"
              onClick={() => startEdit(m.id)}
              disabled={!!editing}
              aria-label={`Edit ${m.title}`}
              data-focus-key={`edit:${m.id}`}
            >
              Edit
            </button>
            <button
              type="button"
              className="gt-tm__btn gt-tm__btn--danger"
              onClick={() => startDelete(m.id)}
              disabled={!!editing}
              aria-label={`Delete ${m.title}`}
              data-focus-key={`delete:${m.id}`}
            >
              Delete
            </button>
          </div>
        )}
      </div>
    );
  };
  // One meeting: its row, the form that edits it in the row's place, or the question before a delete.
  const row = (m: TeamMeeting, isPastRow: boolean): ReactNode => {
    const isEdited = editing === m.id;
    const isAsked = !isEdited && confirmId === m.id;
    return (
      <div data-reorder-id={isPastRow ? pastId(m.id) : upId(m.id)}>
        <Fold open={!isAsked}>
          <div className="gt-tm__modes">
            <FadeLayer open={!isEdited} over>{summary(m, isPastRow)}</FadeLayer>
            <FadeLayer open={isEdited} over>
              <div className="gt-tm-row gt-tm-row--editing">
                <TeamMeetingForm
                  key={editorOpening}
                  mode="edit"
                  meeting={m}
                  now={nowProp}
                  zone={vz}
                  schoolZone={schoolZone}
                  saving={busy === m.id}
                  error={failed[m.id] ? SAVE_ERROR : null}
                  onSubmit={(value) => void save(m.id, value)}
                  onCancel={() => closeForm(`edit:${m.id}`)}
                  onDirtyChange={setFormDirty}
                />
              </div>
            </FadeLayer>
          </div>
        </Fold>
        <InlineConfirm
          open={isAsked}
          message={`Delete '${m.title}'? It disappears from your team's calendars.`}
          busy={busy === `del:${m.id}`}
          onConfirm={() => void remove(m)}
          onCancel={() => closeConfirm(`delete:${m.id}`)}
        />
        <Alert tone="error" className="gt-tm__delete-error" open={isAsked && Boolean(failed[`del:${m.id}`])}>
          {DELETE_ERROR}
        </Alert>
      </div>
    );
  };

  let body: ReactNode;
  if (status === 'loading') {
    body = (
      <div role="status" aria-busy="true" aria-label="Loading team meetings">
        {[0, 1, 2].map((i) => (
          <div key={i} className="gt-tm__skeleton">
            <Skeleton width={28} height={28} radius={7} />
            <div className="gt-tm__skeleton-lines"><Skeleton width="42%" height={12} /><Skeleton width="68%" height={10} /></div>
          </div>
        ))}
      </div>
    );
  } else if (status === 'error') {
    body = <LoadError onRetry={onRetry} />;
  } else {
    body = (
      <>
        <Fold open={!meetings.length && editing !== 'new'}>
          <div className="gt-tm__empty">
            <span className="gt-tm__empty-icon"><ScheduleIcon name="calendar-days" size={18} /></span>
            <p className="gt-tm__empty-title">No team meetings yet</p>
            <p className="gt-tm__empty-hint">A design review, sprint planning, a sponsor demo — everyone on the team sees them on the project page.</p>
            {canManage && (
              <Button
                size="sm"
                iconLeft={<ScheduleIcon name="calendar-plus" size={15} />}
                onClick={() => startEdit('new')}
                data-focus-key="add"
              >
                Add meeting
              </Button>
            )}
          </div>
        </Fold>
        <div ref={listRef}>
          <FoldList
            as="ol"
            className="gt-tm__list"
            items={upcoming}
            itemKey={(m) => m.id}
            renderItem={(m) => row(m, false)}
            empty={meetings.length > 0 ? <p className="gt-tm__quiet">No upcoming meetings.</p> : null}
          />
          <Fold open={past.length > 0}>
            <div className="gt-tm__past">
              <button
                type="button"
                className="gt-tm__past-toggle"
                aria-expanded={showPast}
                aria-controls={`${uid}-past`}
                onClick={() => setPastOpen(!pastOpen)}
                disabled={holdsPast}
              >
                <ScheduleIcon name="chevron-right" size={14} />Past ({past.length})
              </button>
              <div id={`${uid}-past`}>
                <Fold open={showPast}>
                  <FoldList
                    as="ol"
                    className="gt-tm__list gt-tm__list--past"
                    items={past}
                    itemKey={(m) => m.id}
                    renderItem={(m) => row(m, true)}
                  />
                </Fold>
              </div>
            </div>
          </Fold>
        </div>
      </>
    );
  }

  const count = status === 'ready' && meetings.length ? `${upcoming.length} upcoming${past.length ? ` · ${past.length} past` : ''}` : null;
  return (
    <section ref={root} className={cls} aria-label="Team meetings">
      <div className="gt-tm__head">
        <p className="gt-tm__hint">
          One-off meetings for the whole team. Everyone on the team sees them on the project page.
          {count && <span className="gt-tm__count">{count}</span>}
        </p>
        {canManage && status === 'ready' && meetings.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            iconLeft={<ScheduleIcon name="calendar-plus" size={15} />}
            onClick={() => startEdit('new')}
            disabled={!!editing}
            data-focus-key="add"
          >
            Add meeting
          </Button>
        )}
      </div>
      {zoneNote && <p className="gt-tm__zone"><ScheduleIcon name="globe" size={13} />{zoneNote}</p>}
      <Fold open={editing === 'new'}>
        <div className="gt-tm__new">
          <TeamMeetingForm
            key={editorOpening}
            mode="create"
            now={nowProp}
            zone={vz}
            schoolZone={schoolZone}
            saving={busy === 'new'}
            error={failed.new ? SAVE_ERROR : null}
            onSubmit={(value) => void save('new', value)}
            onCancel={() => closeForm()}
            onDirtyChange={setFormDirty}
          />
        </div>
      </Fold>
      {body}
      <span className="gt-tm__sr" role="status" aria-live="polite">{announce}</span>
    </section>
  );
}

interface HeldRow {
  id: string;
  /** The row was in Past when its editor or confirm opened. */
  inPast: boolean;
  /** When the meeting started then, which gives the row its place. */
  startsAt?: string;
}

/** A focus move, asked for once per close (a new object each time, so the same target can recur). */
interface Refocus {
  /** Buttons to try in turn (`edit:<id>`, `delete:<id>`); Add meeting when none of them is on screen. */
  to: string[];
}

/** The meetings split, with a held row in the list and the place it was held in, whatever the clock or a save did to it. */
function holdRow(split: { upcoming: TeamMeeting[]; past: TeamMeeting[] }, hold: HeldRow | null) {
  const row = hold && [...split.upcoming, ...split.past].find((m) => m.id === hold.id);
  if (!row || (hold.inPast === split.past.includes(row) && (hold.startsAt ?? row.startsAt) === row.startsAt)) return split;
  const start = (m: TeamMeeting): number => new Date(m === row ? (hold.startsAt ?? m.startsAt) : m.startsAt).getTime();
  const insert = (list: TeamMeeting[], goesBefore: (m: TeamMeeting) => boolean): TeamMeeting[] => {
    const i = list.findIndex(goesBefore);
    return i === -1 ? [...list, row] : [...list.slice(0, i), row, ...list.slice(i)];
  };
  const upcoming = split.upcoming.filter((m) => m !== row);
  const past = split.past.filter((m) => m !== row);
  // Upcoming runs soonest first, Past most recent first.
  return hold.inPast
    ? { upcoming, past: insert(past, (m) => start(m) < start(row)) }
    : { upcoming: insert(upcoming, (m) => start(m) > start(row)), past };
}

/** "Couldn’t load team meetings." with a Try again link: a quiet line, never a red panel. */
function LoadError({ onRetry }: { onRetry?: () => void }) {
  return (
    <p className="gt-tm__state gt-tm__state--error">
      Couldn’t load team meetings.
      <button type="button" className="gt-tm__link" onClick={onRetry}><ScheduleIcon name="refresh-cw" size={13} />Try again</button>
    </p>
  );
}

/** One loading row of the card: time block, tile, two lines. */
function CardSkeleton() {
  return (
    <div className="gt-tm__skeleton gt-tm__skeleton--card">
      <Skeleton width={44} height={12} />
      <Skeleton width={24} height={24} radius={7} />
      <div className="gt-tm__skeleton-lines"><Skeleton width="55%" height={12} /><Skeleton width="35%" height={10} /></div>
    </div>
  );
}
