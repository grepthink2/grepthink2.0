/**
 * What the team page's Discord card and the install's callback route share: the reminder kinds and
 * when each is posted, the team an install was started for, and a failed request's words.
 */
import type { DiscordToggle } from '@/lib/api/types';

/**
 * The reminder kinds, in the card's order, each with when it is posted. The words repeat the "Due"
 * column of "The windows" in docs/agents/discord.md (the backend's fixed times, in the school's zone):
 * change both when a rule there changes. A deadline follows `outbox.reminders.remind_from`.
 */
export const TOGGLES: { key: DiscordToggle; label: string; when: string }[] = [
  { key: 'ta_meetings', label: 'TA meetings', when: '1 hour before' },
  { key: 'team_meetings', label: 'Team meetings', when: '1 hour before' },
  { key: 'final_review', label: 'Final review', when: 'The day before, and 1 hour before' },
  {
    key: 'deadlines',
    label: 'Deadlines',
    when: '9 AM campus time on the last day, or the day before for one closing before 11 AM',
  },
  { key: 'sprints', label: 'Sprint start and end', when: '9 AM that day' },
];

/**
 * Where the team's id waits while the browser is at Discord. It only decides where "Back to your
 * team" points when the install does not finish; the team an install connects comes from the
 * signed state, never from here.
 */
const CONNECTING_KEY = 'grepthink:discord:connecting';
/** An id that can sit in a path: the stored value becomes part of a link. */
const ID = /^[0-9a-zA-Z-]{1,64}$/;

/** Remember the team "Connect Discord" was clicked for. A browser that refuses storage loses only the link back. */
export function rememberConnectingTeam(projectId: string): void {
  try {
    window.sessionStorage.setItem(CONNECTING_KEY, projectId);
  } catch {
    // Private mode, or storage turned off.
  }
}

/** The team the last install was started for in this tab, or null. */
export function recallConnectingTeam(): string | null {
  try {
    const stored = window.sessionStorage.getItem(CONNECTING_KEY);
    return stored && ID.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function forgetConnectingTeam(): void {
  try {
    window.sessionStorage.removeItem(CONNECTING_KEY);
  } catch {
    // Nothing to forget.
  }
}

/**
 * A failed request's words for the person: the backend's `detail` for a refusal it explains (a
 * 4xx or a 502/503 with text), else `fallback`. Never a status code, "Internal server error" or the
 * browser's own "Failed to fetch".
 */
export function problemOf(err: unknown, fallback: string): string {
  const { status, detail } = (err ?? {}) as { status?: unknown; detail?: unknown };
  if (typeof status !== 'number' || typeof detail !== 'string' || !detail) return fallback;
  return (status >= 400 && status < 500) || status === 502 || status === 503 ? detail : fallback;
}
