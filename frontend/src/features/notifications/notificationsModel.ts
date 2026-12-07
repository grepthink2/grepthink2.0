/**
 * The notifications panel's pure logic: what kind a notification is, where it is from, when it
 * happened, which row it is in, how a message row is worded and where it opens. No React and no clock
 * of its own: what needs the time or a zone takes them, so the components pass `useNow()` and the
 * viewer's zone, and tests pin both.
 */
import type { ApiNotification } from '@/lib/api';

/** The panel's two views: every unread notification, or the last 30 days, read and unread. */
export type NotificationView = 'unread' | 'all';

/** How far back All reaches (the server's window). */
export const NOTIFICATION_WINDOW_DAYS = 30;
/** The bell's badge shows "9+" past this; its name carries the real number. */
export const NOTIFICATION_UNREAD_CAP = 9;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The kind tile's tint. It groups kinds; the icon and the spoken label carry the kind itself. */
export type NotificationTone = 'message' | 'team' | 'attention' | 'deadline' | 'document' | 'neutral';

/** The tile's lucide icon, by key (NotificationIcon maps each to its component). */
export type NotificationIconKey =
  | 'message' | 'mention' | 'userPlus' | 'userSearch' | 'userX' | 'folderPlus' | 'userMinus' | 'fileCheck'
  | 'roster' | 'mailX' | 'userPen' | 'lateWindow' | 'bell';

export interface NotificationKind {
  /** Said before the title to a screen reader ("Message", "Join request"). */
  label: string;
  icon: NotificationIconKey;
  tone: NotificationTone;
}

export const NOTIFICATION_KINDS: Record<ApiNotification['type'], NotificationKind> = {
  message: { label: 'Message', icon: 'message', tone: 'message' },
  mention: { label: 'Mention', icon: 'mention', tone: 'message' },
  join_request: { label: 'Join request', icon: 'userPlus', tone: 'team' },
  join_request_unreviewed: { label: 'Join request to review', icon: 'userSearch', tone: 'attention' },
  join_rejected: { label: 'Join request declined', icon: 'userX', tone: 'team' },
  project_created: { label: 'New team', icon: 'folderPlus', tone: 'team' },
  member_removed: { label: 'Teammate left', icon: 'userMinus', tone: 'team' },
  document_finalized: { label: 'Document handed in', icon: 'fileCheck', tone: 'document' },
  upload_roster: { label: 'Roster missing', icon: 'roster', tone: 'attention' },
  email_undeliverable: { label: 'Email not delivered', icon: 'mailX', tone: 'attention' },
  complete_profile: { label: 'Profile', icon: 'userPen', tone: 'neutral' },
  late_window_opened: { label: 'Late window', icon: 'lateWindow', tone: 'deadline' },
};

const FALLBACK_KIND: NotificationKind = { label: 'Notification', icon: 'bell', tone: 'neutral' };

export function kindOf(type: string): NotificationKind {
  return (NOTIFICATION_KINDS as Record<string, NotificationKind>)[type] ?? FALLBACK_KIND;
}

export const isUnread = (n: Pick<ApiNotification, 'read_at'>): boolean => !n.read_at;

/* ── The bell ─────────────────────────────────────────────────────────────── */

/** The bell's name: "Notifications", or "Notifications, 12 unread" with the real number. */
export function bellLabel(unreadCount: number): string {
  return unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';
}

/**
 * What the bell's polite live region says when the count rose between two reads: "1 new
 * notification", "3 new notifications". Null on the first read (`previous` null), and when the count
 * fell or stayed.
 */
export function announcement(previous: number | null, next: number): string | null {
  if (previous == null || next <= previous) return null;
  const added = next - previous;
  return added === 1 ? '1 new notification' : `${added} new notifications`;
}

/* ── Time, in the viewer's zone ───────────────────────────────────────────── */

const formats = new Map<string, Intl.DateTimeFormat>();
function format(timeZone: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone ?? ''}|${JSON.stringify(options)}`;
  let found = formats.get(key);
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', { ...options, ...(timeZone ? { timeZone } : {}) });
    formats.set(key, found);
  }
  return found;
}

/** The calendar day of an instant in `timeZone` (the viewer's when undefined): "2026-11-19". */
export function localDay(iso: string | Date, timeZone?: string): string {
  const parts = format(timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** "Just now", "12 min ago", "3 h ago" under a day; then the date ("Nov 12", "Nov 12, 2025" in another year). */
export function formatWhen(iso: string, now: Date, timeZone?: string): string {
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime());
  if (diff < MINUTE_MS) return 'Just now';
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)} min ago`;
  if (diff < DAY_MS) return `${Math.floor(diff / HOUR_MS)} h ago`;
  const sameYear = localDay(iso, timeZone).slice(0, 4) === localDay(now, timeZone).slice(0, 4);
  const options: Intl.DateTimeFormatOptions = sameYear
    ? { month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' };
  return format(timeZone, options).format(new Date(iso));
}

/** The full time, for the `<time>` element's title: "Thu, Nov 19, 2:12 PM". */
export function formatFull(iso: string, timeZone?: string): string {
  return format(timeZone, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    .format(new Date(iso));
}

export type DayBucket = 'today' | 'yesterday' | 'earlier';
export const DAY_BUCKET_LABELS: Record<DayBucket, string> = { today: 'Today', yesterday: 'Yesterday', earlier: 'Earlier' };

/** Today, Yesterday or Earlier, by the viewer's calendar. */
export function dayBucket(iso: string, now: Date, timeZone?: string): DayBucket {
  const days = dayNumber(localDay(now, timeZone)) - dayNumber(localDay(iso, timeZone));
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return 'earlier';
}

/* ── Who, where ───────────────────────────────────────────────────────────── */

/**
 * Who sent a message: the actor's name, or the name in an older row's "New message from …" title.
 * Null when neither names anyone ("Someone" is no name).
 */
export function senderOf(n: ApiNotification): string | null {
  if (n.actor?.name) return n.actor.name;
  const match = /^New message from (.+)$/.exec(n.title ?? '');
  const name = match?.[1];
  return name && name !== 'Someone' ? name : null;
}

/**
 * Where a notification is from: "CSE 115A · Trailhead", "Direct message", "Your account". A team
 * channel is named by its conversation ("Trailhead · TAs"). Empty for a row written before
 * notifications recorded it.
 */
export function whereOf(n: ApiNotification): string {
  if (n.type === 'complete_profile') return 'Your account';
  if (n.conversation?.kind === 'direct') return 'Direct message';
  const place = n.conversation?.kind === 'team' && n.conversation.name ? n.conversation.name : n.team?.name;
  return [n.class?.name, place].filter(Boolean).join(' · ');
}

/* ── Where a row opens ────────────────────────────────────────────────────── */

export type NotificationRoute =
  /** A page; a class notice names the class to select first (`classId`). */
  | { kind: 'page'; path: string; state?: { openRequests: true }; classId?: string }
  | { kind: 'settings'; section: 'profile' }
  | null;

/** The card a mention is on, from its `entity_id` ("<project id>:<story or task id>"). */
function mentionRoute(n: ApiNotification): NotificationRoute {
  const [projectId, cardId, ...rest] = (n.entity_id ?? '').split(':');
  const param = n.entity_type === 'scrum_task' ? 'task' : n.entity_type === 'scrum_story' ? 'story' : null;
  if (projectId && cardId && rest.length === 0 && param) {
    return { kind: 'page', path: `/app/projects/${projectId}/board?${param}=${encodeURIComponent(cardId)}` };
  }
  return n.team ? { kind: 'page', path: `/app/projects/${n.team.id}/board` } : null;
}

/** Where a notification opens, or null when there is nowhere to go. */
export function routeFor(n: ApiNotification): NotificationRoute {
  const id = n.entity_id;
  switch (n.type) {
    case 'message':
      return id ? { kind: 'page', path: `/app/messages/${id}` } : null;
    case 'mention':
      return mentionRoute(n);
    case 'join_request':
    case 'join_rejected':
      return { kind: 'page', path: '/app/home', state: { openRequests: true } };
    case 'join_request_unreviewed':
    case 'project_created':
    case 'member_removed': {
      const projectId = n.entity_type === 'project' && id ? id : n.team?.id;
      return projectId ? { kind: 'page', path: `/app/projects/${projectId}` } : null;
    }
    case 'document_finalized':
      return id ? { kind: 'page', path: `/app/documents/${id}` } : null;
    case 'upload_roster':
    case 'email_undeliverable':
      return id ? { kind: 'page', path: '/app/roster', classId: id } : null;
    case 'late_window_opened':
      return id ? { kind: 'page', path: '/app/assignments', classId: id } : null;
    case 'complete_profile':
      return { kind: 'settings', section: 'profile' };
    default:
      return null;
  }
}

/* ── Entries: the panel's rows ────────────────────────────────────────────── */

/** One row of the panel: a notification, or in All a conversation's rows of one local day. */
export interface NotificationEntry {
  key: string;
  type: ApiNotification['type'];
  /** Newest first. */
  items: ApiNotification[];
  latest: ApiNotification;
  ids: string[];
  unreadIds: string[];
  unread: boolean;
  /** More than one notification folded into this row. */
  grouped: boolean;
  /** How many messages a message row stands for; 1 for anything else. */
  count: number;
  title: string;
  /** The body as written (a message's is Markdown). */
  body: string;
  /** A row of several messages shows the latest with its sender: "Ravi Patel: …". */
  sender: string | null;
  where: string;
  created_at: string;
  route: NotificationRoute;
}

/** Newest first; rows that share an instant by id, as the server pages them. */
function newestFirst(a: ApiNotification, b: ApiNotification): number {
  const t = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  if (t !== 0) return t;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * A message row's title. One message keeps the row's own ("New message from Ravi Patel"); more are
 * worded from the count: "3 new messages in Trailhead" for a team channel, "3 new messages from Ravi
 * Patel" for a direct message ("3 messages …" once read).
 */
function messagesTitle(count: number, latest: ApiNotification, sender: string | null, unread: boolean): string {
  const messages = `${count} ${unread ? 'new ' : ''}messages`;
  const conversation = latest.conversation;
  if (conversation?.kind === 'team' && conversation.name) return `${messages} in ${conversation.name}`;
  return sender ? `${messages} from ${sender}` : messages;
}

function entryOf(items: ApiNotification[], key: string): NotificationEntry {
  const latest = items[0];
  const unreadIds = items.filter(isUnread).map((n) => n.id);
  const unread = unreadIds.length > 0;
  const isMessage = latest.type === 'message';
  const count = isMessage ? items.reduce((sum, n) => sum + Math.max(1, n.message_count ?? 1), 0) : 1;
  const several = isMessage && count > 1;
  const sender = several ? senderOf(latest) : null;
  return {
    key,
    type: latest.type,
    items,
    latest,
    ids: items.map((n) => n.id),
    unreadIds,
    unread,
    grouped: items.length > 1,
    count,
    title: several ? messagesTitle(count, latest, sender, unread) : latest.title,
    body: latest.body,
    sender,
    where: whereOf(latest),
    created_at: latest.created_at,
    route: routeFor(latest),
  };
}

/**
 * The rows a view lists, newest first. Unread lists each unread notification. All lists every
 * notification loaded, and folds a conversation's message rows of one local day (in `timeZone`) into
 * one row; nothing else is folded.
 */
export function entriesFor(
  list: ApiNotification[],
  view: NotificationView,
  { timeZone }: { timeZone?: string } = {},
): NotificationEntry[] {
  const sorted = (view === 'unread' ? list.filter(isUnread) : [...list]).sort(newestFirst);
  const groups = new Map<string, ApiNotification[]>();
  for (const n of sorted) {
    const key =
      view === 'all' && n.type === 'message' && n.entity_id
        ? `conversation:${n.entity_id}:${localDay(n.created_at, timeZone)}`
        : n.id;
    const group = groups.get(key);
    if (group) group.push(n);
    else groups.set(key, [n]);
  }
  return Array.from(groups, ([key, items]) => entryOf(items, items.length > 1 ? key : items[0].id));
}

export interface NotificationSection {
  bucket: DayBucket;
  label: string;
  /** Each entry with its index in the whole list (the panel's keyboard counts across sections). */
  rows: { entry: NotificationEntry; index: number }[];
}

/** The entries under their day labels (Today, Yesterday, Earlier), in order. */
export function sectionsOf(entries: NotificationEntry[], now: Date, timeZone?: string): NotificationSection[] {
  const sections: NotificationSection[] = [];
  entries.forEach((entry, index) => {
    const bucket = dayBucket(entry.created_at, now, timeZone);
    let last = sections[sections.length - 1];
    if (!last || last.bucket !== bucket) {
      last = { bucket, label: DAY_BUCKET_LABELS[bucket], rows: [] };
      sections.push(last);
    }
    last.rows.push({ entry, index });
  });
  return sections;
}
