import { useEffect } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiNotification, ApiNotificationsPage } from '@/lib/api';

const api = vi.hoisted(() => ({
  getNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));
const realtime = vi.hoisted(() => ({
  onChange: null as null | (() => void),
  onStatus: null as null | ((status: string) => void),
  removed: 0,
}));
vi.mock('@/lib/api', () => ({ api }));
const auth = vi.hoisted(() => ({ userId: 'user-1' as string | null }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: auth.userId ? { user: { id: auth.userId }, access_token: 'token' } : null }),
}));
vi.mock('@/lib/supabaseClient', () => {
  const channel = {
    on: (_event: string, _filter: unknown, callback: () => void) => {
      realtime.onChange = callback;
      return channel;
    },
    subscribe: (callback: (status: string) => void) => {
      realtime.onStatus = callback;
      return channel;
    },
  };
  return {
    supabase: {
      channel: () => channel,
      removeChannel: () => {
        realtime.removed += 1;
      },
      realtime: { setAuth: () => undefined },
    },
  };
});

import { ReadOnlyPreviewError } from '@/lib/previewGuard';
import { NotificationsProvider, useNotifications, type NotificationsValue } from '../useNotifications';

function row(id: string, created_at: string, read_at: string | null = null): ApiNotification {
  return {
    id,
    type: 'join_request',
    title: `Notice ${id}`,
    body: '',
    entity_type: 'project',
    entity_id: 'p1',
    read_at,
    created_at,
    class: null,
    team: null,
    actor: null,
    conversation: null,
    message_count: 1,
  };
}

function page(notifications: ApiNotification[], unread_count: number, next_cursor: string | null = null): ApiNotificationsPage {
  return { notifications, unread_count, next_cursor };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let latest: NotificationsValue;
/** Hands the hook's value to the test after each render. */
function Probe() {
  const value = useNotifications();
  useEffect(() => {
    latest = value;
  });
  return null;
}

function mount() {
  return render(
    <NotificationsProvider>
      <Probe />
    </NotificationsProvider>,
  );
}

const A = row('a', '2026-11-19T22:00:00Z');
const B = row('b', '2026-11-19T21:00:00Z');
const C = row('c', '2026-11-19T20:00:00Z', '2026-11-19T20:30:00Z');

beforeEach(() => {
  auth.userId = 'user-1';
  api.getNotifications.mockReset();
  api.markNotificationsRead.mockReset();
  api.markAllNotificationsRead.mockReset();
  realtime.onChange = null;
  realtime.onStatus = null;
  api.getNotifications.mockImplementation(({ view }: { view: string }) =>
    Promise.resolve(view === 'unread' ? page([A, B], 2) : page([A, B, C], 2)),
  );
  api.markNotificationsRead.mockResolvedValue(undefined);
  api.markAllNotificationsRead.mockResolvedValue(undefined);
});

describe('NotificationsProvider', () => {
  it('loads Unread\'s first page and the count, and leaves All until it is asked for', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    expect(latest.views.unread.items.map((n) => n.id)).toEqual(['a', 'b']);
    expect(latest.unreadCount).toBe(2);
    expect(latest.readCount).toBe(2);
    expect(latest.views.all.status).toBe('idle');
    expect(api.getNotifications).toHaveBeenCalledTimes(1);
    expect(api.getNotifications).toHaveBeenCalledWith({ view: 'unread', limit: 30 }, expect.any(AbortSignal));

    await act(() => latest.loadView('all'));
    expect(latest.views.all.items.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(api.getNotifications).toHaveBeenLastCalledWith({ view: 'all', limit: 30 }, expect.any(AbortSignal));
  });

  it('shows a failure only when nothing could be loaded', async () => {
    api.getNotifications.mockRejectedValueOnce(new Error('offline'));
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('failed'));
    await act(() => latest.loadView('unread'));
    expect(latest.views.unread.status).toBe('ready');
    // A later reload that fails keeps the rows shown.
    api.getNotifications.mockRejectedValueOnce(new Error('offline'));
    await act(() => latest.refetch());
    expect(latest.views.unread).toMatchObject({ status: 'ready', items: [A, B] });
  });

  it('pages with the cursor, appends without repeating a row, and stops on the last page', async () => {
    api.getNotifications.mockImplementation(({ cursor }: { cursor?: string }) =>
      Promise.resolve(cursor ? page([B, C], 2, null) : page([A, B], 2, 'cur-1')),
    );
    mount();
    await waitFor(() => expect(latest.views.unread.nextCursor).toBe('cur-1'));
    await act(() => latest.loadMore('unread'));
    expect(api.getNotifications).toHaveBeenLastCalledWith({ view: 'unread', cursor: 'cur-1', limit: 30 }, expect.any(AbortSignal));
    expect(latest.views.unread.items.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(latest.views.unread.nextCursor).toBeNull();
    api.getNotifications.mockClear();
    await act(() => latest.loadMore('unread'));
    expect(api.getNotifications).not.toHaveBeenCalled();
  });

  it('says when a next page failed, and tries again when asked', async () => {
    api.getNotifications.mockImplementation(({ cursor }: { cursor?: string }) =>
      cursor ? Promise.reject(new Error('offline')) : Promise.resolve(page([A, B], 2, 'cur-1')),
    );
    mount();
    await waitFor(() => expect(latest.views.unread.nextCursor).toBe('cur-1'));
    await act(() => latest.loadMore('unread'));
    expect(latest.views.unread).toMatchObject({ moreFailed: true, loadingMore: false, nextCursor: 'cur-1' });
    api.getNotifications.mockResolvedValueOnce(page([C], 2, null));
    await act(() => latest.loadMore('unread'));
    expect(latest.views.unread.items.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(latest.views.unread.moreFailed).toBe(false);
  });

  it('reloads the views it has on a Realtime change, keeping the pages loaded past the first', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    await act(() => latest.loadView('all'));
    const D = row('d', '2026-11-19T22:10:00Z');
    api.getNotifications.mockClear();
    api.getNotifications.mockImplementation(({ view }: { view: string }) =>
      Promise.resolve(view === 'unread' ? page([D, A, B], 3) : page([D, A, B, C], 3)),
    );
    await act(async () => {
      realtime.onChange?.();
    });
    await waitFor(() => expect(latest.unreadCount).toBe(3));
    expect(api.getNotifications.mock.calls.map((call) => call[0].view)).toEqual(['unread', 'all']);
    expect(latest.views.unread.items.map((n) => n.id)).toEqual(['d', 'a', 'b']);
    expect(latest.views.all.items.map((n) => n.id)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('asks a reload for as many rows as are shown, and keeps any loaded past its limit', async () => {
    const many = Array.from({ length: 110 }, (_, i) => row(`r${String(i).padStart(3, '0')}`, new Date(Date.UTC(2026, 10, 19, 12) - i * 60_000).toISOString()));
    api.getNotifications.mockImplementation(({ cursor }: { cursor?: string }) =>
      Promise.resolve(cursor === 'c2' ? page(many.slice(60, 110), 110, null) : cursor === 'c1' ? page(many.slice(30, 60), 110, 'c2') : page(many.slice(0, 30), 110, 'c1')),
    );
    mount();
    await waitFor(() => expect(latest.views.unread.nextCursor).toBe('c1'));
    await act(() => latest.loadMore('unread'));
    await act(() => latest.loadMore('unread'));
    expect(latest.views.unread.items).toHaveLength(110);
    api.getNotifications.mockClear();
    api.getNotifications.mockResolvedValueOnce(page(many.slice(0, 100), 110, 'c100'));
    await act(() => latest.refetch());
    expect(api.getNotifications).toHaveBeenCalledWith({ view: 'unread', limit: 100 }, expect.any(AbortSignal));
    expect(latest.views.unread.items).toHaveLength(110);
    expect(latest.views.unread.nextCursor).toBeNull();
  });

  it('reads one first page at a time, and asks once for a view already waiting', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    await act(() => latest.loadView('all'));
    const first = deferred<ApiNotificationsPage>();
    api.getNotifications.mockClear();
    api.getNotifications.mockReturnValueOnce(first.promise).mockResolvedValue(page([A, B, C], 2));
    let done!: Promise<void>;
    await act(async () => {
      done = latest.refetch();
      void latest.refetch();
      void latest.refetch();
    });
    // Only Unread has been asked; All waits for it.
    expect(api.getNotifications).toHaveBeenCalledTimes(1);
    await act(async () => first.resolve(page([A, B], 2)));
    await act(() => done);
    expect(api.getNotifications.mock.calls.map((call) => call[0].view)).toEqual(['unread', 'all']);
  });

  it('catches up when the channel (re)subscribes', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    api.getNotifications.mockClear();
    await act(async () => realtime.onStatus?.('SUBSCRIBED'));
    await waitFor(() => expect(api.getNotifications).toHaveBeenCalledTimes(1));
  });

  it('marks read at once, then asks the server', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    await act(() => latest.loadView('all'));
    const answer = deferred<void>();
    api.markNotificationsRead.mockReturnValueOnce(answer.promise);
    let done!: Promise<void>;
    act(() => {
      done = latest.markRead(['a', 'c']);
    });
    // Before the server answers: read in both lists, and the count is down by the one that was unread.
    expect(latest.views.unread.items.find((n) => n.id === 'a')?.read_at).toBeTruthy();
    expect(latest.views.all.items.find((n) => n.id === 'a')?.read_at).toBeTruthy();
    expect(latest.unreadCount).toBe(1);
    expect(latest.readCount).toBe(2);
    expect(api.markNotificationsRead).toHaveBeenCalledWith(['a']);
    await act(async () => {
      answer.resolve();
      await done;
    });
    expect(latest.unreadCount).toBe(1);
    expect(latest.toasts).toEqual([]);
  });

  it('puts the rows back and says so when marking read fails', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    api.markNotificationsRead.mockRejectedValueOnce(new Error('offline'));
    await act(() => latest.markRead(['a']));
    expect(latest.views.unread.items.find((n) => n.id === 'a')?.read_at).toBeNull();
    expect(latest.unreadCount).toBe(2);
    expect(latest.toasts).toEqual([expect.objectContaining({ variant: 'error', message: "Couldn't mark it read" })]);
    act(() => latest.dismissToast(latest.toasts[0].id));
    expect(latest.toasts).toEqual([]);
  });

  it('keeps a row being marked read read across a reload that lands first', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    const answer = deferred<void>();
    api.markNotificationsRead.mockReturnValueOnce(answer.promise);
    act(() => {
      void latest.markRead(['a']);
    });
    // The server has not applied it yet: it still answers A unread, with a count of 2.
    await act(() => latest.refetch());
    expect(latest.views.unread.items.find((n) => n.id === 'a')?.read_at).toBeTruthy();
    expect(latest.unreadCount).toBe(1);
    // The live region hears the server's own count.
    expect(latest.readCount).toBe(2);
    await act(async () => answer.resolve());
  });

  it('hears an arrival while a mark is pending, and no arrival once it lands', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    const answer = deferred<void>();
    api.markNotificationsRead.mockReturnValueOnce(answer.promise);
    act(() => {
      void latest.markRead(['a']);
    });
    const D = row('d', '2026-11-19T22:10:00Z');
    // Something arrives before the mark lands: the server still counts A, and D.
    api.getNotifications.mockResolvedValueOnce(page([D, A, B], 3));
    await act(() => latest.refetch());
    expect(latest.readCount).toBe(3);
    expect(latest.unreadCount).toBe(2);
    await act(async () => answer.resolve());
    // A slow answer from before the mark landed: still 3, and nothing new.
    api.getNotifications.mockResolvedValueOnce(page([D, A, B], 3));
    await act(() => latest.refetch());
    expect(latest.readCount).toBe(3);
    // Once the server has it: 2, a fall.
    api.getNotifications.mockResolvedValueOnce(page([D, B], 2));
    await act(() => latest.refetch());
    expect(latest.readCount).toBe(2);
    expect(latest.unreadCount).toBe(2);
  });

  it('in a read-only preview, puts marked rows back quietly: no toast, no reload', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    api.markNotificationsRead.mockRejectedValueOnce(new ReadOnlyPreviewError());
    await act(() => latest.markRead(['a']));
    expect(latest.views.unread.items.find((n) => n.id === 'a')?.read_at).toBeNull();
    expect(latest.unreadCount).toBe(2);
    api.getNotifications.mockClear();
    api.markAllNotificationsRead.mockRejectedValueOnce(new ReadOnlyPreviewError());
    await act(() => latest.markAllRead());
    expect(latest.views.unread.items.every((n) => n.read_at === null)).toBe(true);
    expect(latest.unreadCount).toBe(2);
    expect(latest.toasts).toEqual([]);
    await act(async () => {});
    expect(api.getNotifications).not.toHaveBeenCalled();
  });

  it('drops what the last account had in flight when the account changes', async () => {
    const { rerender } = mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    const markAnswer = deferred<void>();
    api.markNotificationsRead.mockReturnValueOnce(markAnswer.promise);
    act(() => {
      void latest.markRead(['a']);
    });
    // A's reload hangs; B's first page must not wait behind it.
    const hanging = deferred<ApiNotificationsPage>();
    api.getNotifications.mockReturnValueOnce(hanging.promise);
    await act(async () => {
      void latest.refetch();
    });
    const aSignal = api.getNotifications.mock.calls.at(-1)?.[1] as AbortSignal;
    const E = row('e', '2026-11-19T22:20:00Z');
    api.getNotifications.mockResolvedValue(page([E], 1));
    auth.userId = 'user-2';
    rerender(
      <NotificationsProvider>
        <Probe />
      </NotificationsProvider>,
    );
    await waitFor(() => expect(latest.views.unread.items.map((n) => n.id)).toEqual(['e']));
    expect(aSignal.aborted).toBe(true);
    expect(latest.unreadCount).toBe(1);
    // A's mark fails, and A's reload answers, after the switch: B's badge and toasts are untouched.
    await act(async () => {
      markAnswer.reject(new Error('offline'));
      hanging.resolve(page([A, B], 2));
    });
    expect(latest.unreadCount).toBe(1);
    expect(latest.readCount).toBe(1);
    expect(latest.views.unread.items.map((n) => n.id)).toEqual(['e']);
    expect(latest.toasts).toEqual([]);
  });

  it('does nothing for rows already read', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    await act(() => latest.loadView('all'));
    await act(() => latest.markRead(['c']));
    expect(api.markNotificationsRead).not.toHaveBeenCalled();
  });

  it('marks everything read at once, and puts it back and asks again when that fails', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    await act(() => latest.markAllRead());
    expect(api.markAllNotificationsRead).toHaveBeenCalled();
    expect(latest.unreadCount).toBe(0);
    expect(latest.views.unread.items.every((n) => n.read_at)).toBe(true);

    api.markAllNotificationsRead.mockRejectedValueOnce(new Error('offline'));
    api.getNotifications.mockClear();
    await act(() => latest.markAllRead());
    // Those it marked come back (here none were unread any more), and the count is asked for again.
    await waitFor(() => expect(api.getNotifications).toHaveBeenCalled());
    expect(latest.toasts[0]).toMatchObject({ message: "Couldn't mark them read" });
  });

  it('takes the count from the latest request to answer', async () => {
    mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    const slow = deferred<ApiNotificationsPage>();
    api.getNotifications.mockReturnValueOnce(slow.promise);
    api.getNotifications.mockResolvedValueOnce(page([A, B, C], 5, 'x'));
    let first!: Promise<void>;
    act(() => {
      first = latest.loadView('unread');
    });
    await act(async () => slow.resolve(page([A], 4)));
    await act(() => first);
    expect(latest.unreadCount).toBe(4);
    await act(() => latest.loadView('all'));
    expect(latest.unreadCount).toBe(5);
  });

  it('closes the channel when it unmounts', async () => {
    const { unmount } = mount();
    await waitFor(() => expect(latest.views.unread.status).toBe('ready'));
    const before = realtime.removed;
    unmount();
    expect(realtime.removed).toBe(before + 1);
  });
});
