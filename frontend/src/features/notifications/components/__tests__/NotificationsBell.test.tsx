import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiNotification } from '@/lib/api';
import type { Class } from '@/lib/classContext';
import { OPEN_SETTINGS_EVENT } from '@/lib/openSettings';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import type { NotificationsList, NotificationsValue } from '../../hooks/useNotifications';

function list(items: ApiNotification[]): NotificationsList {
  return { items, status: 'ready', nextCursor: null, loadingMore: false, moreFailed: false };
}

const state = vi.hoisted(() => ({
  value: null as unknown as NotificationsValue,
  classes: [] as Class[],
  hidden: [] as string[],
  setSelectedClass: vi.fn(),
  preload: vi.fn(),
}));
vi.mock('../../hooks/useNotifications', () => ({ useNotifications: () => state.value }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({
    classes: state.classes,
    visibleClasses: state.classes.filter((c) => !state.hidden.includes(c.id)),
    setSelectedClass: state.setSelectedClass,
  }),
}));
// The panel's chunk, stubbed so the test sees when it is asked for; it still loads the real panel.
vi.mock('../../loadNotificationsPanel', () => ({
  loadNotificationsPanel: () => import('../NotificationsPanel'),
  preloadNotificationsPanel: state.preload,
}));

import { NotificationsBell } from '../NotificationsBell';

function note(id: string, overrides: Partial<ApiNotification> = {}): ApiNotification {
  return {
    id,
    type: 'join_request',
    title: `Notice ${id}`,
    body: '',
    entity_type: 'project',
    entity_id: 'p1',
    read_at: null,
    created_at: '2026-11-19T22:00:00Z',
    class: null,
    team: null,
    actor: null,
    conversation: null,
    message_count: 1,
    ...overrides,
  };
}

function value(items: ApiNotification[], overrides: Partial<NotificationsValue> = {}): NotificationsValue {
  const unread = items.filter((n) => !n.read_at).length;
  return {
    unreadCount: unread,
    readCount: unread,
    views: { unread: list(items.filter((n) => !n.read_at)), all: list(items) },
    refetch: vi.fn().mockResolvedValue(undefined),
    loadView: vi.fn().mockResolvedValue(undefined),
    loadMore: vi.fn().mockResolvedValue(undefined),
    markRead: vi.fn().mockResolvedValue(undefined),
    markAllRead: vi.fn().mockResolvedValue(undefined),
    toasts: [],
    dismissToast: vi.fn(),
    ...overrides,
  };
}

function Where() {
  const location = useLocation();
  return <output data-testid="path">{`${location.pathname}${location.search}${location.state ? ' +state' : ''}`}</output>;
}

function renderBell() {
  return render(
    <MemoryRouter initialEntries={['/app/dashboard']}>
      <NotificationsBell />
      <button type="button">Elsewhere</button>
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const bell = () => screen.getByRole('button', { name: /^Notifications/ });

async function openPanel() {
  fireEvent.click(bell());
  const dialog = screen.getByRole('dialog');
  // The panel's code arrives a moment later; its heading names the dialog.
  await within(dialog).findByRole('heading', { name: 'Notifications' });
  return dialog;
}

beforeEach(() => {
  state.value = value([]);
  state.classes = [];
  state.hidden = [];
  state.setSelectedClass.mockReset();
  state.preload.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('NotificationsBell', () => {
  it('is named with the real count, caps its badge at 9+, and says what it opens', () => {
    state.value = value(Array.from({ length: 12 }, (_, i) => note(`n${i}`)));
    renderBell();
    const button = bell();
    expect(button).toHaveAccessibleName('Notifications, 12 unread');
    expect(button).toHaveClass('gt-icon-button--raised');
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).not.toHaveAttribute('aria-controls');
    expect(button.querySelector('.gt-unread')).toHaveTextContent('9+');
    expect(button.parentElement?.querySelector('.gt-tooltip__bubble')).toHaveTextContent('Notifications');
  });

  it('has no badge and a plain name with nothing unread', () => {
    renderBell();
    expect(bell()).toHaveAccessibleName('Notifications');
    expect(bell().querySelector('.gt-unread')).toBeNull();
  });

  it('starts loading the panel when the pointer or focus reaches it', () => {
    renderBell();
    expect(state.preload).not.toHaveBeenCalled();
    fireEvent.mouseEnter(bell());
    expect(state.preload).toHaveBeenCalledTimes(1);
    fireEvent.focus(bell());
    expect(state.preload).toHaveBeenCalledTimes(2);
  });

  it('opens a dialog labelled by the panel\'s heading, reloads the list, and puts focus on the first row', async () => {
    state.value = value([note('a'), note('b', { created_at: '2026-11-19T21:00:00Z' })]);
    renderBell();
    const dialog = await openPanel();
    expect(bell()).toHaveAttribute('aria-expanded', 'true');
    expect(bell()).toHaveAttribute('aria-controls', dialog.id);
    expect(dialog).toHaveAccessibleName('Notifications');
    expect(state.value.refetch).toHaveBeenCalledTimes(1);
    expect(state.preload).toHaveBeenCalled();
    await waitFor(() => expect(within(dialog).getAllByRole('button', { name: /Notice a/ })[0]).toHaveFocus());
  });

  it('closes on Esc with focus back on the bell', async () => {
    state.value = value([note('a')]);
    renderBell();
    await openPanel();
    await waitFor(() => expect(document.activeElement?.closest('[role="dialog"]')).not.toBeNull());
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bell()).toHaveFocus();
    expect(bell()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on a click outside, leaving focus where it went', async () => {
    renderBell();
    await openPanel();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    fireEvent.mouseDown(elsewhere);
    elsewhere.focus();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(elsewhere).toHaveFocus();
  });

  it('closes when focus tabs out of it', async () => {
    renderBell();
    const dialog = await openPanel();
    const settings = within(dialog).getByRole('button', { name: 'Notification settings' });
    fireEvent.blur(settings, { relatedTarget: screen.getByRole('button', { name: 'Elsewhere' }) });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays open when a row under focus goes away (marked read)', async () => {
    renderBell();
    const dialog = await openPanel();
    fireEvent.blur(within(dialog).getByRole('button', { name: 'Notification settings' }), { relatedTarget: null });
    expect(screen.getByRole('dialog')).toBe(dialog);
  });

  it('toggles closed from the bell', async () => {
    renderBell();
    await openPanel();
    fireEvent.click(bell());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens Settings on Email from the foot, closing the panel', async () => {
    const asked = vi.fn();
    window.addEventListener(OPEN_SETTINGS_EVENT, asked);
    renderBell();
    const dialog = await openPanel();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Notification settings' }));
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toEqual({ section: 'email' });
    expect(screen.queryByRole('dialog')).toBeNull();
    window.removeEventListener(OPEN_SETTINGS_EVENT, asked);
  });

  it('passes Mark read and Mark all read to the list', async () => {
    state.value = value([note('a')]);
    renderBell();
    const dialog = await openPanel();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark read' }));
    expect(state.value.markRead).toHaveBeenCalledWith(['a']);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark all read' }));
    expect(state.value.markAllRead).toHaveBeenCalled();
  });

  it('shows the list\'s toasts', async () => {
    state.value = value([], { toasts: [{ id: 1, variant: 'error', message: "Couldn't mark it read" }] });
    renderBell();
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't mark it read");
  });
});

describe('NotificationsBell — opening a row', () => {
  async function openRow(notification: ApiNotification) {
    state.value = value([notification]);
    renderBell();
    const dialog = await openPanel();
    fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(notification.title) }));
  }

  it('marks it read, closes, and opens a mention\'s card on the board', async () => {
    await openRow(note('m', { type: 'mention', title: 'Ashton Liu mentioned you on GT-42', entity_type: 'scrum_task', entity_id: 'p9:t4' }));
    expect(state.value.markRead).toHaveBeenCalledWith(['m']);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bell()).toHaveFocus();
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/projects/p9/board?task=t4'));
  });

  it('opens Home with its join requests', async () => {
    await openRow(note('j'));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/home +state'));
  });

  it('opens a class notice in its class, selected with the page', async () => {
    const beta = { id: 'beta', name: 'Beta' } as Class;
    state.classes = [beta];
    await openRow(note('r', { type: 'upload_roster', title: 'Upload your roster', entity_type: 'class', entity_id: 'beta' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/roster'));
    expect(state.setSelectedClass).toHaveBeenCalledWith(beta);
  });

  it('opens nothing for a class not in the list, rather than that page of the selected class', async () => {
    await openRow(note('l', { type: 'late_window_opened', title: 'Late submissions open for TSR 9', entity_type: 'class', entity_id: 'gone' }));
    await act(async () => {});
    expect(screen.getByTestId('path')).toHaveTextContent('/app/dashboard');
    expect(state.setSelectedClass).not.toHaveBeenCalled();
    // Still marked read: it was seen.
    expect(state.value.markRead).toHaveBeenCalledWith(['l']);
  });

  it('opens nothing for a class the reader hid, which cannot be selected', async () => {
    state.classes = [{ id: 'beta', name: 'Beta' } as Class];
    state.hidden = ['beta'];
    await openRow(note('d', { type: 'join_rejected', title: 'Join request declined', class: { id: 'beta', name: 'Beta' } }));
    await act(async () => {});
    expect(screen.getByTestId('path')).toHaveTextContent('/app/dashboard');
    expect(state.setSelectedClass).not.toHaveBeenCalled();
  });

  it('opens Settings on Profile for the profile reminder', async () => {
    const asked = vi.fn();
    window.addEventListener(OPEN_SETTINGS_EVENT, asked);
    await openRow(note('p', { type: 'complete_profile', title: 'Complete your profile', entity_type: 'profile' }));
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toEqual({ section: 'profile' });
    window.removeEventListener(OPEN_SETTINGS_EVENT, asked);
  });

  it('does not mark a read row again', async () => {
    state.value = value([note('a', { read_at: '2026-11-19T22:10:00Z' })]);
    renderBell();
    const dialog = await openPanel();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'All' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Notice a/ }));
    expect(state.value.markRead).not.toHaveBeenCalled();
  });
});

describe('NotificationsBell — motion', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());

  it('leaves over the new page with its list as it was, though the row opened is read at once', async () => {
    state.value = value([note('a'), note('b')], {
      markRead: vi.fn(() => {
        state.value = value([note('a', { read_at: '2026-11-19T22:00:00Z' }), note('b')]);
        return Promise.resolve();
      }),
    });
    renderBell();
    const dialog = await openPanel();
    fireEvent.click(within(dialog).getByRole('button', { name: /Notice a/ }));
    expect(state.value.unreadCount).toBe(1);
    expect(dialog.closest('[inert]')).not.toBeNull();
    expect(bell()).toHaveFocus();
    expect(within(dialog).getByText('Notice a').closest('[data-folding]')).toBeNull();
    expect(within(dialog).getByText('Notice a').closest('.gt-fold--shut')).toBeNull();
    await motion.finish();
    expect(dialog).not.toBeInTheDocument();
  });

  it('glides to its height when the list lands', async () => {
    let tall = false;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 400, tall ? 500 : 160));
    state.value = value([], { views: { unread: { ...list([]), status: 'loading' }, all: list([]) } });
    const { rerender } = renderBell();
    await openPanel();
    motion.played.length = 0;
    tall = true;
    state.value = value([note('a')]);
    rerender(
      <MemoryRouter>
        <NotificationsBell />
      </MemoryRouter>,
    );
    const glide = motion.played.find(({ el }) => el.matches('.gt-popover'));
    expect(glide?.frames).toEqual([{ height: '160px' }, { height: '500px' }]);
  });
});

describe('NotificationsBell — the live region', () => {
  function rerenderWith(utils: ReturnType<typeof renderBell>, readCount: number | null) {
    state.value = { ...state.value, readCount, unreadCount: readCount ?? 0 };
    utils.rerender(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <NotificationsBell />
      </MemoryRouter>,
    );
  }
  const region = () => document.querySelector('.gt-notifications-bell [aria-live="polite"]') as HTMLElement;

  it('says how many arrived when the count rises, and nothing on the first read or a fall', () => {
    state.value = value([], { readCount: null, unreadCount: 0 });
    const utils = renderBell();
    expect(region()).toHaveAttribute('role', 'status');
    rerenderWith(utils, 3);
    expect(region()).toHaveTextContent('');
    rerenderWith(utils, 4);
    expect(region()).toHaveTextContent('1 new notification');
    const first = region().firstElementChild;
    rerenderWith(utils, 3);
    expect(region()).toHaveTextContent('');
    rerenderWith(utils, 4);
    // The same words again, in a new node, so they are spoken again.
    expect(region()).toHaveTextContent('1 new notification');
    const second = region().firstElementChild;
    expect(second).not.toBe(first);
    rerenderWith(utils, 5);
    expect(region()).toHaveTextContent('1 new notification');
    expect(region().firstElementChild).not.toBe(second);
    rerenderWith(utils, 8);
    expect(region()).toHaveTextContent('3 new notifications');
  });
});

describe('NotificationsBell on a phone', () => {
  it('pins the panel under the header as a sheet, 8px from each side', () => {
    renderBell();
    const [sheet] = cssRules('.gt-notifications-bell__popover.gt-popover', 'max-width: 768px');
    expect(sheet.getPropertyValue('position')).toBe('fixed');
    expect(sheet.getPropertyValue('left')).toBe('8px');
    expect(sheet.getPropertyValue('right')).toBe('8px');
    // Under the preview banner too, while previewing.
    expect(sheet.getPropertyValue('top')).toBe('calc(var(--gt-app-header-top, 0px) + var(--gt-app-header-h, 64px) + 4px)');
  });
});
