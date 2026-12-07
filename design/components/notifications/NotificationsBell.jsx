import React from 'react';
import { IconButton } from '../primitives/IconButton.jsx';
import { UnreadBadge } from '../display/UnreadBadge.jsx';
import { Popover } from '../feedback/Popover.jsx';
import { NotificationsPanel } from './NotificationsPanel.jsx';
import { bellLabel, announcement, unreadCountOf, withinWindow, NOTIFICATION_UNREAD_CAP } from './NotificationsModel.jsx';

/** lucide `Bell`, outline, in currentColor — the header family's 18px. */
const BellGlyph = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
  </svg>
);

/**
 * The header's notifications control (2026-11-19) — `features/notifications/components/NotificationsBell.tsx`, which
 * takes the bell and its hand-built dropdown out of `Header.tsx`. A composition of the kit: `IconButton variant="raised"`
 * (the header family's 36px surface; 44px on phones) with the lucide `Bell` at 18px, the red `UnreadBadge` capped at
 * "9+" on its corner, and a flush `Popover` (align end) holding `NotificationsPanel` as a non-modal dialog.
 *
 * - Name: "Notifications", or "Notifications, 12 unread" (the real number, not "9+"); the tooltip says "Notifications".
 *   `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls`.
 * - Opening moves focus into the panel (the first row, else the view switch). Esc, a pick, or the panel unmounting under
 *   focus returns focus to the bell; an outside click closes without moving focus; tabbing out closes it.
 * - A polite live region says "2 new notifications" when the count goes up between two reads — never on the first read,
 *   on a refetch that changes nothing, or when the count goes down.
 * - Opening a row calls `onOpen(entry)` (the host marks it read and navigates) and closes the panel.
 */
export function NotificationsBell({
  notifications = [], unreadCount: unreadProp, status = 'ready', now, timeZone, group = true,
  onOpen, onMarkRead, onMarkAllRead, onRetry, onSettings, onOpenChange,
  defaultOpen = false, defaultView = 'unread', className = '',
}) {
  const [open, setOpenState] = React.useState(defaultOpen);
  const setOpen = (v) => { setOpenState(v); if (onOpenChange) onOpenChange(v); };
  const wrapRef = React.useRef(null);
  const panelId = React.useId();
  const headingId = `${panelId}-h`;
  const unread = unreadProp != null ? unreadProp : unreadCountOf(withinWindow(notifications, now));

  // Polite announcement when the count rises between two reads (not on mount, not on a no-op poll).
  const prev = React.useRef(null);
  const [said, setSaid] = React.useState('');
  React.useEffect(() => {
    if (status !== 'ready') return;
    const text = announcement(prev.current, unread);
    prev.current = unread;
    if (text) setSaid(text);
  }, [unread, status]);

  const bell = () => wrapRef.current && wrapRef.current.querySelector('.gt-notifications-bell__button');
  // Close; focus goes back to the bell only when it would otherwise be lost with the panel (not after an outside click elsewhere).
  const close = () => {
    setOpen(false);
    const a = document.activeElement;
    if (!a || a === document.body || (wrapRef.current && wrapRef.current.contains(a))) { const b = bell(); if (b) b.focus(); }
  };
  const onBlur = (e) => { if (open && wrapRef.current && e.relatedTarget && !wrapRef.current.contains(e.relatedTarget)) setOpen(false); };
  const openEntry = (entry) => { close(); if (onOpen) onOpen(entry); };
  const settings = () => { close(); if (onSettings) onSettings(); };

  const trigger = (
    <IconButton
      variant="raised"
      className="gt-notifications-bell__button"
      ariaLabel={bellLabel(unread)}
      tooltip="Notifications"
      tooltipSide="bottom"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={() => setOpen(!open)}
    >
      <BellGlyph />
      <UnreadBadge count={unread} max={NOTIFICATION_UNREAD_CAP} className="gt-notifications-bell__count" />
    </IconButton>
  );

  return (
    <div className={['gt-notifications-bell', open ? 'gt-notifications-bell--open' : '', className].filter(Boolean).join(' ')} ref={wrapRef} onBlur={onBlur}>
      <Popover open={open} onClose={close} placement="bottom" align="end" padded={false} className="gt-notifications-bell__popover" anchor={trigger}>
        <div id={panelId} role="dialog" aria-labelledby={headingId}>
          <NotificationsPanel notifications={notifications} status={status} now={now} timeZone={timeZone} group={group}
            defaultView={defaultView} headingId={headingId} autoFocus
            onOpen={openEntry} onMarkRead={onMarkRead} onMarkAllRead={onMarkAllRead} onRetry={onRetry} onSettings={settings} />
        </div>
      </Popover>
      <span className="gt-visually-hidden" role="status" aria-live="polite">{said}</span>
    </div>
  );
}
