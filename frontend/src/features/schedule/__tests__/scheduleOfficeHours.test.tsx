import { render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiSchedule, ApiScheduleItem } from '@/lib/api';
import { cssRules } from '@/test/cssRules';

const api = vi.hoisted(() => ({ getSchedule: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

import { ScheduleAgendaItem } from '../components/ScheduleAgendaItem';
import { useSchedule } from '../hooks/useSchedule';
import { toScheduleItem } from '../scheduleApi';
import { announceScheduleChanged } from '../scheduleChanged';
import type { ScheduleItemData } from '../scheduleModel';
import { AGENDA_KINDS } from '../scheduleWeek';

/** Campus: UTC-8 all year. A viewer far away: UTC+5 all year. Fixed offsets, no DST data. */
const CAMPUS = 'Etc/GMT+8';
const UTC_PLUS_5 = 'Etc/GMT-5';
/** Mon Nov 9, 2026, 10 AM at the campus: three hours before Monday's office hours. */
const NOW = new Date('2026-11-09T18:00:00Z');

const officeHours = (over: Partial<ApiScheduleItem> = {}): ApiScheduleItem => ({
  id: 'office_hours:oh1:2026-11-09',
  kind: 'office_hours',
  title: 'Office hours',
  starts_at: '2026-11-09T21:00:00+00:00',
  ends_at: '2026-11-09T22:00:00+00:00',
  all_day: false,
  office_hour_id: 'oh1',
  location: null,
  zoom_url: 'https://ucsc.zoom.us/j/oh',
  note: 'Bring questions',
  host: { id: 'ta', name: 'Tara Lee', avatar_url: null, you: false, role: 'TA' },
  recurrence_label: 'Weekly · Mon',
  ...over,
});

function renderRow(item: ScheduleItemData, zone = CAMPUS, now = NOW) {
  return render(
    <MemoryRouter>
      <div className="gt-sched gt-sched--agenda">
        <ol className="gt-sched__items">
          <ScheduleAgendaItem
            item={item}
            lens="student"
            now={now}
            zone={zone}
            schoolZone={CAMPUS}
            showSchoolTime={zone !== CAMPUS}
            overlaps={[]}
            markAttendanceHref="/app/ta-meetings"
          />
        </ol>
      </div>
    </MemoryRouter>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('office hours from GET /api/schedule', () => {
  it('maps the host, the place, the note and the weekly label', () => {
    expect(toScheduleItem('student', officeHours())).toEqual({
      id: 'office_hours:oh1:2026-11-09',
      kind: 'office_hours',
      title: 'Office hours',
      startsAt: '2026-11-09T21:00:00+00:00',
      endsAt: '2026-11-09T22:00:00+00:00',
      allDay: false,
      zoomUrl: 'https://ucsc.zoom.us/j/oh',
      note: 'Bring questions',
      host: { id: 'ta', name: 'Tara Lee', you: false, role: 'TA' },
      recurrenceLabel: 'Weekly · Mon',
    });
  });

  it('keeps a called-off week, marked cancelled', () => {
    expect(toScheduleItem('student', officeHours({ status: 'cancelled' })).status).toBe('cancelled');
  });

  it('is a kind the agenda can filter by', () => {
    expect(AGENDA_KINDS).toContain('office_hours');
  });
});

describe('an office hours row', () => {
  it('names the host and their role, the place and the note, and offers the Zoom link', () => {
    renderRow(toScheduleItem('student', officeHours()));
    const row = screen.getByRole('listitem');
    expect(row).toHaveClass('gt-sched-item--office_hours');
    expect(within(row).getByText('Office hours')).toBeInTheDocument();
    expect(row).toHaveTextContent('Tara Lee· TA');
    expect(row).toHaveTextContent('Weekly · Mon');
    expect(within(row).getByText('Bring questions')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Zoom' })).toHaveAttribute('href', 'https://ucsc.zoom.us/j/oh');
    expect(row).toHaveTextContent('1:00 – 2:00 PM');
  });

  it('reads “Cancelled” on a called-off week, with no Join and no Zoom link, and strikes its time', () => {
    renderRow(toScheduleItem('student', officeHours({ status: 'cancelled' })), CAMPUS, new Date('2026-11-09T20:55:00Z'));
    const row = screen.getByRole('listitem');
    expect(row).toHaveClass('gt-sched-item--cancelled');
    expect(within(row).getByText('Cancelled')).toBeInTheDocument();
    expect(within(row).queryByRole('link')).not.toBeInTheDocument(); // five minutes before: no Join
    expect(within(row).queryByText('Bring questions')).not.toBeInTheDocument();
    const [range] = cssRules('.gt-sched-item--cancelled .gt-sched-item__range');
    expect(range.getPropertyValue('text-decoration')).toContain('line-through');
  });

  it('shows the viewer’s clock with the campus time in the title when they are elsewhere', () => {
    renderRow(toScheduleItem('student', officeHours()), UTC_PLUS_5);
    const range = document.querySelector('.gt-sched-item__range') as HTMLElement;
    expect(range).toHaveTextContent('2:00 – 3:00 AM'); // Tuesday at UTC+5
    expect(range.title).toBe('1:00 – 2:00 PM GMT-8');
  });
});

describe('useSchedule after an office hours change', () => {
  const answer: ApiSchedule = { lens: 'ta', items: [officeHours()] };
  beforeEach(() => {
    api.getSchedule.mockReset();
    api.getSchedule.mockResolvedValue(answer);
  });

  it('asks again when the class’s schedule changes, and not for another class', async () => {
    const from = new Date('2026-11-09T08:00:00Z');
    const to = new Date('2026-11-16T08:00:00Z');
    const { result } = renderHook(() => useSchedule('c1', from, to));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(api.getSchedule).toHaveBeenCalledTimes(1);

    announceScheduleChanged('c2');
    expect(api.getSchedule).toHaveBeenCalledTimes(1);

    announceScheduleChanged('c1');
    await waitFor(() => expect(api.getSchedule).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.reloading).toBe(false));
    expect(result.current.answer?.items).toHaveLength(1);
  });
});
