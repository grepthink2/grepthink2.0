import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react';
import { Bell, CheckCheck, Settings } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { FoldList } from '@/components/Fold/Fold';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { Layers } from '@/components/SwapLabel/layers';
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
  /** What the panel is made of changed (its rows landed, all were marked read): the bell's card glides to its new height. */
  onShape?: (shape: string) => void;
  /** Pins the clock (tests, a preview); the panel ticks on its own otherwise. */
  now?: Date;
  /** The zone times are shown in: the viewer's when left out. */
  timeZone?: string;
}

/** Rows from the end at which the next page is asked for. */
const NEAR_END = 3;

/** A row's button, by its index. A row that is folding away still has its old index, and is inert. */
function rowButton(root: HTMLElement | null, index: number): HTMLElement | null {
  const found = root?.querySelectorAll<HTMLElement>(`[data-row="${index}"] .gt-notif__main`) ?? [];
  return Array.from(found).find((el) => !el.closest('[inert]')) ?? null;
}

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
 *
 * A row marked read in Unread folds away, its day with the last one, and a row that arrives folds in at the top.
 * Mark all read crossfades the list with "You're all caught up". Another view and the next page are there at once.
 */
export default function NotificationsPanel({
  headingId, views, unreadCount, onOpen, onMarkRead, onMarkAllRead, onLoadView, onLoadMore, onSettings, onShape,
  now: fixedNow, timeZone,
}: NotificationsPanelProps) {
  const now = useNow(30_000, fixedNow);
  const [view, setView] = useState<NotificationView>('unread');
  // The active row, by its key: one that arrives moves the others down. Its index stands in once it has gone.
  const [active, setActive] = useState<Record<NotificationView, { key: string | null; index: number }>>({
    unread: { key: null, index: 0 }, all: { key: null, index: 0 },
  });
  // How often Mark all read has emptied Unread, and how far down its list was then.
  const [cleared, setCleared] = useState({ times: 0, scrolled: 0 });
  const rootRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const scrollTops = useRef<Record<NotificationView, number>>({ unread: 0, all: 0 });
  const focusAfter = useRef<FocusAfter | null>(null);

  const list = views[view];
  const entries = useMemo(() => entriesFor(list.items, view, { timeZone }), [list.items, view, timeZone]);
  const sections = useMemo(() => sectionsOf(entries, now, timeZone), [entries, now, timeZone]);
  const activeAt = entries.findIndex((e) => e.key === active[view].key);
  const activeIndex = activeAt >= 0 ? activeAt : Math.min(active[view].index, Math.max(0, entries.length - 1));
  const loading = !entries.length && (list.status === 'idle' || list.status === 'loading');
  const failed = !entries.length && list.status === 'failed';
  const hasMore = list.status === 'ready' && !!list.nextCursor;
  // A next page that failed waits for Load more, rather than being asked for again and again.
  const autoMore = hasMore && !list.moreFailed;
  // Every row that was loaded has been read, and there are more to load: not caught up yet.
  const moreUnread = view === 'unread' && !entries.length && hasMore && unreadCount > 0;

  // Counts the pages that have landed: their rows are there at once, and do not fold in.
  const [paging, setPaging] = useState({ view, loading: list.loadingMore, rows: list.items.length, landed: 0 });
  if (paging.view !== view || paging.loading !== list.loadingMore || paging.rows !== list.items.length) {
    const landed = paging.view === view && paging.loading && !list.loadingMore && list.items.length > paging.rows;
    setPaging({ view, loading: list.loadingMore, rows: list.items.length, landed: paging.landed + (landed ? 1 : 0) });
  }
  const listKey = `${view} ${paging.landed}`;

  const shape = `${loading ? 'loading' : failed ? 'failed' : 'shown'} ${cleared.times}`;
  useLayoutEffect(() => onShape?.(shape), [onShape, shape]);

  // Opening the panel puts focus on the first row, or on the view switch when there is none.
  useEffect(() => {
    const first = rowButton(rootRef.current, 0);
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
    rowButton(rootRef.current, index)?.focus();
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
    rowButton(rootRef.current, target)?.focus();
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
    const key = entries[index]?.key ?? null;
    setActive((current) => (current[view].key === key && current[view].index === index ? current : { ...current, [view]: { key, index } }));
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
    if (view === 'unread') setCleared({ times: cleared.times + 1, scrolled: scrollRef.current?.scrollTop ?? 0 });
    void onMarkAllRead();
  };

  const didNotLoad = (retry: () => void) => (
    <div className="gt-notifications__state">
      <EmptyState
        variant="error"
        titleAs="h3"
        title="Notifications didn't load."
        description="Check your connection, then try again."
        onRetry={retry}
      />
    </div>
  );

  const empty = moreUnread ? (
    list.moreFailed && !list.loadingMore ? didNotLoad(() => void onLoadMore(view)) : <Loading />
  ) : view === 'unread' ? (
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

  let body;
  if (loading) {
    body = <Loading />;
  } else if (failed) {
    body = didNotLoad(() => void onLoadView(view));
  } else {
    body = (
      <>
        <FoldList
          as="div"
          items={sections}
          itemKey={(section) => section.bucket}
          resetKey={listKey}
          itemClassName="gt-notifications__fold"
          empty={empty}
          renderItem={(section) => {
            const dayId = `${headingId}-${view}-${section.bucket}`;
            return (
              <div className="gt-notifications__section">
                <h3 className="gt-notifications__day" id={dayId}>{section.label}</h3>
                <FoldList
                  className="gt-notifications__list"
                  aria-labelledby={dayId}
                  items={section.rows}
                  itemKey={({ entry }) => entry.key}
                  resetKey={listKey}
                  itemClassName="gt-notifications__fold"
                  renderItem={({ entry, index }) => (
                    <NotificationItem
                      entry={entry}
                      index={index}
                      active={index === activeIndex}
                      now={now}
                      timeZone={timeZone}
                      onOpen={onOpen}
                      onMarkRead={markRead}
                      onKeyDown={onRowKeyDown}
                    />
                  )}
                />
              </div>
            );
          }}
        />
        {list.loadingMore && !moreUnread && (
          <div className="gt-notifications__more" aria-busy="true">
            <span className="gt-visually-hidden" role="status">Loading more notifications</span>
            <Skeleton width="72%" height={13} />
          </div>
        )}
        {list.moreFailed && !list.loadingMore && !moreUnread && (
          <div className="gt-notifications__more">
            <Button variant="ghost" size="sm" onClick={() => void onLoadMore(view)}>Load more</Button>
          </div>
        )}
        {autoMore && (entries.length > 0 || moreUnread) && <div ref={sentinelRef} className="gt-notifications__sentinel" aria-hidden="true" />}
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
        <div className="gt-notifications__body" style={{ '--gt-notifications-scrolled': `${cleared.scrolled}px` } as CSSProperties}>
          <Layers key={view} as="div" name={String(cleared.times)}>{body}</Layers>
        </div>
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
