import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { FilterChipGroup } from '@/components/FilterChip/FilterChipGroup';
import { Fold, FoldList } from '@/components/Fold/Fold';
import { IconButton } from '@/components/IconButton/IconButton';
import { Slug } from '@/components/Slug/Slug';
import { useReorder } from '@/components/hooks/useReorder';
import { useStagger } from '@/components/hooks/useStagger';
import {
  dayKey,
  findOverlaps,
  fmtDayLabel,
  fmtTime,
  itemDay,
  kindMeta,
  nowIndex,
  shiftKey,
  statusOf,
  zoneDiffers,
  zoneLabel,
  type ScheduleItemData,
  type ScheduleKind,
  type ScheduleLens,
} from '../scheduleModel';
import { AGENDA_KINDS, agendaDayId, fmtWeekLabel, groupWeek, itemsInWeek, weekDaysFrom, weekKeys } from '../scheduleWeek';
import { ScheduleAgendaItem } from './ScheduleAgendaItem';
import { ScheduleDayHeader } from './ScheduleDayHeader';
import { ScheduleDivider } from './ScheduleDivider';
import { ScheduleIcon } from './ScheduleIcon';
import { ScheduleNowLine } from './ScheduleNowLine';
import { ScheduleSkeleton } from './ScheduleSkeleton';
import { ScheduleError } from './ScheduleStates';
import '../schedule.scss';
import './scheduleAgenda.scss';

const chipLabel = (kind: ScheduleKind): string => (kind === 'sprint' ? 'Sprints' : kindMeta(kind).filterLabel ?? kindMeta(kind).label);

export interface ScheduleAgendaProps {
  /** The week's items (the answer for the week shown). */
  items: ScheduleItemData[];
  status: 'ready' | 'loading' | 'error';
  onRetry?: () => void;
  now: Date;
  /** The viewer's zone: weeks, days and times follow it. */
  zone: string;
  /** The class's school's zone: the zone note and each time's campus title. */
  schoolZone: string;
  lens: ScheduleLens;
  /** Any day of the week shown ('YYYY-MM-DD'). */
  weekAnchor: string;
  /** Another week ('YYYY-MM-DD' of its Monday), or null for this week. */
  onWeekChange: (anchor: string | null) => void;
  /** The first day shown when it falls in the week (Home passes today); the days before it are left out. */
  startDay?: string | null;
  /** Kinds shown; empty shows them all. @default [] */
  kinds?: ScheduleKind[];
  /** The kind chips show only with this. */
  onKindsChange?: (kinds: ScheduleKind[]) => void;
  /** For an empty week: the next thing after now, from a look-ahead. */
  next?: ScheduleItemData | null;
  /** The look-ahead has answered, and holds nothing: the slug may cross the empty week. @default false */
  nothingAhead?: boolean;
  /** Whose rows are on show (the class): a new one's arrive in turn. Another week's, a filter's and a reload's do not. */
  arrivalKey?: string;
  /** A day to show even when it is empty (the `?day=` the page opened on). */
  focusDay?: string | null;
  /** Where staff take attendance. @default '/app/ta-meetings' */
  markAttendanceHref?: string;
}

const peekDate = (label: { title: string; date: string }): string =>
  label.title === 'Tomorrow' || label.title === 'Today' ? `${label.title} · ${label.date}` : `${label.title}, ${label.date}`;

const ALL_KINDS: ScheduleKind[] = [];

/** What arrives in turn, in reading order. A day's heading sticks to the window, so only its words move. */
const ARRIVING = '.gt-sched-day__words, .gt-sched-divider, .gt-sched-item, .gt-sched__now, .gt-sched-day__empty';

/** One row of a day's list: a meeting, or the Now line between two. */
type DayRow = { key: string; item: ScheduleItemData | null; ruled: boolean };

/** A day's rows, with the Now line in its place on today. */
function rowsOf(items: ScheduleItemData[], now: Date | null): DayRow[] {
  const at = now ? nowIndex(items, now) : -1;
  const rows = items.map((item, i): DayRow => ({ key: item.id, item, ruled: i > 0 && i !== at }));
  if (at >= 0) rows.splice(at, 0, { key: 'now', item: null, ruled: false });
  return rows;
}

/**
 * An empty week: what it says, "Next up" once the look-ahead has it, and the slug. The slug sets off once nothing is
 * ahead, never beside something that is due; if something is planned meanwhile, it goes on its way.
 */
function EmptyWeek({ title, nextUp, nothingAhead }: { title: string; nextUp: string | null; nothingAhead: boolean }) {
  const { key } = useLocation();
  const [crossed, setCrossed] = useState(nothingAhead);
  if (nothingAhead && !crossed) setCrossed(true);
  return (
    <div className="gt-sched__state gt-sched__state--slug">
      <span className="gt-sched__state-icon"><ScheduleIcon name="calendar-days" size={18} /></span>
      <div>
        <p className="gt-sched__state-title">{title}</p>
        <Fold open={nextUp !== null}><p className="gt-sched__state-hint gt-sched__state-hint--next">{nextUp}</p></Fold>
      </div>
      {crossed && <Slug visit={key} />}
    </div>
  );
}

/**
 * The week on Home (the handoff's agenda `ScheduleList`): the week switcher, the range, the zone note
 * and, when asked for, the kind chips; then one white surface of days with sticky headers, each day's
 * sprint rules above its rows, and the Now line on today. Days shown: from `startDay` (or Monday)
 * through Sunday, those with something, today, and the `?day=` Home was opened on. The first rows arrive
 * in turn; after that a row that is new folds in, one that has gone folds out, and what the clock moves
 * glides. Lives in the lazy chunk of Home's week, so the entry chunk never carries it.
 */
export function ScheduleAgenda({
  items, status, onRetry, now, zone, schoolZone, lens, weekAnchor, onWeekChange, startDay = null, kinds = ALL_KINDS,
  onKindsChange, next, nothingAhead = false, arrivalKey, focusDay = null, markAttendanceHref = '/app/ta-meetings',
}: ScheduleAgendaProps) {
  const navigate = useNavigate();
  const today = dayKey(now, zone);
  const monday = weekKeys(weekAnchor)[0];
  const keys = useMemo(() => weekDaysFrom(weekAnchor, startDay), [weekAnchor, startDay]);
  const week = fmtWeekLabel(keys, now, zone);
  const onThisWeek = week.title === 'This week';
  const differs = zoneDiffers(zone, schoolZone, now);

  const inWeek = useMemo(() => itemsInWeek(items, keys, zone, now), [items, zone, keys, now]);
  const filtered = useMemo(() => (kinds.length ? inWeek.filter((it) => kinds.includes(it.kind)) : inWeek), [inWeek, kinds]);
  const groups = groupWeek(filtered, keys, now, zone);
  const byKey = new Map(groups.map((g) => [g.key, g]));
  const overlaps = useMemo(() => findOverlaps(filtered), [filtered]);
  const filtersOn = kinds.length > 0;

  const days = (groups.length ? keys.filter((k) => byKey.has(k) || k === today || k === focusDay) : []).map((k) => {
    const group = byKey.get(k);
    const items = group?.items ?? [];
    return { key: k, dividers: group?.dividers ?? [], rows: rowsOf(items, k === today && items.length ? now : null) };
  });

  // A filter, or another week, swaps the rows at once.
  const listKey = `${monday} ${kinds.join(' ')}`;
  const ready = status === 'ready';
  const daysRef = useRef<HTMLDivElement>(null);
  useStagger(daysRef, ready, { items: ARRIVING, arrivalKey });
  // What the clock moves: the Now line past a row that ended, and rows under one whose pill took or left a line.
  const order = ready
    ? days.flatMap((d) => [d.key, ...d.rows.map((r) => (r.item ? `${r.key} ${statusOf(r.item, now, zone)}` : r.key))]).join('|')
    : '';
  useReorder(daysRef, { order, resetKey: listKey });

  const toolbar = (
    <div className="gt-sched__toolbar">
      <div className="gt-sched__week" role="group" aria-label="Week">
        <IconButton size="sm" ariaLabel="Previous week" onClick={() => onWeekChange(shiftKey(monday, -7))}>
          <ChevronLeft size={16} aria-hidden="true" />
        </IconButton>
        <Button
          variant="ghost"
          size="sm"
          disabled={onThisWeek}
          title={onThisWeek ? undefined : 'Back to this week'}
          onClick={() => onWeekChange(null)}
        >
          {week.title ?? week.range}
        </Button>
        <IconButton size="sm" ariaLabel="Next week" onClick={() => onWeekChange(shiftKey(monday, 7))}>
          <ChevronRight size={16} aria-hidden="true" />
        </IconButton>
      </div>
      {week.title && <span className="gt-sched__range">{week.range}</span>}
      {differs && (
        <span className="gt-sched__zone">
          <ScheduleIcon name="globe" size={13} />
          Times in {zoneLabel(zone, now)} · campus is {zoneLabel(schoolZone, now)}
        </span>
      )}
      {onKindsChange && (
        <FilterChipGroup
          className="gt-sched__filters"
          ariaLabel="Filter by kind"
          size="sm"
          value={kinds}
          onChange={(value) => onKindsChange(value as ScheduleKind[])}
          options={AGENDA_KINDS.map((kind) => ({ value: kind, label: chipLabel(kind) }))}
        />
      )}
    </div>
  );

  const emptyWeek = () => {
    if (filtersOn && inWeek.length > 0) {
      return (
        <div className="gt-sched__state">
          <span className="gt-sched__state-icon"><ScheduleIcon name="calendar-days" size={18} /></span>
          <p className="gt-sched__state-title">Nothing matches these filters</p>
          <button type="button" className="gt-sched__retry" onClick={() => onKindsChange?.([])}>Clear filters</button>
        </div>
      );
    }
    const when = next ? peekDate(fmtDayLabel(itemDay(next, zone), now, zone)) : '';
    return (
      <EmptyWeek
        // A week cut to start at today says nothing about the days before it.
        title={`Nothing ${keys.length < 7 ? 'else ' : ''}scheduled ${week.title ? week.title.toLowerCase() : 'that week'}`}
        nextUp={next
          ? `Next up: ${next.title}${next.teamName ? ` · ${next.teamName}` : ''} · ${when}${next.allDay ? '' : ` · ${fmtTime(next.startsAt, zone)}`}`
          : null}
        nothingAhead={nothingAhead && !filtersOn}
      />
    );
  };

  let body: ReactNode;
  if (status === 'loading') body = <ScheduleSkeleton />;
  else if (status === 'error') body = <ScheduleError onRetry={onRetry} />;
  else {
    body = (
      <FoldList
        as="ol"
        className="gt-sched__day-list"
        items={days}
        itemKey={(day) => day.key}
        resetKey={listKey}
        empty={emptyWeek()}
        renderItem={(day) => {
          const id = agendaDayId(day.key);
          return (
            <div className="gt-sched__day">
              <ScheduleDayHeader dayKey={day.key} now={now} zone={zone} id={id} />
              {day.dividers.map((d) => <ScheduleDivider key={d.id} item={d} isToday={day.key === today} />)}
              <FoldList
                as="ol"
                className="gt-sched__items"
                aria-labelledby={id}
                items={day.rows}
                itemKey={(row) => row.key}
                resetKey={listKey}
                // An empty today (or the day asked for) says so; a day with a sprint rule has that.
                empty={day.dividers.length === 0 ? <p className="gt-sched-day__empty">Nothing scheduled</p> : null}
                renderItem={({ item, ruled }) => (item ? (
                  <ScheduleAgendaItem
                    item={item}
                    lens={lens}
                    now={now}
                    zone={zone}
                    schoolZone={schoolZone}
                    showSchoolTime={differs}
                    overlaps={overlaps.get(item.id) ?? []}
                    markAttendanceHref={markAttendanceHref}
                    ruled={ruled}
                    onOpen={(open) => {
                      if (open.href) void navigate(open.href);
                    }}
                  />
                ) : <ScheduleNowLine now={now} zone={zone} />)}
              />
            </div>
          );
        }}
      />
    );
  }

  return (
    // No landmark of its own: the card or page around it names the region.
    <div className="gt-sched gt-sched--agenda">
      {toolbar}
      <div className="gt-sched__days" ref={daysRef}>{body}</div>
    </div>
  );
}
