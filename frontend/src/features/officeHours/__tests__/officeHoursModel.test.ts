import { describe, expect, it } from 'vitest';
import type { ApiOfficeHours } from '@/lib/api';
import {
  EMPTY_FORM,
  cancellationsToSend,
  changesOf,
  fmtLength,
  fmtOccurrence,
  formOf,
  openOccurrences,
  problemOf,
  slotWhen,
  toInput,
  validate,
  zoomUrlProblem,
  type OfficeHoursForm,
} from '../officeHoursModel';

/** Campus: UTC-8 all year. Fixed offsets only. */
const CAMPUS = 'Etc/GMT+8';
const NOW = new Date('2026-11-10T20:00:00Z');

const slot = (over: Partial<ApiOfficeHours> = {}): ApiOfficeHours => ({
  id: 'oh1',
  class_id: 'c1',
  host: { id: 'ta', name: 'Tara Lee', avatar_url: null, you: true, role: 'TA' },
  day_of_week: 'monday',
  start_time: '13:00',
  duration_minutes: 60,
  location: 'BE 312',
  zoom_url: null,
  note: null,
  cancelled_days: ['2026-11-16'],
  occurrences: [
    { day: '2026-11-16', starts_at: '2026-11-16T21:00:00+00:00', ends_at: '2026-11-16T22:00:00+00:00', cancelled: true },
    { day: '2026-11-23', starts_at: '2026-11-23T21:00:00+00:00', ends_at: '2026-11-23T22:00:00+00:00', cancelled: false },
  ],
  updated_at: null,
  ...over,
});

const form = (over: Partial<OfficeHoursForm> = {}): OfficeHoursForm => ({ ...EMPTY_FORM, start: '13:00', location: 'BE 312', ...over });

describe('validate (the backend’s rules)', () => {
  it('passes a complete form', () => {
    expect(validate(form())).toEqual({});
  });

  it('needs a start time on the minute', () => {
    expect(validate(form({ start: '' })).start).toBe('Pick a start time.');
    expect(validate(form({ start: '24:00' })).start).toBe('Pick a start time.');
  });

  it('needs a room or a Zoom link, and either alone is enough', () => {
    expect(validate(form({ location: '  ', zoomUrl: '' })).place).toBe('Give a room or a Zoom link.');
    expect(validate(form({ location: '', zoomUrl: 'https://ucsc.zoom.us/j/1' }))).toEqual({});
  });

  it('holds the room to 120 characters and the note to 500, trimmed', () => {
    expect(validate(form({ location: 'x'.repeat(121) })).location).toMatch(/120/);
    expect(validate(form({ location: ` ${'x'.repeat(120)} ` })).location).toBeUndefined();
    expect(validate(form({ note: 'x'.repeat(501) })).note).toMatch(/500/);
  });

  it.each([
    ['http://ucsc.zoom.us/j/1', 'Enter the full link, like https://ucsc.zoom.us/j/…'],
    ['javascript:alert(1)', 'Enter the full link, like https://ucsc.zoom.us/j/…'],
    ['https:ucsc.zoom.us', 'Enter the full link, like https://ucsc.zoom.us/j/…'],
    ['ucsc.zoom.us/j/1', 'Enter the full link, like https://ucsc.zoom.us/j/…'],
    ['https://ucsc.zoom.us/j/1 2', 'The link can’t contain spaces.'],
    [`https://ucsc.zoom.us/${'x'.repeat(480)}`, 'Keep the link under 500 characters.'],
  ])('refuses %s as a Zoom link', (url, message) => {
    expect(zoomUrlProblem(url)).toBe(message);
  });

  it('takes a full https link, and a blank one as none', () => {
    expect(zoomUrlProblem(' https://ucsc.zoom.us/j/1 ')).toBeNull();
    expect(zoomUrlProblem('')).toBeNull();
  });
});

describe('the request', () => {
  it('trims the text and sends a blank as null', () => {
    expect(toInput(form({ location: ' BE 312 ', zoomUrl: ' ', note: '  Drop in ' }))).toEqual({
      day_of_week: 'monday',
      start_time: '13:00',
      duration_minutes: 60,
      location: 'BE 312',
      zoom_url: null,
      note: 'Drop in',
    });
  });

  it('sends the Zoom link with a lower-case scheme, the rest as typed', () => {
    expect(toInput(form({ zoomUrl: ' HTTPS://ucsc.zoom.us/j/AbC?pwd=XyZ ' })).zoom_url).toBe('https://ucsc.zoom.us/j/AbC?pwd=XyZ');
    expect(zoomUrlProblem('HTTPS://ucsc.zoom.us/j/1')).toBeNull();
  });

  it('sends only what an edit changes', () => {
    const s = slot();
    expect(changesOf(s, formOf(s))).toEqual({});
    expect(changesOf(s, { ...formOf(s), start: '14:00', note: 'New' })).toEqual({ start_time: '14:00', note: 'New' });
    expect(changesOf(s, { ...formOf(s), location: '', zoomUrl: 'https://z.example' })).toEqual({
      location: null,
      zoom_url: 'https://z.example',
    });
  });
});

describe('how a slot reads', () => {
  it('in the campus zone: the day and the range, and no campus line', () => {
    expect(slotWhen(slot(), CAMPUS, CAMPUS, NOW)).toEqual({ day: 'Mondays', time: '1:00 – 2:00 PM', campus: null });
  });

  it('elsewhere: the viewer’s day and clock, with the campus time and day beside them', () => {
    // 1 PM Monday at UTC-8 is 2 AM Tuesday at UTC+5.
    expect(slotWhen(slot(), 'Etc/GMT-5', CAMPUS, NOW)).toEqual({
      day: 'Tuesdays',
      time: '2:00 – 3:00 AM',
      campus: '1:00 – 2:00 PM GMT-8 · Mondays',
    });
  });

  it('with no meetings left: the campus day and time', () => {
    expect(slotWhen(slot({ occurrences: [] }), 'Etc/GMT-5', CAMPUS, NOW)).toEqual({ day: 'Mondays', time: '1:00 PM GMT-8', campus: null });
  });

  it('names each meeting on the cancel-dates list on the viewer’s clock', () => {
    expect(fmtOccurrence('2026-11-16T21:00:00+00:00', CAMPUS)).toBe('Mon, Nov 16 · 1:00 PM');
    expect(fmtOccurrence('2026-11-16T21:00:00+00:00', 'Etc/GMT-5')).toBe('Tue, Nov 17 · 2:00 AM');
  });

  it('puts a plain space before AM/PM, not the narrow or no-break one Intl gives', () => {
    // Built from code points, so the test file holds no invisible character either.
    const oddSpace = new RegExp(`[${String.fromCharCode(0x202f, 0x00a0)}]`);
    const text = fmtOccurrence('2026-11-16T21:00:00+00:00', CAMPUS);
    expect(text).not.toMatch(oddSpace);
    expect(text.split(' ').at(-1)).toBe('PM');
  });

  it('says a length in hours and minutes', () => {
    expect([15, 60, 90, 120].map(fmtLength)).toEqual(['15 min', '1 h', '1 h 30 min', '2 h']);
  });
});

describe('the cancelled dates sent', () => {
  it('leaves out a ticked day that is no longer a meeting, so the backend clears it', () => {
    // Nov 17 is a stale cancellation (a Tuesday from an old day of the week).
    expect(cancellationsToSend(slot(), new Set(['2026-11-23', '2026-11-17', '2026-11-16']), CAMPUS, NOW)).toEqual([
      '2026-11-16',
      '2026-11-23',
    ]);
  });

  it('leaves out a meeting that is already past at the school, as when the dialog stays open overnight', () => {
    // Tue Nov 17, 00:30 at the school: Monday's meeting is yesterday's.
    const late = new Date('2026-11-17T08:30:00Z');
    expect(openOccurrences(slot(), CAMPUS, late).map((o) => o.day)).toEqual(['2026-11-23']);
    expect(cancellationsToSend(slot(), new Set(['2026-11-16', '2026-11-23']), CAMPUS, late)).toEqual(['2026-11-23']);
  });

  it('keeps today’s meeting open to be called off', () => {
    const monday = new Date('2026-11-16T22:00:00Z'); // Mon Nov 16, 2 PM at the school: it has started
    expect(openOccurrences(slot(), CAMPUS, monday).map((o) => o.day)).toEqual(['2026-11-16', '2026-11-23']);
  });
});

describe('problemOf', () => {
  it('shows the backend’s words when it sent some', () => {
    expect(problemOf({ detail: 'You can post at most 10 office hours in a class' }, 'x')).toBe('You can post at most 10 office hours in a class');
    expect(problemOf({ detail: [{ msg: 'bad' }] }, 'Try again.')).toBe('Try again.');
    expect(problemOf(new Error('network'), 'Try again.')).toBe('Try again.');
  });
});
