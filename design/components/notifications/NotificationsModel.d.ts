// Intentional addition: NotificationsModel, NOTIFICATION_KINDS — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).

/** A row of GET /api/notifications, with the fields the design asks the API to add (NOTES §3) marked optional. */
export interface AppNotification {
  id: string;
  type: NotificationType | string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  created_at: string;
  /** Who acted (the sender, the requester, who finalized). */
  actor?: { id: string; name: string; image_url?: string | null } | null;
  class?: { id: string; name: string } | null;
  team?: { id: string; name: string } | null;
  /** Messages only: the conversation, so a day of them can group and the row can say where it is from. */
  conversation?: { id: string; name: string; kind: 'team' | 'direct' | 'class' } | null;
}

export type NotificationType =
  | 'message' | 'mention' | 'join_request' | 'join_request_unreviewed' | 'join_rejected' | 'project_created'
  | 'member_removed' | 'document_finalized' | 'upload_roster' | 'email_undeliverable' | 'complete_profile' | 'late_window_opened';

export interface NotificationKind {
  /** Said before the title to a screen reader ("Message", "Join request"). */
  label: string;
  /** The kind tile's glyph key (NotificationIcon). */
  icon: string;
  /** The tile's tint: message · team · attention · deadline · document · neutral. Never the only cue. */
  tone: 'message' | 'team' | 'attention' | 'deadline' | 'document' | 'neutral';
  /** Where a row of this kind opens (brief §8), in words. */
  opens: string;
}

export type NotificationRoute =
  | { path: string; state?: Record<string, unknown>; classId?: string | null }
  | { settings: 'profile' | 'email' }
  | null;

/** One row of the panel: a notification, or a day of messages from one conversation. */
export interface NotificationEntry {
  key: string;
  type: string;
  items: AppNotification[];
  latest: AppNotification;
  ids: string[];
  unreadIds: string[];
  unread: boolean;
  count: number;
  grouped: boolean;
  /** Grouped: "3 messages from Maya Chen and Ravi Patel". */
  title: string;
  /** Grouped: "Ravi Patel: <the latest message>". */
  body: string;
  /** "CSE 115A · Trailhead", "Direct message", "Your account". */
  where: string;
  created_at: string;
  route: NotificationRoute;
  actors?: string[];
}

export const NOTIFICATION_WINDOW_DAYS: 30;
export const NOTIFICATION_UNREAD_CAP: 9;
export const NOTIFICATION_KINDS: Record<NotificationType, NotificationKind>;
export const NOTIFICATION_TYPES: NotificationType[];
export const DAY_BUCKET_LABELS: { today: 'Today'; yesterday: 'Yesterday'; earlier: 'Earlier' };

export function kindOf(type: string): NotificationKind;
export function isUnread(n: AppNotification): boolean;
/** "9+" past the cap. */
export function formatCount(count: number, cap?: number): string;
/** "Notifications" · "Notifications, 12 unread". */
export function bellLabel(unreadCount: number): string;
/** "1 new notification" / "3 new notifications" when the count rose between two reads; null otherwise. */
export function announcement(previous: number | null, next: number): string | null;
export function localDay(iso: string, timeZone?: string): string;
/** "Just now" · "12 min ago" · "3 h ago" · "Nov 12" · "Nov 12, 2025". */
export function formatWhen(iso: string, now: string | number | Date, timeZone?: string): string;
/** "Thu, Nov 19, 2:12 PM" (the <time> title). */
export function formatFull(iso: string, timeZone?: string): string;
export function dayBucket(iso: string, now: string | number | Date, timeZone?: string): 'today' | 'yesterday' | 'earlier';
export function withinWindow(list: AppNotification[], now: string | number | Date, days?: number): AppNotification[];
export function actorName(n: AppNotification): string | null;
export function joinNames(names: string[]): string;
export function whereOf(n: AppNotification): string;
export function routeFor(n: AppNotification): NotificationRoute;
export function groupNotifications(list: AppNotification[], options?: { timeZone?: string; group?: boolean }): NotificationEntry[];
export function entriesFor(list: AppNotification[], view: 'unread' | 'all', options?: { now: string | number | Date; timeZone?: string; group?: boolean }): NotificationEntry[];
export function unreadCountOf(list: AppNotification[]): number;

/** The functions above as one namespace export. */
export const NotificationsModel: {
  NOTIFICATION_KINDS: typeof NOTIFICATION_KINDS; NOTIFICATION_TYPES: typeof NOTIFICATION_TYPES; NOTIFICATION_WINDOW_DAYS: 30; NOTIFICATION_UNREAD_CAP: 9;
  DAY_BUCKET_LABELS: typeof DAY_BUCKET_LABELS; kindOf: typeof kindOf; isUnread: typeof isUnread; formatCount: typeof formatCount; bellLabel: typeof bellLabel;
  announcement: typeof announcement; localDay: typeof localDay; formatWhen: typeof formatWhen; formatFull: typeof formatFull; dayBucket: typeof dayBucket;
  withinWindow: typeof withinWindow; actorName: typeof actorName; joinNames: typeof joinNames; whereOf: typeof whereOf; routeFor: typeof routeFor;
  groupNotifications: typeof groupNotifications; entriesFor: typeof entriesFor; unreadCountOf: typeof unreadCountOf;
};
