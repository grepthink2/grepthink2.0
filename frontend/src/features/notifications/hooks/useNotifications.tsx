import React, { createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, type ApiNotification, type ApiNotificationsPage } from '@/lib/api';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/lib/auth';
import type { ToastItem } from '@/components/Toast/Toast';
import { ReadOnlyPreviewError } from '@/lib/previewGuard';
import { useToasts } from '@/components/Toast/useToasts';
import type { NotificationView } from '../notificationsModel';

/** One view's list: the rows loaded so far, newest first, and where the next page starts. */
export interface NotificationsList {
  items: ApiNotification[];
  /** `idle` until the view is first asked for; `failed` only when nothing could be loaded. */
  status: 'idle' | 'loading' | 'ready' | 'failed';
  nextCursor: string | null;
  loadingMore: boolean;
  /** The last next-page request failed; asking again retries it. */
  moreFailed: boolean;
}

export interface NotificationsValue {
  /** Every unread notification's count, less those being marked read. */
  unreadCount: number;
  /** The count as the server last answered it; null before the first answer. Rises are announced. */
  readCount: number | null;
  views: Record<NotificationView, NotificationsList>;
  /** Reloads the first page of Unread, and of All once it has been asked for (the bell opening). */
  refetch: () => Promise<void>;
  /** Loads a view's first page (again). */
  loadView: (view: NotificationView) => Promise<void>;
  /** Loads a view's next page, when it has one and none is loading. */
  loadMore: (view: NotificationView) => Promise<void>;
  /**
   * Marks these notifications read at once, then asks the server. If it fails they come back unread
   * and a toast says so. Never throws.
   */
  markRead: (ids: string[]) => Promise<void>;
  /** Marks every notification read, the same way. */
  markAllRead: () => Promise<void>;
  toasts: ToastItem[];
  dismissToast: (id: string | number) => void;
}

/** The server's page; a reload asks for as many rows as are shown, up to its limit. */
const PAGE_SIZE = 30;
const MAX_LIMIT = 100;

const EMPTY_LIST: NotificationsList = { items: [], status: 'idle', nextCursor: null, loadingMore: false, moreFailed: false };
const EMPTY_VIEWS: Record<NotificationView, NotificationsList> = { unread: EMPTY_LIST, all: EMPTY_LIST };

/** Newest first, then by id: the order the server pages in. */
function isOlder(n: ApiNotification, than: ApiNotification): boolean {
  if (n.created_at !== than.created_at) return new Date(n.created_at).getTime() < new Date(than.created_at).getTime();
  return n.id < than.id;
}

/** The page's rows with those being marked read kept read, and how many that turned. */
function keepPendingRead(rows: ApiNotification[], pending: Map<string, string>): { rows: ApiNotification[]; turned: number } {
  let turned = 0;
  const kept = rows.map((n) => {
    const readAt = pending.get(n.id);
    if (!readAt || n.read_at) return n;
    turned += 1;
    return { ...n, read_at: readAt };
  });
  return { rows: kept, turned };
}

/** The unread rows loaded in either list, among `ids` (every one when null). */
function unreadIdsAmong(views: Record<NotificationView, NotificationsList>, ids: Set<string> | null): string[] {
  const found = new Set<string>();
  for (const list of [views.unread, views.all]) {
    for (const n of list.items) if (!n.read_at && (!ids || ids.has(n.id))) found.add(n.id);
  }
  return Array.from(found);
}

const NotificationsContext = createContext<NotificationsValue | undefined>(undefined);

/**
 * The bell's data. Loads Unread's first page (and with it the unread count) once, then subscribes to
 * Supabase Realtime (postgres_changes on `notifications`, scoped to this user) and reloads whenever a
 * row of theirs is inserted or updated, with no polling. All loads the first time the panel shows it.
 *
 * A reload replaces the rows it covers and keeps the pages loaded past them, so a Realtime change does
 * not cut a long list short. First pages are read one at a time: each writes the profile and roster
 * reminders on the server, and two at once could write one twice. Marking read is optimistic: the rows
 * change at once, a reload meanwhile keeps them read, and a failed request puts them back (quietly in a
 * read-only preview, which refuses the write on purpose). When the account changes, the last one's
 * requests are aborted and anything they answer later is dropped.
 */
export const NotificationsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const [views, setViews] = useState(EMPTY_VIEWS);
  const [unreadCount, setUnreadCount] = useState(0);
  const [readCount, setReadCount] = useState<number | null>(null);
  const { toasts, push, dismiss } = useToasts();

  // Bumped when the account changes or the provider unmounts: an answer to an earlier one is dropped.
  const epoch = useRef(0);
  // Aborts the account's requests in flight when it changes.
  const abort = useRef<AbortController | null>(null);
  // The count as last set, for the callbacks to read.
  const countRef = useRef(0);
  // The lists as last set, for the callbacks to read (they run outside render).
  const viewsRef = useRef(EMPTY_VIEWS);
  // A first-page request bumps its view's generation; an answer to an older one is dropped.
  const generation = useRef<Record<NotificationView, number>>({ unread: 0, all: 0 });
  // Every request takes a number; the count comes from the latest one to answer.
  const requestSeq = useRef(0);
  const countSeq = useRef(0);
  // Ids being marked read, with the read_at they were given, kept read across a reload meanwhile.
  const pending = useRef(new Map<string, string>());
  // First-page reads, one at a time.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const queued = useRef(new Map<NotificationView, Promise<void>>());

  // Signing out empties the lists. Adjusted while rendering; the effect below loads and subscribes.
  const [prevUserId, setPrevUserId] = useState(userId);
  if (prevUserId !== userId) {
    setPrevUserId(userId);
    setViews(EMPTY_VIEWS);
    setUnreadCount(0);
    setReadCount(null);
  }

  const update = useCallback((change: (current: Record<NotificationView, NotificationsList>) => Record<NotificationView, NotificationsList>) => {
    viewsRef.current = change(viewsRef.current);
    setViews(viewsRef.current);
  }, []);

  const patch = useCallback((view: NotificationView, fields: Partial<NotificationsList>) => {
    update((current) => ({ ...current, [view]: { ...current[view], ...fields } }));
  }, [update]);

  const setCount = useCallback((change: (count: number) => number) => {
    countRef.current = Math.max(0, change(countRef.current));
    setUnreadCount(countRef.current);
  }, []);

  // The badge leaves out the rows being marked read; the live region hears the server's own count, so
  // a mark pending neither hides an arrival nor, once it lands, looks like one.
  const takeCount = useCallback((seq: number, page: ApiNotificationsPage, turned: number) => {
    if (seq < countSeq.current) return;
    countSeq.current = seq;
    setCount(() => page.unread_count - turned);
    setReadCount(page.unread_count);
  }, [setCount]);

  const fetchFirst = useCallback((view: NotificationView, at: number): Promise<void> => {
    if (at !== epoch.current) return Promise.resolve();
    const gen = ++generation.current[view];
    const seq = ++requestSeq.current;
    const shown = viewsRef.current[view].items.length;
    if (!shown) patch(view, { status: 'loading', moreFailed: false });
    const limit = Math.min(MAX_LIMIT, Math.max(PAGE_SIZE, shown));
    return api
      .getNotifications({ view, limit }, abort.current?.signal)
      .then((page) => {
        if (at !== epoch.current || gen !== generation.current[view]) return;
        const { rows, turned } = keepPendingRead(page.notifications, pending.current);
        const current = viewsRef.current[view];
        let items = rows;
        let nextCursor = page.next_cursor;
        // More was loaded than one request returns: keep the rows past this page, and their cursor.
        const last = rows[rows.length - 1];
        if (last && page.next_cursor && current.items.length > rows.length) {
          const ids = new Set(rows.map((n) => n.id));
          items = rows.concat(current.items.filter((n) => !ids.has(n.id) && isOlder(n, last)));
          nextCursor = current.nextCursor;
        }
        patch(view, { items, nextCursor, status: 'ready', loadingMore: false, moreFailed: false });
        takeCount(seq, page, turned);
      })
      .catch(() => {
        if (at !== epoch.current || gen !== generation.current[view]) return;
        // Rows already shown stay; a view with none shows the failure.
        patch(view, { status: viewsRef.current[view].items.length ? 'ready' : 'failed', loadingMore: false });
      });
  }, [patch, takeCount]);

  const loadView = useCallback((view: NotificationView): Promise<void> => {
    const waiting = queued.current.get(view);
    if (waiting) return waiting;
    const at = epoch.current;
    const next = queue.current.then(() => {
      if (at === epoch.current) queued.current.delete(view);
      return fetchFirst(view, at);
    });
    queued.current.set(view, next);
    queue.current = next;
    return next;
  }, [fetchFirst]);

  const refetch = useCallback(async () => {
    const reloads = [loadView('unread')];
    if (viewsRef.current.all.status !== 'idle') reloads.push(loadView('all'));
    await Promise.all(reloads);
  }, [loadView]);

  const loadMore = useCallback(async (view: NotificationView) => {
    const current = viewsRef.current[view];
    if (current.status !== 'ready' || !current.nextCursor || current.loadingMore) return;
    const gen = generation.current[view];
    const at = epoch.current;
    const seq = ++requestSeq.current;
    patch(view, { loadingMore: true, moreFailed: false });
    try {
      const page = await api.getNotifications({ view, cursor: current.nextCursor, limit: PAGE_SIZE }, abort.current?.signal);
      if (at !== epoch.current || gen !== generation.current[view]) return;
      const { rows, turned } = keepPendingRead(page.notifications, pending.current);
      const shown = viewsRef.current[view].items;
      const ids = new Set(shown.map((n) => n.id));
      patch(view, {
        items: shown.concat(rows.filter((n) => !ids.has(n.id))),
        nextCursor: page.next_cursor,
        loadingMore: false,
      });
      takeCount(seq, page, turned);
    } catch {
      if (at !== epoch.current || gen !== generation.current[view]) return;
      patch(view, { loadingMore: false, moreFailed: true });
    }
  }, [patch, takeCount]);

  /** Sets read_at on the rows `ids` names, in both lists. */
  const setReadAt = useCallback((ids: Set<string>, readAt: (n: ApiNotification) => string | null) => {
    const mark = (list: NotificationsList): NotificationsList => ({
      ...list,
      items: list.items.map((n) => (ids.has(n.id) ? { ...n, read_at: readAt(n) } : n)),
    });
    update((current) => ({ unread: mark(current.unread), all: mark(current.all) }));
  }, [update]);

  const markRead = useCallback(async (ids: string[]) => {
    const marking = unreadIdsAmong(viewsRef.current, new Set(ids));
    if (!marking.length) return;
    const at = epoch.current;
    const stamp = new Date().toISOString();
    const set = new Set(marking);
    for (const id of marking) pending.current.set(id, stamp);
    setReadAt(set, () => stamp);
    setCount((count) => count - marking.length);
    try {
      for (let i = 0; i < marking.length; i += MAX_LIMIT) {
        await api.markNotificationsRead(marking.slice(i, i + MAX_LIMIT));
      }
    } catch (error) {
      if (at !== epoch.current) return;
      setReadAt(set, (n) => (n.read_at === stamp ? null : n.read_at));
      setCount((count) => count + marking.length);
      // A read-only preview refuses the write on purpose, and quietly: the rows stay unread, unsaid.
      if (!(error instanceof ReadOnlyPreviewError)) push('error', "Couldn't mark it read");
    } finally {
      for (const id of marking) if (pending.current.get(id) === stamp) pending.current.delete(id);
    }
  }, [push, setCount, setReadAt]);

  const markAllRead = useCallback(async () => {
    const marking = unreadIdsAmong(viewsRef.current, null);
    const at = epoch.current;
    const before = countRef.current;
    const stamp = new Date().toISOString();
    const set = new Set(marking);
    for (const id of marking) pending.current.set(id, stamp);
    setReadAt(set, () => stamp);
    setCount(() => 0);
    try {
      await api.markAllNotificationsRead();
    } catch (error) {
      if (at !== epoch.current) return;
      setReadAt(set, (n) => (n.read_at === stamp ? null : n.read_at));
      setCount(() => before);
      // A read-only preview refuses the write on purpose, and quietly.
      if (error instanceof ReadOnlyPreviewError) return;
      push('error', "Couldn't mark them read");
      // The count covered rows not loaded too: ask for it again.
      void refetch();
    } finally {
      for (const id of marking) if (pending.current.get(id) === stamp) pending.current.delete(id);
    }
  }, [push, refetch, setCount, setReadAt]);

  // Point the realtime socket at this user's JWT so RLS only delivers their
  // own notification rows. Read through an Effect Event so a token refresh
  // doesn't tear down and rebuild the channel.
  const authorizeRealtime = useEffectEvent(() => {
    if (session) supabase.realtime.setAuth(session.access_token);
  });

  useEffect(() => {
    viewsRef.current = EMPTY_VIEWS;
    countRef.current = 0;
    generation.current = { unread: generation.current.unread + 1, all: generation.current.all + 1 };
    pending.current.clear();
    // A new account's first pages wait behind none of the last one's.
    queue.current = Promise.resolve();
    queued.current.clear();
    const controller = new AbortController();
    abort.current = controller;
    if (!userId) {
      return () => {
        epoch.current += 1;
        controller.abort();
      };
    }
    authorizeRealtime();
    void refetch();
    // INSERT = new notification; UPDATE = read_at synced from another tab/device.
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => void refetch(),
      )
      .subscribe((status) => {
        // Catch up on anything missed while disconnected.
        if (status === 'SUBSCRIBED') void refetch();
      });
    return () => {
      epoch.current += 1;
      controller.abort();
      supabase.removeChannel(channel);
    };
    // Keyed on userId (not the whole session) so a token refresh doesn't tear
    // down and rebuild the channel.
  }, [userId, refetch]);

  const value = useMemo<NotificationsValue>(
    () => ({
      unreadCount, readCount, views, refetch, loadView, loadMore, markRead, markAllRead, toasts, dismissToast: dismiss,
    }),
    [unreadCount, readCount, views, refetch, loadView, loadMore, markRead, markAllRead, toasts, dismiss],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
};

// oxlint-disable-next-line react/only-export-components -- hook lives beside its provider
export const useNotifications = (): NotificationsValue => {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationsProvider');
  }
  return ctx;
};
