import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { Bell, CheckCheck, Settings } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { useNow } from '@/lib/useNow';
import type { NotificationsList } from '../hooks/useNotifications';
import {
  NOTIFICATION_WINDOW_DAYS,
  entriesFor,
  sectionsOf,
  type NotificationEntry,
  type NotificationView,
} from '../notificationsModel';
import { NotificationItem } from './NotificationItem';
import '../notifications.scss';

export interface NotificationsPanelProps {
  /** The id the panel's heading takes, which labels the bell's dialog. */
  headingId: string;
  views: Record<NotificationView, NotificationsList>;
  unreadCount: number;
  onOpen: (entry: NotificationEntry) => void;
  onMarkRead: (ids: string[]) => void | Promise<void>;
  onMarkAllRead: () => void | Promise<void>;
  onLoadView: (view: NotificationView) => void | Promise<void>;
  /** Keep it stable: the list asks for the next page again whenever it changes while the end shows. */
  onLoadMore: (view: NotificationView) => void | Promise<void>;
  onSettings: () => void;
  /** Pins the clock (tests, a preview); the panel ticks on its own otherwise. */
  now?: Date;
  /** The zone times are shown in: the viewer's when left out. */
  timeZone?: string;
}

/** Rows from the end at which the next page is asked for. */
const NEAR_END = 3;

/** After Mark read: the row to focus once the list has changed. */
type FocusAfter = { view: NotificationView; key: string; index: number };

function Loading() {
  return (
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
}

/**
 * The notifications panel, inside the bell's popover. Head: "Notifications" and, while anything is
 * unread, Mark all read. A SegmentedControl switches Unread (with its count) and All (the last 30 days,
 * read rows included). The rows sit under sticky day labels, and the next page is asked for as the list
 * nears its end. Foot: Notification settings, and "Last 30 days" in All. Loading, empty and failed
 * states have their own words.
 *
 * Keyboard: opening puts focus on the first row (the view switch when there is none). The rows are
 * one tab stop: the arrow keys, Home and End move between them, Enter or Space opens one, Tab reaches
 * its Mark read and then the foot. Mark read leaves the panel open and moves focus to the row that
 * took its place (Unread) or the one below (All; above on the last), and Mark all read to the view
 * switch. Each view keeps its own scroll position and active row.
 */
export default function NotificationsPanel({
  headingId, views, unreadCount, onOpen, onMarkRead, onMarkAllRead, onLoadView, onLoadMore, onSettings,
  now: fixedNow, timeZone,
}: NotificationsPanelProps) {
  const now = useNow(30_000, fixedNow);
  const [view, setView] = useState<NotificationView>('unread');
  const [active, setActive] = useState<Record<NotificationView, number>>({ unread: 0, all: 0 });
  const rootRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const scrollTops = useRef<Record<NotificationView, number>>({ unread: 0, all: 0 });
  const focusAfter = useRef<FocusAfter | null>(null);

  const list = views[view];
  const entries = useMemo(() => entriesFor(list.items, view, { timeZone }), [list.items, view, timeZone]);
  const sections = useMemo(() => sectionsOf(entries, now, timeZone), [entries, now, timeZone]);
  const activeIndex = Math.min(active[view], Math.max(0, entries.length - 1));
  const loading = !entries.length && (list.status === 'idle' || list.status === 'loading');
  const failed = !entries.length && list.status === 'failed';
  const hasMore = list.status === 'ready' && !!list.nextCursor;
  // A next page that failed waits for Load more, rather than being asked for again and again.
  const autoMore = hasMore && !list.moreFailed;

  const rowButton = (index: number) =>
    rootRef.current?.querySelector<HTMLElement>(`[data-row="${index}"] .gt-notif__main`) ?? null;

  // Opening the panel puts focus on the first row, or on the view switch when there is none.
  useEffect(() => {
    const first = rootRef.current?.querySelector<HTMLElement>('[data-row="0"] .gt-notif__main');
    if (first) first.focus();
    else rootRef.current?.querySelector<HTMLElement>('.gt-notifications__views [role="radio"][tabindex="0"]')?.focus();
  }, []);

  // Each view keeps its own scroll position.
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollTops.current[view];
  }, [view]);

  // After Mark read, once the row has turned read (or left Unread): focus the next one.
  useLayoutEffect(() => {
    const after = focusAfter.current;
    if (!after) return;
    if (after.view !== view) {
      focusAfter.current = null;
      return;
    }
    if (entries.some((e) => e.key === after.key && e.unread)) return;
    focusAfter.current = null;
    if (!entries.length) {
      rootRef.current?.querySelector<HTMLElement>('.gt-notifications__views [role="radio"][tabindex="0"]')?.focus();
      return;
    }
    const index = after.index < entries.length ? after.index : entries.length - 1;
    rootRef.current?.querySelector<HTMLElement>(`[data-row="${index}"] .gt-notif__main`)?.focus();
  }, [entries, view]);

  // The next page, as the end of the list scrolls into view, and again after each page while it shows:
  // re-armed by the rows and the cursor too, since a page can add rows that only fold into rows shown.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!autoMore || !sentinel || !root || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([seen]) => {
        if (seen?.isIntersecting) void onLoadMore(view);
      },
      { root, rootMargin: '0px 0px 160px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [autoMore, view, entries.length, list.items.length, list.nextCursor, onLoadMore]);

  const switchView = (next: NotificationView) => {
    if (scrollRef.current) scrollTops.current[view] = scrollRef.current.scrollTop;
    setView(next);
    if (views[next].status === 'idle') void onLoadView(next);
  };

  const focusRow = (index: number) => {
    const target = Math.max(0, Math.min(entries.length - 1, index));
    rowButton(target)?.focus();
    if (autoMore && target >= entries.length - NEAR_END) void onLoadMore(view);
  };

  const onRowKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let next: number;
    if (event.key === 'ArrowDown') next = index + 1;
    else if (event.key === 'ArrowUp') next = index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = entries.length - 1;
    else return;
    event.preventDefault();
    focusRow(next);
  };

  // The row that has focus is the active one, whichever way focus came.
  const onListFocus = (event: FocusEvent<HTMLDivElement>) => {
    const row = (event.target as HTMLElement).closest('[data-row]');
    if (!row) return;
    const index = Number(row.getAttribute('data-row'));
    setActive((current) => (current[view] === index ? current : { ...current, [view]: index }));
  };

  const markRead = (entry: NotificationEntry) => {
    const index = entries.findIndex((e) => e.key === entry.key);
    // Unread: the row that takes its place. All: the one below, or above on the last row.
    const next = view === 'unread' ? index : index + 1 < entries.length ? index + 1 : index - 1;
    focusAfter.current = { view, key: entry.key, index: Math.max(0, next) };
    void onMarkRead(entry.unreadIds);
  };

  // Mark all read leaves with its button: focus goes to the view switch first.
  const markAllRead = () => {
    rootRef.current?.querySelector<HTMLElement>('.gt-notifications__views [role="radio"][tabindex="0"]')?.focus();
    void onMarkAllRead();
  };

  let body;
  if (loading) {
    body = <Loading />;
  } else if (failed) {
    body = (
      <div className="gt-notifications__state">
        <EmptyState
          variant="error"
          titleAs="h3"
          title="Notifications didn't load."
          description="Check your connection, then try again."
          onRetry={() => void onLoadView(view)}
        />
      </div>
    );
  } else if (!entries.length) {
    body = view === 'unread' ? (
      <div className="gt-notifications__state">
        <EmptyState
          variant="card"
          titleAs="h3"
          icon={<CheckCheck size={18} />}
          title="You're all caught up"
          description={`Read notifications stay in All for ${NOTIFICATION_WINDOW_DAYS} days.`}
          action={<Button variant="outline" size="sm" onClick={() => switchView('all')}>Show all</Button>}
        />
      </div>
    ) : (
      <div className="gt-notifications__state">
        <EmptyState
          variant="card"
          titleAs="h3"
          icon={<Bell size={18} />}
          title={`Nothing in the last ${NOTIFICATION_WINDOW_DAYS} days`}
          description="Messages, join requests and class notices show up here."
        />
      </div>
    );
  } else {
    body = (
      <>
        {sections.map((section) => {
          const dayId = `${headingId}-${view}-${section.bucket}`;
          return (
            <div key={section.bucket} className="gt-notifications__section">
              <h3 className="gt-notifications__day" id={dayId}>{section.label}</h3>
              <ul className="gt-notifications__list" aria-labelledby={dayId}>
                {section.rows.map(({ entry, index }) => (
                  <NotificationItem
                    key={entry.key}
                    entry={entry}
                    index={index}
                    active={index === activeIndex}
                    now={now}
                    timeZone={timeZone}
                    onOpen={onOpen}
                    onMarkRead={markRead}
                    onKeyDown={onRowKeyDown}
                  />
                ))}
              </ul>
            </div>
          );
        })}
        {list.loadingMore && (
          <div className="gt-notifications__more" aria-busy="true">
            <span className="gt-visually-hidden" role="status">Loading more notifications</span>
            <Skeleton width="72%" height={13} />
          </div>
        )}
        {list.moreFailed && !list.loadingMore && (
          <div className="gt-notifications__more">
            <Button variant="ghost" size="sm" onClick={() => void onLoadMore(view)}>Load more</Button>
          </div>
        )}
        {autoMore && <div ref={sentinelRef} className="gt-notifications__sentinel" aria-hidden="true" />}
      </>
    );
  }

  return (
    <section ref={rootRef} className="gt-notifications" aria-labelledby={headingId}>
      <div className="gt-notifications__head">
        <h2 className="gt-notifications__title" id={headingId}>Notifications</h2>
        {unreadCount > 0 && (
          <Button variant="ghost" size="sm" iconLeft={<CheckCheck size={16} />} onClick={markAllRead}>
            Mark all read
          </Button>
        )}
      </div>
      <div className="gt-notifications__views">
        <SegmentedControl<NotificationView>
          ariaLabel="Show"
          size="sm"
          fullWidth
          value={view}
          onChange={switchView}
          options={[
            { value: 'unread', label: 'Unread', count: unreadCount > 0 ? unreadCount : undefined },
            { value: 'all', label: 'All' },
          ]}
        />
      </div>
      <div
        ref={scrollRef}
        className="gt-notifications__scroll"
        onFocus={onListFocus}
        onScroll={(event) => {
          scrollTops.current[view] = event.currentTarget.scrollTop;
        }}
      >
        {body}
      </div>
      <div className="gt-notifications__foot">
        <Button variant="ghost" size="sm" iconLeft={<Settings size={16} />} onClick={onSettings}>
          Notification settings
        </Button>
        {view === 'all' && entries.length > 0 && (
          <span className="gt-notifications__window">Last {NOTIFICATION_WINDOW_DAYS} days</span>
        )}
      </div>
    </section>
  );
}
