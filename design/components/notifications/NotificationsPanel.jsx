import React from 'react';
import { Button } from '../primitives/Button.jsx';
import { SegmentedControl } from '../navigation/SegmentedControl.jsx';
import { EmptyState, Skeleton } from '../feedback/EmptyState.jsx';
import { NotificationItem } from './NotificationItem.jsx';
import { entriesFor, dayBucket, DAY_BUCKET_LABELS, NOTIFICATION_WINDOW_DAYS } from './NotificationsModel.jsx';

const G = ({ size = 16, children }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const CheckCheck = ({ size = 16 }) => <G size={size}><path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" /></G>;
const BellGlyph = ({ size = 16 }) => <G size={size}><path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /></G>;
const Gear = () => <G><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></G>;

const VIEWS = ['unread', 'all'];

function sectionsOf(entries, now, timeZone) {
  const out = [];
  entries.forEach((entry, index) => {
    const bucket = dayBucket(entry.created_at, now, timeZone);
    if (!out.length || out[out.length - 1].bucket !== bucket) out.push({ bucket, rows: [] });
    out[out.length - 1].rows.push({ entry, index });
  });
  return out;
}

/**
 * The notifications panel (2026-11-19) — what the bell's Popover holds, `features/notifications/components/NotificationsPanel.tsx`.
 * Head: "Notifications" (h2) and, while anything is unread, "Mark all read" (Button ghost sm). Then a SegmentedControl,
 * **Unread** (with its count) · **All** (the last 30 days: a read item stays here). The list sits under day labels
 * (Today · Yesterday · Earlier); a day of messages from one conversation is one row. Foot: "Notification settings",
 * which opens Settings → Email. States: loading (four Skeleton rows, `aria-busy`), failed (EmptyState `error`, Try again),
 * "You're all caught up" (Unread empty), nothing in 30 days (All empty).
 *
 * Keyboard: rows are one roving tab stop — ↑ ↓ Home End move between rows, Enter opens one; Tab goes from a row to its
 * "Mark read", then on to the foot. "Mark read" leaves the panel open and moves focus to the next row. Each view keeps
 * its own scroll position and its own active row. `autoFocus` (the bell opening it) puts focus on the first row, or on
 * the view switch when there is none.
 */
export function NotificationsPanel({
  notifications = [], status = 'ready', view: viewProp, defaultView = 'unread', onViewChange,
  now, timeZone, group = true, onOpen, onMarkRead, onMarkAllRead, onRetry, onSettings,
  autoFocus = false, headingId: headingIdProp, className = '',
}) {
  const ownId = React.useId();
  const headingId = headingIdProp || `${ownId}-h`;
  const [viewState, setViewState] = React.useState(defaultView);
  const view = viewProp || viewState;
  const setView = (v) => { if (v === view) return; saveScroll(); if (!viewProp) setViewState(v); if (onViewChange) onViewChange(v); };

  const ready = status === 'ready';
  const entries = React.useMemo(() => ({
    unread: entriesFor(notifications, 'unread', { now, timeZone, group }),
    all: entriesFor(notifications, 'all', { now, timeZone, group }),
  }), [notifications, now, timeZone, group]);
  const list = entries[view];
  const unreadCount = entries.all.reduce((sum, e) => sum + e.unreadIds.length, 0); // unread within the window

  const rootRef = React.useRef(null);
  const scrollRef = React.useRef(null);
  const scrollTops = React.useRef({ unread: 0, all: 0 });
  const [active, setActive] = React.useState({ unread: 0, all: 0 });
  const [pending, setPending] = React.useState(null); // { view, key, index } after "Mark read"; 'views' after "Mark all read"
  const activeIndex = Math.min(active[view] || 0, Math.max(0, list.length - 1));

  function saveScroll() { if (scrollRef.current) scrollTops.current[view] = scrollRef.current.scrollTop; }
  React.useLayoutEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollTops.current[view] || 0; }, [view]);

  const rowButton = (i) => rootRef.current && rootRef.current.querySelector(`[data-row="${i}"] .gt-notif__main`);
  const focusViews = () => {
    const el = rootRef.current && rootRef.current.querySelector('.gt-notifications__views [role="radio"][tabindex="0"]');
    if (el) el.focus();
  };
  const focusRow = (i) => {
    if (!list.length) { focusViews(); return; }
    const n = Math.max(0, Math.min(list.length - 1, i));
    setActive((a) => ({ ...a, [view]: n }));
    const el = rowButton(n);
    if (el) el.focus();
  };

  // First focus when the bell opens the panel.
  React.useEffect(() => {
    if (!autoFocus) return;
    const el = list.length && ready ? rowButton(0) : null;
    if (el) el.focus(); else focusViews();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After "Mark read": wait until the row has gone from Unread (or turned read in All), then focus the next one.
  React.useEffect(() => {
    if (!pending) return;
    if (pending === 'views') { setPending(null); focusViews(); return; }
    const rows = entries[pending.view];
    if (rows.some((e) => e.key === pending.key && e.unread)) return;
    setPending(null);
    if (pending.view !== view) return;
    if (!rows.length) { focusViews(); return; }
    const n = Math.max(0, Math.min(rows.length - 1, pending.index));
    setActive((a) => ({ ...a, [view]: n }));
    const el = rowButton(n);
    if (el) el.focus();
  });

  const onRowKeyDown = (e) => {
    const li = e.currentTarget.closest('[data-row]');
    if (!li) return;
    const i = Number(li.getAttribute('data-row'));
    let next = null;
    if (e.key === 'ArrowDown') next = i + 1;
    else if (e.key === 'ArrowUp') next = i - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = list.length - 1;
    if (next === null) return;
    e.preventDefault();
    focusRow(next);
  };
  const onListFocus = (e) => {
    const li = e.target.closest && e.target.closest('[data-row]');
    if (li) { const i = Number(li.getAttribute('data-row')); setActive((a) => (a[view] === i ? a : { ...a, [view]: i })); }
  };
  const markRead = (entry) => {
    const index = list.findIndex((e) => e.key === entry.key);
    setPending({ view, key: entry.key, index: view === 'unread' ? index : index + 1 });
    if (onMarkRead) onMarkRead(entry);
  };
  const markAllRead = () => { setPending('views'); if (onMarkAllRead) onMarkAllRead(); };

  let body;
  if (status === 'loading') {
    body = (
      <div className="gt-notifications__loading" aria-busy="true">
        <span className="gt-visually-hidden" role="status">Loading notifications</span>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="gt-notifications__ghost">
            <Skeleton width={32} height={32} radius={7} />
            <div className="gt-notifications__ghost-lines">
              <Skeleton width={i % 2 ? '58%' : '72%'} height={13} />
              <Skeleton width={i % 2 ? '86%' : '92%'} height={11} />
              <Skeleton width={96} height={10} />
            </div>
          </div>
        ))}
      </div>
    );
  } else if (status === 'failed') {
    body = (
      <div className="gt-notifications__state">
        <EmptyState variant="error" titleAs="h3" title="Notifications didn’t load." description="Check your connection, then try again." onRetry={onRetry} />
      </div>
    );
  } else if (!list.length) {
    body = view === 'unread' ? (
      <div className="gt-notifications__state">
        <EmptyState variant="card" titleAs="h3" icon={<CheckCheck size={18} />} title="You’re all caught up"
          description={`Read notifications stay in All for ${NOTIFICATION_WINDOW_DAYS} days.`}
          action={entries.all.length ? <Button variant="outline" size="sm" onClick={() => setView('all')}>Show all</Button> : null} />
      </div>
    ) : (
      <div className="gt-notifications__state">
        <EmptyState variant="card" titleAs="h3" icon={<BellGlyph size={18} />} title={`Nothing in the last ${NOTIFICATION_WINDOW_DAYS} days`}
          description="Messages, join requests and class notices show up here." />
      </div>
    );
  } else {
    body = sectionsOf(list, now, timeZone).map((section) => {
      const dayId = `${ownId}-${view}-${section.bucket}`;
      return (
        <div key={section.bucket} className="gt-notifications__section">
          <h3 className="gt-notifications__day" id={dayId}>{DAY_BUCKET_LABELS[section.bucket]}</h3>
          <ul className="gt-notifications__list" aria-labelledby={dayId}>
            {section.rows.map(({ entry, index }) => (
              <NotificationItem key={entry.key} entry={entry} index={index} now={now} timeZone={timeZone}
                active={index === activeIndex} onOpen={onOpen} onMarkRead={markRead} onKeyDown={onRowKeyDown} />
            ))}
          </ul>
        </div>
      );
    });
  }

  return (
    <section ref={rootRef} className={['gt-notifications', className].filter(Boolean).join(' ')} aria-labelledby={headingId}>
      <div className="gt-notifications__head">
        <h2 className="gt-notifications__title" id={headingId}>Notifications</h2>
        {ready && unreadCount > 0 && (
          <Button variant="ghost" size="sm" iconLeft={<CheckCheck />} onClick={markAllRead}>Mark all read</Button>
        )}
      </div>
      <div className="gt-notifications__views">
        <SegmentedControl ariaLabel="Show" size="sm" fullWidth value={view} onChange={setView}
          options={[
            { value: 'unread', label: 'Unread', count: ready && unreadCount > 0 ? unreadCount : undefined },
            { value: 'all', label: 'All' },
          ]} />
      </div>
      <div ref={scrollRef} className="gt-notifications__scroll" onFocus={onListFocus}
        onScroll={() => { scrollTops.current[view] = scrollRef.current.scrollTop; }}>
        {body}
      </div>
      <div className="gt-notifications__foot">
        <Button variant="ghost" size="sm" iconLeft={<Gear />} onClick={onSettings}>Notification settings</Button>
        {view === 'all' && ready && list.length > 0 && <span className="gt-notifications__window">Last {NOTIFICATION_WINDOW_DAYS} days</span>}
      </div>
    </section>
  );
}

export const NOTIFICATION_VIEWS = VIEWS;
