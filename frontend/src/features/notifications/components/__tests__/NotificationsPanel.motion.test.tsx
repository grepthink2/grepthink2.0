import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiNotification } from '@/lib/api';
import { stubMotion } from '@/test/motion';
import type { NotificationsList } from '../../hooks/useNotifications';
import NotificationsPanel from '../NotificationsPanel';

const ZONE = 'Etc/GMT+8';
/** Thu Nov 19, 2026, 2:30 PM at UTC-8. */
const NOW = new Date('2026-11-19T22:30:00Z');

const note = (id: string, created_at: string): ApiNotification => ({
  id, type: 'join_request', title: `Notice ${id}`, body: `Body of ${id}`, entity_type: 'project', entity_id: 'p1',
  read_at: null, created_at, class: null, team: null, actor: null, conversation: null, message_count: 1,
});
const read = (n: ApiNotification): ApiNotification => ({ ...n, read_at: NOW.toISOString() });
const list = (items: ApiNotification[], fields: Partial<NotificationsList> = {}): NotificationsList =>
  ({ items, status: 'ready', nextCursor: null, loadingMore: false, moreFailed: false, ...fields });

const A = note('a', '2026-11-19T22:00:00Z');
const B = note('b', '2026-11-19T21:00:00Z');
const C = note('c', '2026-11-18T21:00:00Z');
const NEW = note('new', '2026-11-19T22:29:00Z');

const onShape = vi.fn();
const onMarkAllRead = vi.fn();
const onLoadMore = vi.fn();
const panel = (unread: NotificationsList, all: NotificationsList = list([], { status: 'idle' }), more = 0) => (
  <NotificationsPanel
    headingId="h"
    views={{ unread, all }}
    unreadCount={unread.items.filter((n) => !n.read_at).length + more}
    now={NOW}
    timeZone={ZONE}
    onOpen={() => {}}
    onMarkRead={() => {}}
    onMarkAllRead={onMarkAllRead}
    onLoadView={() => {}}
    onLoadMore={onLoadMore}
    onSettings={() => {}}
    onShape={onShape}
  />
);
const button = (id: string) => screen.getByText(`Notice ${id}`).closest('button') as HTMLElement;
const row = (id: string) => button(id).closest('.gt-notif') as HTMLElement;
const markRead = (id: string) => fireEvent.click(within(row(id)).getByRole('button', { name: 'Mark read' }));
const leaving = (el: Element) => el.closest('[inert]') !== null;

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.clearAllMocks();
  motion = stubMotion();
});
afterEach(() => motion.restore());

describe('Unread', () => {
  it('folds a read row away, with its day when it is the last, and focuses the row that takes its place', async () => {
    const { rerender } = render(panel(list([A, B, C])));
    expect(document.querySelector('[data-folding]')).toBeNull();
    const [a, c] = [row('a'), row('c')];
    markRead('a');
    rerender(panel(list([read(A), B, C])));
    expect(leaving(a)).toBe(true);
    expect(a).toHaveTextContent('Notice a');
    expect(button('b')).toHaveFocus();
    await motion.finish();
    expect(a).not.toBeInTheDocument();

    markRead('c');
    rerender(panel(list([read(A), B, read(C)])));
    expect(leaving(c)).toBe(true);
    expect(leaving(screen.getByText('Yesterday'))).toBe(true);
    expect(button('b')).toHaveFocus();
    await motion.finish();
    expect(screen.queryByText('Yesterday')).not.toBeInTheDocument();

    // The request failed: the row folds back in.
    rerender(panel(list([read(A), B, C])));
    expect(row('c').closest('.gt-fold')).not.toBeNull();
    expect(leaving(row('c'))).toBe(false);
  });

  it('takes an arrival while a row is read: the one folds in, the other out, and the focus stays on a row that is staying', async () => {
    const { rerender } = render(panel(list([A, B, C])));
    const a = row('a');
    markRead('a');
    rerender(panel(list([read(A), B, C])));
    expect(button('b')).toHaveFocus();
    rerender(panel(list([NEW, read(A), B, C])));
    expect(leaving(a)).toBe(true);
    expect(row('new').closest('.gt-fold')).toHaveAttribute('data-folding');
    expect(button('b')).toHaveFocus();
    // The focused row is still the one tab stop, though the arrival moved it down.
    expect(button('b').tabIndex).toBe(0);
    expect(button('new').tabIndex).toBe(-1);
    await motion.finish();
    expect(a).not.toBeInTheDocument();
    fireEvent.keyDown(button('b'), { key: 'ArrowDown' });
    expect(button('c')).toHaveFocus();
  });

  it('has the next page there at once', () => {
    const { rerender } = render(panel(list([A], { nextCursor: 'n' })));
    rerender(panel(list([A], { nextCursor: 'n', loadingMore: true })));
    rerender(panel(list([A, B, C])));
    expect(row('c')).toBeInTheDocument();
    expect(document.querySelector('[data-folding]')).toBeNull();
  });

  it('is not caught up while there are more to load: it loads, or says it could not', async () => {
    const { rerender } = render(panel(list([A], { nextCursor: 'n' }), undefined, 12));
    rerender(panel(list([read(A)], { nextCursor: 'n' }), undefined, 12));
    expect(screen.queryByText("You're all caught up")).not.toBeInTheDocument();
    await motion.finish();
    expect(screen.getByRole('status')).toHaveTextContent('Loading notifications');
    expect(document.querySelector('.gt-notifications__sentinel')).toBeInTheDocument();
    rerender(panel(list([read(A)], { nextCursor: 'n', moreFailed: true }), undefined, 12));
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(onLoadMore).toHaveBeenCalledWith('unread');
    rerender(panel(list([read(A)], { nextCursor: 'n' }), undefined, 0));
    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
  });

  it('crossfades to all caught up on Mark all read, and tells the card its shape changed', async () => {
    onMarkAllRead.mockImplementation(() => rerender(panel(list([read(A), read(B)]))));
    const { rerender } = render(panel(list([A, B])));
    const a = row('a');
    const before = onShape.mock.lastCall?.[0];
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    expect(screen.getByText("You're all caught up").closest('[inert]')).toBeNull();
    expect(leaving(a)).toBe(true);
    expect(a).toHaveTextContent('Notice a');
    expect(onShape.mock.lastCall?.[0]).not.toBe(before);
    await motion.finish();
    expect(a).not.toBeInTheDocument();
  });
});

describe('All', () => {
  it('fades a row from unread to read, with its name right at once and its button’s room kept', async () => {
    const { rerender } = render(panel(list([A, B]), list([A, B])));
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    const a = row('a');
    expect(button('a')).toHaveAccessibleName('Join request, unread: Notice a');
    markRead('a');
    rerender(panel(list([read(A), B]), list([read(A), B])));
    const main = a.querySelector('.gt-notif__main') as HTMLElement;
    expect(main).toHaveAccessibleName('Join request: Notice a');
    expect(button('b')).toHaveFocus();
    expect(leaving(a.querySelector('.gt-new-dot') as Element)).toBe(true);
    await motion.finish();
    expect(a.querySelector('.gt-new-dot')).toBeNull();
    expect(within(a).queryByRole('button', { name: 'Mark read' })).not.toBeInTheDocument();
    expect(a.querySelector('.gt-notif__actions')).not.toBeNull();
  });
});
