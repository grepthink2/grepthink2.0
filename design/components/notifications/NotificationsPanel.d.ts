// Intentional addition: NotificationsPanel — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';
import type { AppNotification, NotificationEntry } from './NotificationsModel';

export interface NotificationsPanelProps {
  /** Every notification the answer holds (unread and read); the panel keeps the last 30 days. */
  notifications?: AppNotification[];
  /** @default 'ready' */
  status?: 'loading' | 'ready' | 'failed';
  /** Controlled view; leave it out to let the panel keep its own. */
  view?: 'unread' | 'all';
  /** @default 'unread' */
  defaultView?: 'unread' | 'all';
  onViewChange?: (view: 'unread' | 'all') => void;
  now: string | number | Date;
  timeZone?: string;
  /** Group a day of messages from one conversation into one row. @default true */
  group?: boolean;
  onOpen?: (entry: NotificationEntry) => void;
  onMarkRead?: (entry: NotificationEntry) => void;
  onMarkAllRead?: () => void;
  /** The failed state's "Try again". */
  onRetry?: () => void;
  /** "Notification settings" — opens Settings → Email. */
  onSettings?: () => void;
  /** Focus the first row (else the view switch) on mount — the bell opening it. @default false */
  autoFocus?: boolean;
  /** Id for the "Notifications" h2, so a wrapping dialog can be labelled by it. */
  headingId?: string;
  className?: string;
}

/** The notifications panel: head, Unread · All, the rows under day labels, the settings link; loading, failed, empty. */
export function NotificationsPanel(props: NotificationsPanelProps): React.JSX.Element;
export const NOTIFICATION_VIEWS: ['unread', 'all'];
