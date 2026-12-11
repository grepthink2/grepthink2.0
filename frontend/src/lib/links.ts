/**
 * The check a meeting link goes through before it is sent: a TA slot's Zoom link today. The rule is
 * the API's (backend/app/utils/links.py): a full http(s) address with a host, and no spaces or
 * control characters. lib/externalTasksUrl holds the same rule for a class's tasks link, which also
 * trims and caps the length; this one takes the link as it will be stored.
 */
import { parseExternalTasksUrl } from './externalTasksUrl';

/** What to say beside a link that fails the check (the API's own words). */
export const LINK_ERROR = 'Enter the full link, like https://ucsc.zoom.us/j/…';

/** Whether `url` is a link the API stores: never true for a blank, or with spaces around it. */
export function isHttpLink(url: string): boolean {
  if (typeof url !== 'string' || !url) return false;
  const parsed = parseExternalTasksUrl(url);
  return 'url' in parsed && parsed.url === url;
}

/**
 * The API's words when it refuses `field` with a 422 (FastAPI's list of issues, each message
 * behind "Value error, "), or null when the failure is something else.
 */
export function fieldRefusal(err: unknown, field: string): string | null {
  if (typeof err !== 'object' || err === null) return null;
  const { status, detail } = err as { status?: unknown; detail?: unknown };
  if (status !== 422 || !Array.isArray(detail)) return null;
  const issue = detail.find((entry) => Array.isArray(entry?.loc) && entry.loc.includes(field));
  if (!issue) return null;
  const message = typeof issue.msg === 'string' ? issue.msg.replace(/^Value error,\s*/, '') : '';
  return message || LINK_ERROR;
}
