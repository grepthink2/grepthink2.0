import { API_BASE_URL } from '@/lib/api/client';

/**
 * The link a calendar app subscribes to: the feed's path on the API's origin (`VITE_API_URL` in a
 * production build), else on this page's, where the dev server passes `/api` on to the backend.
 */
export function feedUrl(path: string, apiBase: string = API_BASE_URL): string {
  return new URL(path, apiBase || window.location.origin).toString();
}

const UNITS: [limitMs: number, unitMs: number, name: string][] = [
  [3_600_000, 60_000, 'minute'],
  [86_400_000, 3_600_000, 'hour'],
  [Infinity, 86_400_000, 'day'],
];

/**
 * "Not checked yet", or how long ago a calendar app last read the feed: "just now", "5 minutes ago",
 * "2 hours ago", "3 days ago" (whole units, rounded down).
 */
export function lastCheckedText(iso: string | null, now: Date): string {
  const then = iso ? new Date(iso) : null;
  if (!then || Number.isNaN(then.getTime())) return 'Not checked yet';
  const ago = now.getTime() - then.getTime();
  if (ago < 60_000) return 'just now';
  const [, unitMs, name] = UNITS.find(([limitMs]) => ago < limitMs)!;
  const count = Math.floor(ago / unitMs);
  return `${count} ${name}${count === 1 ? '' : 's'} ago`;
}
