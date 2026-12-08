import React from 'react';
import { IconButton } from '../primitives/IconButton.jsx';
import { NewDot } from '../display/NewDot.jsx';
import { kindOf, formatWhen, formatFull } from './NotificationsModel.jsx';

const G = ({ size = 16, children }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;

/* lucide outlines, drawn here because the design side has no lucide-react (the codebase imports them by these names). */
const KIND_GLYPHS = {
  message: <><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" /><path d="M7 11h10" /><path d="M7 15h6" /><path d="M7 7h8" /></>, // MessageSquareText
  mention: <><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" /></>, // AtSign
  userPlus: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6" /><path d="M22 11h-6" /></>, // UserPlus
  userSearch: <><circle cx="10" cy="8" r="5" /><path d="M2 21a8 8 0 0 1 10.434-7.62" /><circle cx="18" cy="18" r="3" /><path d="m22 22-1.9-1.9" /></>, // UserRoundSearch
  userX: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="m17 8 5 5" /><path d="m22 8-5 5" /></>, // UserX
  folderPlus: <><path d="M12 10v6" /><path d="M9 13h6" /><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" /></>, // FolderPlus
  userMinus: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 11h-6" /></>, // UserMinus
  fileCheck: <><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="m9 15 2 2 4-4" /></>, // FileCheck
  roster: <><rect width="8" height="4" x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4" /><path d="M12 16h4" /><path d="M8 11h.01" /><path d="M8 16h.01" /></>, // ClipboardList
  mailX: <><path d="M22 12.532V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8.792" /><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /><path d="m16.5 16.5 5 5" /><path d="m21.5 16.5-5 5" /></>, // MailX
  userPen: <><path d="M11.5 15H7a4 4 0 0 0-4 4v2" /><path d="M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" /><circle cx="10" cy="7" r="4" /></>, // UserPen
  lateWindow: <><path d="M16 2v3" /><path d="M17 15.5v1.7l1 .625" /><path d="M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935" /><path d="M3 9h9.873" /><path d="M8 2v3" /><circle cx="17" cy="17" r="5" /></>, // CalendarClock
  bell: <><path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /></>, // Bell
};
const CheckGlyph = () => <G><path d="M20 6 9 17l-5-5" /></G>;

/**
 * The 32px tile that says what kind a notification is: a lucide outline on a soft tint. The icon carries the kind
 * (every type has its own); the tint only groups them (messages blue, team green, things to act on amber, documents
 * purple, the account grey). Decorative — the row says the kind in words to a screen reader.
 */
export function NotificationIcon({ type, size = 'md', className = '' }) {
  const kind = kindOf(type);
  return (
    <span className={['gt-notif-kind', `gt-notif-kind--${kind.tone}`, size === 'sm' ? 'gt-notif-kind--sm' : '', className].filter(Boolean).join(' ')} aria-hidden="true">
      <G size={size === 'sm' ? 14 : 16}>{KIND_GLYPHS[kind.icon] || KIND_GLYPHS.bell}</G>
    </span>
  );
}

/**
 * One row of the notifications panel (2026-11-19): a single notification, or a day of messages from one conversation
 * (an entry from `groupNotifications`). The row is a button that opens the item; an unread row adds the blue NewDot
 * at its left edge, a semibold title and a "Mark read" IconButton (`sm`, ghost, the lucide `Check`) at its end.
 * Read rows keep their place in All, in the regular weight. The kind is a tile *and* words: the button is named
 * "Message, unread: New message from Maya Chen" and described by the body and the "where · when" line.
 *
 * Focus is roving (the panel owns it): only the active row's button and its "Mark read" are in the tab order;
 * the panel moves focus with ↑ ↓ Home End, finding rows by `data-row`. `onKeyDown` is the panel's.
 */
export function NotificationItem({
  entry, now, timeZone, active = false, index, onOpen, onMarkRead, onKeyDown, className = '',
}) {
  const id = React.useId();
  const kind = kindOf(entry.type);
  const when = formatWhen(entry.created_at, now, timeZone);
  const cls = [
    'gt-notif',
    entry.unread ? 'gt-notif--unread' : 'gt-notif--read',
    entry.grouped ? 'gt-notif--group' : '',
    className,
  ].filter(Boolean).join(' ');
  return (
    <li className={cls} data-row={index}>
      {entry.unread && <NewDot className="gt-notif__dot" />}
      <button
        type="button"
        className="gt-notif__main"
        tabIndex={active ? 0 : -1}
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-b ${id}-m`}
        onClick={() => onOpen && onOpen(entry)}
        onKeyDown={onKeyDown}
      >
        <NotificationIcon type={entry.type} />
        <span className="gt-notif__text">
          <span className="gt-notif__title" id={`${id}-t`}>
            <span className="gt-visually-hidden">{kind.label}{entry.unread ? ', unread' : ''}{entry.grouped ? `, ${entry.count} messages` : ''}: </span>
            {entry.title}
          </span>
          {entry.body && <span className="gt-notif__body" id={`${id}-b`}>{entry.body}</span>}
          <span className="gt-notif__meta" id={`${id}-m`}>
            {entry.where && <span className="gt-notif__where">{entry.where}</span>}
            {entry.where && <span className="gt-notif__sep" aria-hidden="true">·</span>}
            <time className="gt-notif__time" dateTime={entry.created_at} title={formatFull(entry.created_at, timeZone)}>{when}</time>
          </span>
        </span>
      </button>
      {entry.unread && (
        <span className="gt-notif__actions">
          <IconButton
            size="sm"
            ariaLabel={entry.grouped ? `Mark ${entry.count} messages read` : 'Mark read'}
            tooltip="Mark read"
            tooltipSide="left"
            tabIndex={active ? 0 : -1}
            onClick={() => onMarkRead && onMarkRead(entry)}
            onKeyDown={onKeyDown}
          >
            <CheckGlyph />
          </IconButton>
        </span>
      )}
    </li>
  );
}
