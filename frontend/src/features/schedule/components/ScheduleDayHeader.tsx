import type { ElementType, ReactNode } from 'react';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { useNow } from '@/lib/useNow';
import { fmtDayLabel, viewerZone } from '../scheduleModel';
import '../schedule.scss';

export interface ScheduleDayHeaderProps {
  /** 'YYYY-MM-DD': derives "Today / Tomorrow / Thursday" + the date. */
  dayKey?: string;
  now?: Date;
  /** The IANA zone "today" is counted in. @default the browser's zone */
  zone?: string;
  /** Custom heading instead of the derived one (e.g. "Next"). */
  title?: ReactNode;
  date?: ReactNode;
  /** Right-aligned muted text. */
  aside?: ReactNode;
  /** id for aria-labelledby on the day's list. */
  id?: string;
  /** Heading element. @default 'h3' */
  as?: ElementType<{ className?: string; id?: string; children?: ReactNode }>;
  className?: string;
}

/**
 * Day heading: "Today · Tue, Oct 20" / "Thursday · Oct 22". Pass `dayKey` to derive the label, or
 * `title` + `date` for a custom heading ("Next · Monday, Oct 26"). At midnight "Tomorrow" crossfades to "Today"; the
 * heading's own text is the new one from the first frame.
 */
export function ScheduleDayHeader({
  dayKey, now, zone = viewerZone(), title, date, aside, id, as: Tag = 'h3', className = '',
}: ScheduleDayHeaderProps) {
  const nowD = useNow(30000, now);
  const derived = dayKey ? fmtDayLabel(dayKey, nowD, zone) : null;
  const swap = (text: string | undefined) => (text ? <SwapLabel name={text}>{text}</SwapLabel> : null);
  const heading: ReactNode = title !== undefined ? title : swap(derived?.title);
  const when: ReactNode = date !== undefined ? date : swap(derived?.date);
  return (
    <div className={['gt-sched-day', derived?.isToday ? 'gt-sched-day--today' : '', className].filter(Boolean).join(' ')}>
      {/* What arrives with the week's rows. The heading itself sticks to the window, so it never moves. */}
      <div className="gt-sched-day__words">
        <Tag className="gt-sched-day__title" id={id}>{heading}</Tag>
        {when ? <span className="gt-sched-day__date">{when}</span> : null}
        {aside ? <span className="gt-sched-day__aside">{aside}</span> : null}
      </div>
    </div>
  );
}
