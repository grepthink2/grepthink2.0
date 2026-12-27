import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../hooks/useNotifications', () => ({
  useNotifications: () => {
    const list = { items: [], status: 'ready', nextCursor: null, loadingMore: false, moreFailed: false };
    const noop = () => Promise.resolve();
    return {
      unreadCount: 0, readCount: 0, views: { unread: list, all: list },
      refetch: noop, loadView: noop, loadMore: noop, markRead: noop, markAllRead: noop, toasts: [], dismissToast: noop,
    };
  },
}));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ visibleClasses: [], setSelectedClass: vi.fn() }) }));
// The panel's chunk fails to load, as after a deploy that removed it.
vi.mock('../../loadNotificationsPanel', () => ({
  loadNotificationsPanel: () => Promise.reject(new Error('Failed to fetch dynamically imported module')),
  preloadNotificationsPanel: () => {},
}));

import { NotificationsBell } from '../NotificationsBell';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('NotificationsBell — the panel\'s code fails to load', () => {
  it('says so inside the dialog, which keeps its name', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter>
        <NotificationsBell />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    const dialog = screen.getByRole('dialog');
    // Named before the panel arrives, too.
    expect(dialog).toHaveAccessibleName('Notifications');
    expect(await within(dialog).findByText("Notifications didn't load. Reload the page to try again.")).toBeInTheDocument();
    expect(within(dialog).queryByRole('heading')).toBeNull();
    expect(dialog).toHaveAccessibleName('Notifications');
  });
});
