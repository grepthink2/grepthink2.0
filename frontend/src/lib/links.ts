/**
 * The check a meeting link goes through before it is sent: a TA slot's Zoom link today, and a link in an
 * invitation, which fullLink completes first. The rule is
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

const EMAIL = /^[^\s@/:?#]+@[^\s@/:?#]+\.[^\s@/:?#]+$/;
/** A site with a dot in it, then a port, a path or nothing: a lone word is no site, and "name:" is a scheme. */
const BARE_SITE = /^[^\s/?#:@]+\.[^\s/?#:@]+(:\d+)?([/?#]|$)/;

/**
 * The address a typed link stands for, in full, or null when it stands for none: `docs.example.edu/a`
 * gets its `https://`, and an email address its `mailto:`. A full http(s) or `mailto:` address stays
 * as it is, and any other scheme is refused. An `https://` before either is dropped: a box that opens
 * with one may have the whole address put after it.
 */
export function fullLink(typed: string): string | null {
  const text = typed.trim();
  const rest = text.replace(/^https?:\/\//i, '');
  const link = EMAIL.test(rest) || /^(https?:\/\/|mailto:)/i.test(rest) ? rest : text;
  if (EMAIL.test(link)) return `mailto:${link}`;
  if (/^mailto:/i.test(link)) return EMAIL.test(link.slice('mailto:'.length).split('?')[0]) ? link : null;
  const address = BARE_SITE.test(link) ? `https://${link}` : link;
  return isHttpLink(address) ? address : null;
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
