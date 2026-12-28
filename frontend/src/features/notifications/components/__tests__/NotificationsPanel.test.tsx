import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiNotification } from '@/lib/api';
import { cssRules } from '@/test/cssRules';
import type { NotificationsList } from '../../hooks/useNotifications';
import type { NotificationView } from '../../notificationsModel';
import NotificationsPanel, { type NotificationsPanelProps } from '../NotificationsPanel';

// A fixed-offset zone (UTC-8) and a pinned clock: Thu Nov 19, 2026, 2:30 PM there.
const ZONE = 'Etc/GMT+8';
const NOW = new Date('2026-11-19T22:30:00Z');

function note(id: string, created_at: string, overrides: Partial<ApiNotification> = {}): ApiNotification {
  return {
    id,
    type: 'join_request',
    title: `Notice ${id}`,
    body: `Body of ${id}`,
    entity_type: 'project',
    entity_id: 'p1',
    read_at: null,
    created_at,
    class: { id: 'c1', name: 'CSE 115A' },
    team: { id: 'p1', name: 'Trailhead' },
    actor: null,
    conversation: null,
    message_count: 1,
    ...overrides,
  };
}

function list(items: ApiNotification[], fields: Partial<NotificationsList> = {}): NotificationsList {
  return { items, status: 'ready', nextCursor: null, loadingMore: false, moreFailed: false, ...fields };
}

const IDLE = list([], { status: 'idle' });

type Handlers = Pick<NotificationsPanelProps, 'onOpen' | 'onLoadView' | 'onLoadMore' | 'onSettings' | 'onMarkAllRead'> & {
  onMarkRead: (ids: string[]) => void;
};

/** The panel over lists it can change, as the hook does: Mark read turns the rows read at once. */
function Harness({ initial, handlers }: { initial: Record<NotificationView, NotificationsList>; handlers: Handlers }) {
  const [views, setViews] = useState(initial);
  const unread = new Set([...views.unread.items, ...views.all.items].filter((n) => !n.read_at).map((n) => n.id));
  const markRead = (ids: string[]) => {
    handlers.onMarkRead(ids);
    const mark = (l: NotificationsList) => ({
      ...l,
      items: l.items.map((n) => (ids.includes(n.id) ? { ...n, read_at: '2026-11-19T22:30:00Z' } : n)),
    });
    setViews((current) => ({ unread: mark(current.unread), all: mark(current.all) }));
  };
  return (
    <NotificationsPanel
      headingId="notif-heading"
      views={views}
      unreadCount={unread.size}
      now={NOW}
      timeZone={ZONE}
      {...handlers}
      onMarkRead={markRead}
    />
  );
}

function setup(initial: Partial<Record<NotificationView, NotificationsList>> = {}) {
  const handlers: Handlers = {
    onOpen: vi.fn(),
    onMarkRead: vi.fn(),
    onMarkAllRead: vi.fn(),
    onLoadView: vi.fn(),
    onLoadMore: vi.fn(),
    onSettings: vi.fn(),
  };
  const utils = render(<Harness initial={{ unread: IDLE, all: IDLE, ...initial }} handlers={handlers} />);
  return { ...utils, handlers };
}

const rowButtons = () => Array.from(document.querySelectorAll<HTMLElement>('.gt-notif__main'));
const views = () => screen.getByRole('radiogroup', { name: 'Show' });

const A = note('a', '2026-11-19T22:00:00Z');
const B = note('b', '2026-11-19T21:00:00Z');
const C = note('c', '2026-11-18T21:00:00Z');
const OLD = note('old', '2026-11-02T21:00:00Z', { read_at: '2026-11-02T22:00:00Z' });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NotificationsPanel states', () => {
  it('shows skeleton rows while the first page loads, with words for a screen reader', () => {
    setup({ unread: list([], { status: 'loading' }) });
    expect(screen.getByRole('status')).toHaveTextContent('Loading notifications');
    expect(document.querySelector('.gt-notifications__loading')).toHaveAttribute('aria-busy', 'true');
    // Nothing to focus yet: the view switch has it.
    expect(within(views()).getByRole('radio', { name: 'Unread' })).toHaveFocus();
  });

  it('says it failed and tries again', async () => {
    const { handlers } = setup({ unread: list([], { status: 'failed' }) });
    expect(screen.getByText("Notifications didn't load.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(handlers.onLoadView).toHaveBeenCalledWith('unread');
  });

  it('is all caught up in Unread, and Show all loads All the first time', async () => {
    const { handlers } = setup({ unread: list([]) });
    expect(screen.getByRole('heading', { name: "You're all caught up" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(handlers.onLoadView).toHaveBeenCalledWith('all');
    expect(within(views()).getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true');
    expect(document.querySelector('.gt-notifications__loading')).not.toBeNull();
  });

  it('has nothing in the last 30 days in an empty All', async () => {
    setup({ unread: list([]), all: list([]) });
    await userEvent.click(within(views()).getByRole('radio', { name: 'All' }));
    expect(screen.getByRole('heading', { name: 'Nothing in the last 30 days' })).toBeInTheDocument();
    expect(screen.queryByText('Last 30 days')).toBeNull();
  });
});

describe('NotificationsPanel rows', () => {
  it('lists Unread under day labels, with the count on its switch and Mark all read', () => {
    setup({ unread: list([A, B, C]) });
    expect(screen.getByRole('heading', { level: 2, name: 'Notifications' })).toHaveAttribute('id', 'notif-heading');
    expect(within(views()).getByRole('radio', { name: 'Unread 3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark all read' })).toBeInTheDocument();
    const today = screen.getByRole('list', { name: 'Today' });
    expect(within(today).getAllByRole('listitem')).toHaveLength(2);
    expect(within(screen.getByRole('list', { name: 'Yesterday' })).getAllByRole('listitem')).toHaveLength(1);
    // The row says its kind and that it is unread, and is described by its body and its where and when.
    const first = rowButtons()[0];
    expect(first).toHaveAccessibleName('Join request, unread: Notice a');
    expect(first).toHaveAccessibleDescription('Body of a CSE 115A · Trailhead 30 min ago');
    expect(first.querySelector('time')).toHaveAttribute('title', 'Thu, Nov 19, 2:00 PM');
    expect(first.closest('.gt-notif')?.querySelector('.gt-new-dot')).not.toBeNull();
    expect(screen.queryByText('Last 30 days')).toBeNull();
  });

  it('keeps read rows in All, quieter and without Mark read, and says how far back it goes', async () => {
    setup({ unread: list([A]), all: list([A, OLD]) });
    await userEvent.click(within(views()).getByRole('radio', { name: 'Unread 1' }));
    await userEvent.click(within(views()).getByRole('radio', { name: 'All' }));
    const read = rowButtons()[1].closest('.gt-notif') as HTMLElement;
    expect(read).toHaveClass('gt-notif--read');
    expect(within(read).queryByRole('button', { name: 'Mark read' })).toBeNull();
    expect(read.querySelector('.gt-new-dot')).toBeNull();
    expect(rowButtons()[1]).toHaveAccessibleName('Join request: Notice old');
    expect(screen.getByText('Last 30 days')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Earlier' })).toBeInTheDocument();
  });

  it('folds a conversation\'s messages of one day into one row in All', async () => {
    const message = (id: string, at: string, extra: Partial<ApiNotification> = {}) =>
      note(id, at, {
        type: 'message',
        title: 'New message from Ravi Patel',
        body: 'Pushed the fix',
        entity_type: 'conversation',
        entity_id: 'conv-1',
        actor: { id: 'u1', name: 'Ravi Patel', image_url: null },
        conversation: { id: 'conv-1', kind: 'team', name: 'Trailhead' },
        ...extra,
      });
    const items = [message('m2', '2026-11-19T22:00:00Z', { message_count: 2 }), message('m1', '2026-11-19T20:00:00Z', { read_at: '2026-11-19T20:10:00Z' })];
    setup({ unread: list([items[0]]), all: list(items) });
    // Unread: the one unread row, worded from its count.
    expect(screen.getByText('2 new messages in Trailhead')).toBeInTheDocument();
    expect(await screen.findByText('Ravi Patel: Pushed the fix')).toBeInTheDocument();
    await userEvent.click(within(views()).getByRole('radio', { name: 'All' }));
    expect(rowButtons()).toHaveLength(1);
    // The fold counts the new messages while any is unread.
    expect(screen.getByText('2 new messages in Trailhead')).toBeInTheDocument();
    expect(rowButtons()[0].closest('.gt-notif')).toHaveClass('gt-notif--group');
  });

  it('opens a row with Enter, and Notification settings from the foot', async () => {
    const { handlers } = setup({ unread: list([A, B]) });
    const user = userEvent.setup();
    expect(rowButtons()[0]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(handlers.onOpen).toHaveBeenCalledWith(expect.objectContaining({ key: 'a', ids: ['a'] }));
    await user.click(screen.getByRole('button', { name: 'Notification settings' }));
    expect(handlers.onSettings).toHaveBeenCalled();
  });
});

describe('NotificationsPanel keyboard', () => {
  it('moves among rows as one tab stop: arrows, Home and End', async () => {
    setup({ unread: list([A, B, C]) });
    const user = userEvent.setup();
    const rows = rowButtons();
    expect(rows[0]).toHaveFocus();
    expect(rows.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    await user.keyboard('{ArrowDown}');
    expect(rows[1]).toHaveFocus();
    expect(rows.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    await user.keyboard('{End}');
    expect(rows[2]).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(rows[2]).toHaveFocus();
    await user.keyboard('{Home}');
    expect(rows[0]).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(rows[0]).toHaveFocus();
  });

  it('tabs from a row to its Mark read, then to the foot; Shift+Tab reaches the view switch', async () => {
    setup({ unread: list([A, B]) });
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getAllByRole('button', { name: 'Mark read' })[0]).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Notification settings' })).toHaveFocus();
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(within(views()).getByRole('radio', { name: 'Unread 2' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Mark all read' })).toHaveFocus();
  });

  it('after Mark read in Unread, focuses the row that took its place, then the view switch', async () => {
    const { handlers } = setup({ unread: list([A, B]) });
    const user = userEvent.setup();
    await user.click(screen.getAllByRole('button', { name: 'Mark read' })[0]);
    expect(handlers.onMarkRead).toHaveBeenCalledWith(['a']);
    expect(rowButtons()).toHaveLength(1);
    expect(rowButtons()[0]).toHaveTextContent('Notice b');
    expect(rowButtons()[0]).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Mark read' }));
    expect(within(views()).getByRole('radio', { name: 'Unread' })).toHaveFocus();
    expect(screen.getByRole('heading', { name: "You're all caught up" })).toBeInTheDocument();
  });

  it('after Mark read in All, focuses the row below, or above on the last row', async () => {
    setup({ unread: list([A, B, C]), all: list([A, B, C]) });
    const user = userEvent.setup();
    await user.click(within(views()).getByRole('radio', { name: 'All' }));
    await user.click(within(rowButtons()[0].closest('.gt-notif') as HTMLElement).getByRole('button', { name: 'Mark read' }));
    expect(rowButtons()).toHaveLength(3);
    expect(rowButtons()[1]).toHaveFocus();
    await user.click(within(rowButtons()[2].closest('.gt-notif') as HTMLElement).getByRole('button', { name: 'Mark read' }));
    expect(rowButtons()[1]).toHaveFocus();
  });

  it('after Mark all read, focuses the view switch', async () => {
    const { handlers } = setup({ unread: list([A, B]) });
    await userEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    expect(handlers.onMarkAllRead).toHaveBeenCalled();
    expect(within(views()).getByRole('radio', { name: 'Unread 2' })).toHaveFocus();
  });

  it('keeps each view\'s scroll position', async () => {
    setup({ unread: list([A, B]), all: list([A, B, OLD]) });
    const scroll = document.querySelector('.gt-notifications__scroll') as HTMLElement;
    scroll.scrollTop = 120;
    fireEvent.scroll(scroll);
    await userEvent.click(within(views()).getByRole('radio', { name: 'All' }));
    expect(scroll.scrollTop).toBe(0);
    scroll.scrollTop = 40;
    fireEvent.scroll(scroll);
    await userEvent.click(within(views()).getByRole('radio', { name: 'Unread 2' }));
    expect(scroll.scrollTop).toBe(120);
    await userEvent.click(within(views()).getByRole('radio', { name: 'All' }));
    expect(scroll.scrollTop).toBe(40);
  });
});

describe('NotificationsPanel paging', () => {
  const many = Array.from({ length: 6 }, (_, i) => note(`n${i}`, new Date(Date.UTC(2026, 10, 19, 21) - i * 60_000).toISOString()));

  it('asks for the next page as the keyboard nears the end', async () => {
    const { handlers } = setup({ unread: list(many, { nextCursor: 'cur' }) });
    const user = userEvent.setup();
    await user.keyboard('{ArrowDown}');
    expect(handlers.onLoadMore).not.toHaveBeenCalled();
    await user.keyboard('{End}');
    expect(handlers.onLoadMore).toHaveBeenCalledWith('unread');
  });

  it('asks for the next page when the end of the list scrolls into view', () => {
    let seen: IntersectionObserverCallback = () => {};
    const observe = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) {
        seen = callback;
      }
      observe = observe;
      disconnect() {}
    });
    const { handlers } = setup({ unread: list(many, { nextCursor: 'cur' }) });
    expect(observe).toHaveBeenCalledWith(document.querySelector('.gt-notifications__sentinel'));
    act(() => seen([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(handlers.onLoadMore).toHaveBeenCalledWith('unread');
  });

  it('asks again after a page whose rows all fold into rows already shown', async () => {
    const observe = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      observe = observe;
      disconnect() {}
    });
    const message = (id: string, at: string) =>
      note(id, at, {
        type: 'message', title: 'New message from Ravi Patel', entity_type: 'conversation', entity_id: 'conv-1',
        read_at: '2026-11-19T22:20:00Z', conversation: { id: 'conv-1', kind: 'team', name: 'Trailhead' },
      });
    // Stable handlers, as the hook's are: only the list changes between renders.
    const handlers = {
      onOpen: vi.fn(), onMarkRead: vi.fn(), onMarkAllRead: vi.fn(), onLoadView: vi.fn(), onLoadMore: vi.fn(), onSettings: vi.fn(),
    };
    const props = (items: ApiNotification[], nextCursor: string): NotificationsPanelProps => ({
      headingId: 'h', views: { unread: list([]), all: list(items, { nextCursor }) }, unreadCount: 0, now: NOW, timeZone: ZONE,
      ...handlers,
    });
    const first = [message('m3', '2026-11-19T22:00:00Z')];
    const { rerender } = render(<NotificationsPanel {...props(first, 'c1')} />);
    await userEvent.click(within(views()).getByRole('radio', { name: 'All' }));
    const before = observe.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    // The next page holds only earlier messages of the same conversation that day: still one row.
    rerender(<NotificationsPanel {...props([...first, message('m2', '2026-11-19T21:00:00Z')], 'c2')} />);
    expect(rowButtons()).toHaveLength(1);
    expect(observe.mock.calls.length).toBeGreaterThan(before);
  });

  it('shows a page loading, and after a failure waits for Load more', async () => {
    const observe = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      observe = observe;
      disconnect() {}
    });
    const { handlers, unmount } = setup({ unread: list(many, { nextCursor: 'cur', loadingMore: true }) });
    expect(screen.getByRole('status')).toHaveTextContent('Loading more notifications');
    unmount();
    observe.mockClear();
    const failed = setup({ unread: list(many, { nextCursor: 'cur', moreFailed: true }) });
    expect(observe).not.toHaveBeenCalled();
    expect(document.querySelector('.gt-notifications__sentinel')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(failed.handlers.onLoadMore).toHaveBeenCalledWith('unread');
    expect(handlers.onLoadMore).not.toHaveBeenCalled();
  });
});

describe('NotificationsPanel on a phone', () => {
  it('has 44px rows and fits under the header', () => {
    setup({ unread: list([A]) });
    const [row] = cssRules('.gt-notif__main', 'max-width: 768px');
    expect(row.getPropertyValue('min-height')).toBe('44px');
    const panel = cssRules('.gt-notifications', 'max-width: 768px')[0];
    expect(panel.getPropertyValue('max-height')).toBe('calc(100dvh - var(--gt-app-header-top, 0px) - var(--gt-app-header-h, 64px) - 16px)');
  });

  it('gives its own controls 44px at 768px, where the kit\'s phone rules have not started', () => {
    setup({ unread: list([A]) });
    for (const selector of [
      '.gt-notif__actions .gt-icon-button',
      '.gt-notifications__views .gt-segmented .gt-segmented__option',
      '.gt-notifications__head .gt-button',
      '.gt-notifications__foot .gt-button',
    ]) {
      const [rule] = cssRules(selector, 'max-width: 768px');
      expect(rule.getPropertyValue('min-height'), selector).toBe('44px');
    }
    expect(cssRules('.gt-notif__actions .gt-icon-button', 'max-width: 768px')[0].getPropertyValue('min-width')).toBe('44px');
  });
});
