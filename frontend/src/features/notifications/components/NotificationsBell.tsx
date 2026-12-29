import { lazy, startTransition, Suspense, useCallback, useId, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { IconButton } from '@/components/IconButton/IconButton';
import { Popover } from '@/components/Popover/Popover';
import { useHeld } from '@/components/hooks/usePresence';
import { UnreadBadge } from '@/components/UnreadBadge/UnreadBadge';
import { useClass } from '@/lib/classContext';
import { openSettings } from '@/lib/openSettings';
import { useNotifications } from '../hooks/useNotifications';
import { loadNotificationsPanel, preloadNotificationsPanel } from '../loadNotificationsPanel';
import { NOTIFICATION_UNREAD_CAP, announcement, bellLabel } from '../bellModel';
import type { NotificationEntry } from '../notificationsModel';
import './NotificationsBell.scss';

const NotificationsPanel = lazy(loadNotificationsPanel);
// Its toasts ("Couldn't mark it read") are rare: their code loads the first time one shows.
const ToastStack = lazy(() => import('@/components/Toast/Toast').then((m) => ({ default: m.ToastStack })));

/**
 * The header's notifications control: the lucide Bell on the raised IconButton (the header family's
 * surface), the red UnreadBadge capped at "9+" on its corner, and the kit's Popover (end-aligned)
 * holding the panel as a non-modal dialog labelled by its heading. The panel's code loads the first
 * time the bell opens, and starts loading when the pointer or focus reaches it.
 *
 * Named "Notifications" or "Notifications, 12 unread" (the real number), with the tooltip
 * "Notifications". Opening reloads the list, as the search trigger warms its index. A polite live
 * region says "3 new notifications" when the count rises between two reads: never on the first read,
 * and never when it falls.
 *
 * Esc, opening a row or Notification settings closes the panel with focus back on the bell, when focus
 * would otherwise be lost with it; after an outside click focus stays where it went. Tabbing out
 * closes it too. Opening a row marks it read (at once; the request follows) and goes where it leads:
 * a notice about one class selects it with the page, in one transition, and opens nothing for a
 * class not in the list, or hidden from it.
 */
export function NotificationsBell() {
  const navigate = useNavigate();
  const { visibleClasses, setSelectedClass } = useClass();
  const { unreadCount, readCount, views, refetch, loadView, loadMore, markRead, markAllRead, toasts, dismissToast } =
    useNotifications();
  const [open, setOpen] = useState(false);
  // Opening a row closes the panel and marks the row read at once: the panel leaves with the list as it was.
  const shown = useHeld(open ? { views, unreadCount } : null) ?? { views, unreadCount };
  const [shape, setShape] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dialogId = useId();
  const headingId = `${dialogId}-heading`;

  // The live region speaks when the server's count rises between two reads, and empties when it
  // falls. Each announcement is a new node, so the same words twice in a row are spoken twice.
  // Adjusted while rendering.
  const [heardCount, setHeardCount] = useState(readCount);
  const [said, setSaid] = useState({ text: '', seq: 0 });
  if (readCount !== heardCount) {
    setHeardCount(readCount);
    const text = readCount == null ? null : announcement(heardCount, readCount);
    setSaid((current) => (text ? { text, seq: current.seq + 1 } : current.text ? { text: '', seq: current.seq } : current));
  }

  // Every way out but Tab comes through here. Focus still in the panel (Esc, a pick) or already lost
  // goes back to the bell, since the panel unmounts; after an outside click the browser then moves it to
  // what was clicked. Stable, so Popover does not re-attach its listeners.
  const close = useCallback(() => {
    const active = document.activeElement;
    const lost = !active || active === document.body || wrapRef.current?.contains(active);
    if (lost) buttonRef.current?.focus({ preventScroll: true });
    setOpen(false);
  }, []);

  const toggle = () => {
    if (open) {
      close();
      return;
    }
    preloadNotificationsPanel();
    setOpen(true);
    void refetch();
  };

  // While the panel is open, pressing the bell leaves focus where it is (Chrome would move it to the
  // bell, and the blur would close the panel before the click toggles it).
  const onButtonMouseDown = (event: MouseEvent<HTMLButtonElement>) => {
    if (open) event.preventDefault();
  };

  // Tabbing out of the panel closes it. Focus moving to nothing is no way out: a row that unmounts
  // under focus (marked read in Unread) blurs that way.
  const onDialogBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (next && !wrapRef.current?.contains(next)) setOpen(false);
  };

  const openEntry = (entry: NotificationEntry) => {
    close();
    if (entry.unreadIds.length) void markRead(entry.unreadIds);
    const route = entry.route;
    if (!route) return;
    if (route.kind === 'settings') {
      openSettings(route.section);
      return;
    }
    // A notice about one class opens a page of the class it names. For a class not in the list (left
    // since, hidden, or not loaded yet) that page cannot open, and another class's page would be wrong.
    const target = route.classId ? visibleClasses.find((c) => c.id === route.classId) : undefined;
    if (route.classId && !target) return;
    // The class and the page commit together: the router navigates in a transition, so a class
    // committed on its own would meet the class route guard on the old page.
    startTransition(() => {
      if (target) setSelectedClass(target);
      navigate(route.path, route.state ? { state: route.state } : undefined);
    });
  };

  const openEmailSettings = () => {
    close();
    openSettings('email');
  };

  const bell = (
    <IconButton
      ref={buttonRef}
      variant="raised"
      className="gt-notifications-bell__button"
      ariaLabel={bellLabel(unreadCount)}
      tooltip="Notifications"
      tooltipSide="bottom"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? dialogId : undefined}
      onMouseDown={onButtonMouseDown}
      onMouseEnter={preloadNotificationsPanel}
      onFocus={preloadNotificationsPanel}
      onClick={toggle}
    >
      <Bell size={18} />
      <UnreadBadge count={unreadCount} max={NOTIFICATION_UNREAD_CAP} className="gt-notifications-bell__count" />
    </IconButton>
  );

  return (
    <div className="gt-notifications-bell" ref={wrapRef}>
      <Popover
        open={open}
        onClose={close}
        anchor={bell}
        placement="bottom"
        align="end"
        padded={false}
        className="gt-notifications-bell__popover"
        glideKey={shape}
      >
        {/* Named by the panel's heading; until the panel's code arrives (or if it cannot) the heading is
            not there, and aria-label names it instead. */}
        <div id={dialogId} role="dialog" aria-labelledby={headingId} aria-label="Notifications" onBlur={onDialogBlur}>
          <ErrorBoundary fallback={<p className="gt-notifications-bell__failed">Notifications didn't load. Reload the page to try again.</p>}>
            <Suspense
              fallback={
                <div className="gt-notifications-bell__pending" aria-busy="true">
                  <span className="gt-visually-hidden" role="status">Loading notifications</span>
                </div>
              }
            >
              <NotificationsPanel
                headingId={headingId}
                views={shown.views}
                unreadCount={shown.unreadCount}
                onOpen={openEntry}
                onMarkRead={markRead}
                onMarkAllRead={markAllRead}
                onLoadView={loadView}
                onLoadMore={loadMore}
                onSettings={openEmailSettings}
                onShape={setShape}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      </Popover>
      <span className="gt-visually-hidden" role="status" aria-live="polite">
        <span key={said.seq}>{said.text}</span>
      </span>
      {toasts.length > 0 && (
        <Suspense fallback={null}>
          <ToastStack toasts={toasts} onDismiss={dismissToast} />
        </Suspense>
      )}
    </div>
  );
}
