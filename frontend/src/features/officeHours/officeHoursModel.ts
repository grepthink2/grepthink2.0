/**
 * Office hours, pure: the form's fields and rules (the backend's, app/office_hours/models.py), the
 * request it sends, and how a slot reads in the viewer's zone with the campus time beside it.
 */
import type { ApiOfficeHours, ApiWeekday, OfficeHoursInput } from '@/lib/api';
import { fmtTimeRange, zoneDiffers, zoneLabel } from '@features/schedule/scheduleModel';

export const LOCATION_MAX = 120;
export const ZOOM_URL_MAX = 500;
export const NOTE_MAX = 500;
/** The most slots one host may hold in a class (the backend answers 409 past it). */
export const MAX_SLOTS = 10;

export const WEEKDAYS: readonly { value: ApiWeekday; label: string; plural: string }[] = [
  { value: 'monday', label: 'Monday', plural: 'Mondays' },
  { value: 'tuesday', label: 'Tuesday', plural: 'Tuesdays' },
  { value: 'wednesday', label: 'Wednesday', plural: 'Wednesdays' },
  { value: 'thursday', label: 'Thursday', plural: 'Thursdays' },
  { value: 'friday', label: 'Friday', plural: 'Fridays' },
  { value: 'saturday', label: 'Saturday', plural: 'Saturdays' },
  { value: 'sunday', label: 'Sunday', plural: 'Sundays' },
];

/** The lengths the form offers, in minutes: the backend takes 15 to 240. */
export const DURATIONS: readonly number[] = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240];

export function fmtLength(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

export interface OfficeHoursForm {
  day: ApiWeekday;
  /** 'HH:MM', campus time. */
  start: string;
  duration: number;
  location: string;
  zoomUrl: string;
  note: string;
}

export type OfficeHoursErrors = Partial<Record<'start' | 'location' | 'zoomUrl' | 'note' | 'place', string>>;

export const EMPTY_FORM: OfficeHoursForm = { day: 'monday', start: '', duration: 60, location: '', zoomUrl: '', note: '' };

export function formOf(slot: ApiOfficeHours): OfficeHoursForm {
  return {
    day: slot.day_of_week,
    start: slot.start_time,
    duration: slot.duration_minutes,
    location: slot.location ?? '',
    zoomUrl: slot.zoom_url ?? '',
    note: slot.note ?? '',
  };
}

/** Control and format characters, surrogates, private use and every kind of space: none belongs in a link. */
const REFUSED_IN_LINK = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zs}\p{Zl}\p{Zp}]/u;

/** Why `raw` is not a Zoom link the backend takes, or null when it is (or is blank). */
export function zoomUrlProblem(raw: string): string | null {
  const url = raw.trim();
  if (!url) return null;
  if (url.length > ZOOM_URL_MAX) return `Keep the link under ${ZOOM_URL_MAX} characters.`;
  if (REFUSED_IN_LINK.test(url)) return 'The link can’t contain spaces.';
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !parsed.hostname || !url.toLowerCase().startsWith('https://')) throw new Error('not https');
  } catch {
    return 'Enter the full link, like https://ucsc.zoom.us/j/…';
  }
  return null;
}

/** The form's problems, field by field; empty when it can be sent. */
export function validate(form: OfficeHoursForm): OfficeHoursErrors {
  const errors: OfficeHoursErrors = {};
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.start)) errors.start = 'Pick a start time.';
  if (form.location.trim().length > LOCATION_MAX) errors.location = `Keep the room under ${LOCATION_MAX} characters.`;
  const zoom = zoomUrlProblem(form.zoomUrl);
  if (zoom) errors.zoomUrl = zoom;
  if (form.note.trim().length > NOTE_MAX) errors.note = `Keep the note under ${NOTE_MAX} characters.`;
  if (!form.location.trim() && !form.zoomUrl.trim()) errors.place = 'Give a room or a Zoom link.';
  return errors;
}

/** The request body: text trimmed, blanks as null. */
export function toInput(form: OfficeHoursForm): OfficeHoursInput {
  const text = (v: string): string | null => v.trim() || null;
  return {
    day_of_week: form.day,
    start_time: form.start,
    duration_minutes: form.duration,
    location: text(form.location),
    zoom_url: text(form.zoomUrl),
    note: text(form.note),
  };
}

/** Only the fields an edit changes (PATCH sends no more). */
export function changesOf(slot: ApiOfficeHours, form: OfficeHoursForm): Partial<OfficeHoursInput> {
  const next = toInput(form);
  const before: OfficeHoursInput = {
    day_of_week: slot.day_of_week,
    start_time: slot.start_time,
    duration_minutes: slot.duration_minutes,
    location: slot.location,
    zoom_url: slot.zoom_url,
    note: slot.note,
  };
  const out: Partial<OfficeHoursInput> = {};
  for (const key of Object.keys(next) as (keyof OfficeHoursInput)[]) {
    if (next[key] !== before[key]) (out as Record<string, unknown>)[key] = next[key];
  }
  return out;
}

const weekdayIn = (iso: string, zone: string): string =>
  new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long' }).format(new Date(iso));

/** "1:00 PM" from 'HH:MM'. */
function fmtClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * When a slot meets, as the viewer reads it: { day: 'Mondays', time: '1:00 – 2:00 PM', campus }.
 * Day and time are the next meeting's in the viewer's zone (they can fall on another weekday than
 * campus's); `campus` is "1:00 – 2:00 PM PT · Mondays" when the viewer's clock differs from campus's,
 * else null. A slot with no meetings left reads in campus time.
 */
export function slotWhen(
  slot: ApiOfficeHours,
  zone: string,
  schoolZone: string,
  now: Date,
): { day: string; time: string; campus: string | null } {
  const plural = (name: string): string => `${name}s`;
  const next = slot.occurrences[0];
  if (!next) {
    const label = WEEKDAYS.find((d) => d.value === slot.day_of_week)?.plural ?? slot.day_of_week;
    return { day: label, time: `${fmtClock(slot.start_time)} ${zoneLabel(schoolZone, now)}`, campus: null };
  }
  const span = { startsAt: next.starts_at, endsAt: next.ends_at };
  const differs = zoneDiffers(zone, schoolZone, next.starts_at);
  return {
    day: plural(weekdayIn(next.starts_at, zone)),
    time: fmtTimeRange(span, zone),
    campus: differs
      ? `${fmtTimeRange(span, schoolZone)} ${zoneLabel(schoolZone, next.starts_at)} · ${plural(weekdayIn(next.starts_at, schoolZone))}`
      : null,
  };
}

/** "Mon, Nov 16 · 1:00 PM" for a meeting on the cancel-dates list, in the viewer's zone. */
export function fmtOccurrence(startsAt: string, zone: string): string {
  const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(startsAt));
  const time = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
    .format(new Date(startsAt))
    .replace(/[  ]/g, ' ');
  return `${day} · ${time}`;
}

/** A failed request's words for the person: the backend's `detail` when it is text. */
export function problemOf(err: unknown, fallback: string): string {
  const detail = (err as { detail?: unknown } | null)?.detail;
  return typeof detail === 'string' && detail ? detail : fallback;
}
