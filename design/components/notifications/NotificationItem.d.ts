// Intentional addition: NotificationItem, NotificationIcon — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';
import type { NotificationEntry } from './NotificationsModel';

export interface NotificationItemProps {
  /** One entry from `groupNotifications`: a notification, or a day of messages from one conversation. */
  entry: NotificationEntry;
  /** The clock (the codebase passes `useNow()`; galleries pin it). */
  now: string | number | Date;
  /** The viewer's zone. @default the browser's */
  timeZone?: string;
  /** The roving tab stop: only the active row's button and its "Mark read" are in the tab order. @default false */
  active?: boolean;
  /** The row's position in the panel's list (`data-row`), for the panel's arrow keys. */
  index?: number;
  /** Open the row: the host marks it read and navigates (NotificationsModel.routeFor). */
  onOpen?: (entry: NotificationEntry) => void;
  /** Mark the row read without opening it (every id in a group). */
  onMarkRead?: (entry: NotificationEntry) => void;
  /** The panel's ↑ ↓ Home End handler. */
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
  className?: string;
}

export interface NotificationIconProps {
  type: string;
  /** md 32px (rows) · sm 24px. @default 'md' */
  size?: 'md' | 'sm';
  className?: string;
}

/** One row of the notifications panel: the kind tile, title, body, where · when, the unread dot and "Mark read". */
export function NotificationItem(props: NotificationItemProps): React.JSX.Element;
/** The kind tile: a lucide outline on a soft tint (decorative; the row says the kind in words). */
export function NotificationIcon(props: NotificationIconProps): React.JSX.Element;
