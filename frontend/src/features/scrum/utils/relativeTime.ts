import { formatDistanceStrict, max } from 'date-fns';

/**
 * "2 hours ago", from `now` (the caller's clock: a component passes useNow's, so the text moves
 * without a reload); empty string when there is no timestamp. What happened after the clock last
 * ticked is "0 seconds ago".
 */
export function relativeTime(iso: string | null | undefined, now: Date): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${formatDistanceStrict(d, max([d, now]))} ago`;
}
