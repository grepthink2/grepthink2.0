// Intentional addition: NotificationsBell — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';
import type { AppNotification, NotificationEntry } from './NotificationsModel';

export interface NotificationsBellProps {
  notifications?: AppNotification[];
  /** The answer's `unread_count`; computed from `notifications` (the last 30 days) when left out. */
  unreadCount?: number;
  /** @default 'ready' */
  status?: 'loading' | 'ready' | 'failed';
  now: string | number | Date;
  timeZone?: string;
  /** @default true */
  group?: boolean;
  /** A row opened: mark it read and navigate. The panel closes first. */
  onOpen?: (entry: NotificationEntry) => void;
  onMarkRead?: (entry: NotificationEntry) => void;
  onMarkAllRead?: () => void;
  onRetry?: () => void;
  /** "Notification settings": Settings → Email. The panel closes first. */
  onSettings?: () => void;
  /** Told when the panel opens and closes (prefetch the list on open). */
  onOpenChange?: (open: boolean) => void;
  /** Open on mount (galleries). @default false */
  defaultOpen?: boolean;
  /** @default 'unread' */
  defaultView?: 'unread' | 'all';
  className?: string;
}

/** The header's bell: IconButton raised + UnreadBadge (9+) + Popover holding NotificationsPanel; a polite count announcement. */
export function NotificationsBell(props: NotificationsBellProps): React.JSX.Element;
