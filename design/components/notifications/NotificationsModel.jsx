/**
 * The notifications layer's pure logic (header notifications, 2026-11-19) — ports as
 * `features/notifications/notificationsModel.ts`. No React, no clock of its own: every function that
 * needs "now" or a zone takes them, so the galleries can pin both and the app passes `useNow()` and the
 * viewer's zone.
 *
 * - NOTIFICATION_KINDS: every `type` the backend sends (brief §8, plus `mention` and `late_window_opened`,
 *   which the checkout sends as types of their own) → its label (said before the title to a screen reader),
 *   its icon, its tone (the tile's tint: an extra cue, never the only one) and where it opens.
 * - groupNotifications: messages from one conversation on one local day become one entry; everything else
 *   stays one entry per notification. An entry always carries `ids` / `unreadIds`, so "Mark read" and
 *   opening work the same on a single item and a group.
 * - formatWhen: "Just now", "12 min ago", "3 h ago" under a day; a date after ("Nov 12", "Nov 12, 2025").
 */

export const NOTIFICATION_WINDOW_DAYS = 30;
export const NOTIFICATION_UNREAD_CAP = 9;
const DAY_MS = 86400000;

export const NOTIFICATION_KINDS = {
  message:                 { label: 'Message',                    icon: 'message',   tone: 'message',   opens: 'The conversation' },
  mention:                 { label: 'Mention',                    icon: 'mention',   tone: 'message',   opens: 'The card on the team’s board' },
  join_request:            { label: 'Join request',               icon: 'userPlus',  tone: 'team',      opens: 'Home, with its join requests open' },
  join_request_unreviewed: { label: 'Join request to review',     icon: 'userSearch', tone: 'attention', opens: 'The team’s page' },
  join_rejected:           { label: 'Join request declined',      icon: 'userX',     tone: 'team',      opens: 'Home, with its join requests open' },
  project_created:         { label: 'New team',                   icon: 'folderPlus', tone: 'team',     opens: 'The team’s page' },
  member_removed:          { label: 'Teammate left',              icon: 'userMinus', tone: 'team',      opens: 'The team’s page' },
  document_finalized:      { label: 'Document handed in',         icon: 'fileCheck', tone: 'document',  opens: 'The document' },
  upload_roster:           { label: 'Roster missing',             icon: 'roster',    tone: 'attention', opens: 'The class’s Roster page' },
  email_undeliverable:     { label: 'Email not delivered',        icon: 'mailX',     tone: 'attention', opens: 'The class’s Roster page' },
  complete_profile:        { label: 'Profile',                    icon: 'userPen',   tone: 'neutral',   opens: 'Settings' },
  late_window_opened:      { label: 'Late window',                icon: 'lateWindow', tone: 'deadline', opens: 'The class’s Assignments page' },
};
export const NOTIFICATION_TYPES = Object.keys(NOTIFICATION_KINDS);
const FALLBACK_KIND = { label: 'Notification', icon: 'bell', tone: 'neutral', opens: 'Nothing' };

export function kindOf(type) {
  return NOTIFICATION_KINDS[type] || FALLBACK_KIND;
}

export const isUnread = (n) => !n.read_at;

/** The count shown on the bell: "9+" past the cap. The accessible name always carries the real number. */
export function formatCount(count, cap = NOTIFICATION_UNREAD_CAP) {
  return count > cap ? `${cap}+` : String(count);
}

/** The bell's name: "Notifications" or "Notifications, 12 unread". */
export function bellLabel(unreadCount) {
  return unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';
}

/** What the polite live region says when the count goes up between two reads; null otherwise (and on the first read). */
export function announcement(previous, next) {
  if (previous == null || next <= previous) return null;
  const added = next - previous;
  return added === 1 ? '1 new notification' : `${added} new notifications`;
}

/* ── Time, in the viewer's zone ─────────────────────────────────────────────── */

const fmtCache = {};
function fmt(timeZone, opts) {
  const key = `${timeZone || ''}|${JSON.stringify(opts)}`;
  if (!fmtCache[key]) fmtCache[key] = new Intl.DateTimeFormat('en-US', { ...opts, ...(timeZone ? { timeZone } : {}) });
  return fmtCache[key];
}

/** "2026-11-19" for an instant, in `timeZone`. */
export function localDay(iso, timeZone) {
  const parts = fmt(timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function dayNumber(day) {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** Relative under a day ("Just now", "12 min ago", "3 h ago"), then the date ("Nov 12", or "Nov 12, 2025" in another year). */
export function formatWhen(iso, now, timeZone) {
  const t = new Date(iso).getTime();
  const n = new Date(now).getTime();
  const diff = Math.max(0, n - t);
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} min ago`;
  if (diff < DAY_MS) return `${Math.floor(diff / 3600000)} h ago`;
  const sameYear = localDay(iso, timeZone).slice(0, 4) === localDay(now, timeZone).slice(0, 4);
  return fmt(timeZone, sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
}

/** The full time for the `<time>` element's title: "Thu, Nov 19, 2:12 PM". */
export function formatFull(iso, timeZone) {
  return fmt(timeZone, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

/** 'today' | 'yesterday' | 'earlier', by the viewer's calendar. */
export function dayBucket(iso, now, timeZone) {
  const d = dayNumber(localDay(now, timeZone)) - dayNumber(localDay(iso, timeZone));
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  return 'earlier';
}
export const DAY_BUCKET_LABELS = { today: 'Today', yesterday: 'Yesterday', earlier: 'Earlier' };

/** The last `NOTIFICATION_WINDOW_DAYS` days, newest first. */
export function withinWindow(list, now, days = NOTIFICATION_WINDOW_DAYS) {
  const floor = new Date(now).getTime() - days * DAY_MS;
  return list.filter((n) => new Date(n.created_at).getTime() >= floor)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/* ── Who, where ─────────────────────────────────────────────────────────────── */

/** The person who acted: the `actor` the design asks the API for, or today's "New message from …" title. */
export function actorName(n) {
  if (n.actor && n.actor.name) return n.actor.name;
  const m = /^New message from (.+)$/.exec(n.title || '');
  return m ? m[1] : null;
}

/** "Maya Chen" · "Maya Chen and Ravi Patel" · "Maya Chen, Ravi Patel and 2 others". */
export function joinNames(names) {
  const list = names.filter(Boolean);
  if (list.length <= 1) return list[0] || 'Someone';
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  const rest = list.length - 2;
  return `${list[0]}, ${list[1]} and ${rest} other${rest === 1 ? '' : 's'}`;
}

/** Where a notification is from: "CSE 115A · Trailhead", "Direct message", "Your account". */
export function whereOf(n) {
  if (n.type === 'complete_profile') return 'Your account';
  if (n.conversation && n.conversation.kind === 'direct') return 'Direct message';
  const team = n.team ? n.team.name : (n.conversation && n.conversation.kind !== 'class' ? n.conversation.name : null);
  const channel = n.conversation && n.conversation.kind === 'class' ? n.conversation.name : null;
  return [n.class ? n.class.name : null, team || channel].filter(Boolean).join(' · ');
}

/* ── Where an item opens (brief §8) ─────────────────────────────────────────── */

/**
 * `{ path, state?, classId? }` for a page (classId: the class to select first, for the class notices), or
 * `{ settings: 'profile' }` for Settings, or null when there is nowhere to go.
 */
export function routeFor(n) {
  const id = n.entity_id;
  switch (n.type) {
    case 'message': return id ? { path: `/app/messages/${id}` } : null;
    case 'mention': return n.team ? { path: `/app/projects/${n.team.id}/board`, state: { openCard: id } } : null;
    case 'join_request':
    case 'join_rejected': return { path: '/app/home', state: { openRequests: true } };
    case 'join_request_unreviewed':
    case 'project_created':
    case 'member_removed': return id ? { path: `/app/projects/${id}` } : null;
    case 'document_finalized': return id ? { path: `/app/documents/${id}` } : null;
    case 'upload_roster':
    case 'email_undeliverable': return { path: '/app/roster', classId: id };
    case 'late_window_opened': return { path: '/app/assignments', classId: id };
    case 'complete_profile': return { settings: 'profile' };
    default: return null;
  }
}

/* ── Entries: one per notification, or one per conversation-day for messages ─── */

function entryOf(items, timeZone) {
  const latest = items[0];
  const unreadIds = items.filter(isUnread).map((n) => n.id);
  const base = {
    key: items.length > 1 ? `group:${latest.entity_id}:${localDay(latest.created_at, timeZone)}` : latest.id,
    type: latest.type,
    items,
    latest,
    ids: items.map((n) => n.id),
    unreadIds,
    unread: unreadIds.length > 0,
    count: items.length,
    created_at: latest.created_at,
    where: whereOf(latest),
    route: routeFor(latest),
  };
  if (items.length === 1) return { ...base, grouped: false, title: latest.title, body: latest.body };
  const names = [];
  items.forEach((n) => { const a = actorName(n); if (a && !names.includes(a)) names.push(a); });
  const latestActor = actorName(latest);
  return {
    ...base,
    grouped: true,
    actors: names,
    title: `${items.length} messages from ${joinNames(names)}`,
    body: latestActor ? `${latestActor}: ${latest.body}` : latest.body,
  };
}

/**
 * Newest first. `message` items of one conversation on one local day group into one entry (opening it opens the
 * conversation and marks the whole group read); every other kind — mentions included, which are addressed to the
 * reader — stays one entry each.
 */
export function groupNotifications(list, { timeZone, group = true } = {}) {
  const sorted = [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const groups = new Map();
  const order = [];
  sorted.forEach((n) => {
    const key = group && n.type === 'message' && n.entity_id ? `m:${n.entity_id}:${localDay(n.created_at, timeZone)}` : `n:${n.id}`;
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key).push(n);
  });
  return order.map((k) => entryOf(groups.get(k), timeZone));
}

/** The entries a view lists: `unread` → only unread notifications (grouped among themselves); `all` → the window. */
export function entriesFor(list, view, { now, timeZone, group = true } = {}) {
  const inWindow = withinWindow(list, now);
  const source = view === 'unread' ? inWindow.filter(isUnread) : inWindow;
  return groupNotifications(source, { timeZone, group });
}

export function unreadCountOf(list) {
  return list.filter(isUnread).length;
}

export const NotificationsModel = {
  NOTIFICATION_KINDS, NOTIFICATION_TYPES, NOTIFICATION_WINDOW_DAYS, NOTIFICATION_UNREAD_CAP, DAY_BUCKET_LABELS,
  kindOf, isUnread, formatCount, bellLabel, announcement, localDay, formatWhen, formatFull, dayBucket, withinWindow,
  actorName, joinNames, whereOf, routeFor, groupNotifications, entriesFor, unreadCountOf,
};
