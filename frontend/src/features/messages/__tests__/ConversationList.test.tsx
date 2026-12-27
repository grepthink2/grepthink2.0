import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiConversationSummary } from '@/lib/api';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
// Both reach for app context (the inbox hook, the router) this list does not need.
vi.mock('../components/ConversationMenu', () => ({ ConversationMenu: () => null }));
vi.mock('../components/NewConversationSearch', () => ({ NewConversationSearch: () => null }));
// The rows come by props; the inbox provider supplies only a failed load and its retry.
const inbox = vi.hoisted(() => ({ error: null as string | null, refetch: vi.fn(() => Promise.resolve()) }));
vi.mock('../hooks/useConversations', () => ({ useConversations: () => inbox }));

beforeEach(() => {
  inbox.error = null;
  inbox.refetch.mockClear();
});

import { ConversationList } from '../components/ConversationList';

function conversation(overrides: Partial<ApiConversationSummary>): ApiConversationSummary {
  return {
    id: 'c1',
    type: 'dm',
    project_id: null,
    team_name: null,
    participants: [],
    other_user: null,
    last_message: null,
    unread_count: 0,
    other_user_last_read_at: null,
    can_send: true,
    last_message_at: '2026-10-11T10:00:00Z',
    ...overrides,
  };
}

function message(sender_id: string, body: string): ApiConversationSummary['last_message'] {
  return { id: 'm1', sender_id, body, created_at: '2026-10-11T10:00:00Z' };
}

/** The name row and the second row of the list item titled `name`. */
function rowsOf(name: string): [HTMLElement, HTMLElement] {
  const item = screen.getByText(name).closest('li');
  const rows = item?.querySelectorAll<HTMLElement>('.messages-list__row') ?? [];
  if (rows.length !== 2) throw new Error(`expected two rows for ${name}`);
  return [rows[0], rows[1]];
}

describe('ConversationList rows', () => {
  it.each([
    ['team_instructor', 'Instructor'],
    ['team_ta', 'TA'],
  ] as const)('a %s row moves its label beside the unread count and drops the preview', (type, label) => {
    render(
      <ConversationList
        loading={false}
        conversations={[
          conversation({
            type,
            team_name: 'Trailhead',
            unread_count: 3,
            last_message: message('u2', 'Standup moved to 3pm'),
          }),
        ]}
      />,
    );
    const [nameRow, secondRow] = rowsOf('Trailhead');
    expect(within(nameRow).queryByText(label)).toBeNull();
    expect(within(secondRow).getByText(label)).toBeInTheDocument();
    expect(within(secondRow).getByLabelText('3 unread')).toHaveTextContent('3');
    expect(screen.queryByText(/Standup moved/)).toBeNull();
  });

  it('a direct message row keeps its preview, as plain text', () => {
    render(
      <ConversationList
        loading={false}
        conversations={[
          conversation({
            other_user: { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' },
            last_message: message('me', '**On it** — `fix.py`'),
          }),
        ]}
      />,
    );
    const [, secondRow] = rowsOf('Sam Lee');
    expect(secondRow).toHaveTextContent('You: On it — fix.py');
    expect(secondRow.querySelector('strong, code')).toBeNull();
  });

  it('the team chat keeps its label beside the name and its preview', () => {
    render(
      <ConversationList
        loading={false}
        conversations={[
          conversation({
            type: 'team_members',
            team_name: 'Trailhead',
            last_message: message('u2', 'pushed the fix'),
          }),
        ]}
      />,
    );
    const [nameRow, secondRow] = rowsOf('Trailhead');
    expect(within(nameRow).getByText('Team')).toBeInTheDocument();
    expect(secondRow).toHaveTextContent('pushed the fix');
  });
});

describe('ConversationList avatars', () => {
  it('draws each row’s avatar hidden beside the printed name: the peer’s photo, the channel’s initials', () => {
    const { container } = render(
      <ConversationList
        loading={false}
        conversations={[
          conversation({ id: 'c1', other_user: { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee', image_url: 'https://img.example/sam.png' } }),
          conversation({ id: 'c2', type: 'team_members', team_name: 'Trailhead' }),
        ]}
      />,
    );
    expect(screen.queryByRole('img')).toBeNull();
    const [photo, initials] = Array.from(container.querySelectorAll('.gt-avatar'));
    expect(photo.tagName).toBe('IMG');
    expect(photo).toHaveAttribute('src', 'https://img.example/sam.png');
    expect(photo).toHaveAttribute('alt', '');
    expect(photo).toHaveAttribute('aria-hidden', 'true');
    expect(photo).toHaveClass('gt-avatar--lg');
    expect(initials).toHaveTextContent('TR');
    expect(initials).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws "?" for a DM with no peer, not the initials of its Unknown title', () => {
    const { container } = render(<ConversationList loading={false} conversations={[conversation({ other_user: null })]} />);
    expect(screen.getByText('Unknown')).toHaveClass('messages-list__name');
    expect(container.querySelector('.gt-avatar')).toHaveTextContent(/^\?$/);
  });

  it('sizes the avatars and their loading circles by avatarSize', () => {
    const { container, rerender } = render(<ConversationList loading conversations={[]} avatarSize="md" />);
    const circles = container.querySelectorAll<HTMLElement>('.gt-skeleton');
    expect(circles[0].style.width).toBe('36px');
    expect(circles[0].style.height).toBe('36px');
    rerender(<ConversationList loading={false} conversations={[conversation({ other_user: { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' } })]} avatarSize="md" />);
    expect(container.querySelector('.gt-avatar')).toHaveClass('gt-avatar--md');
  });
});

describe('ConversationList when the inbox fails to load', () => {
  it('says so with a retry, not that there are no conversations', async () => {
    inbox.error = 'Request failed with status 503';
    render(<ConversationList loading={false} conversations={[]} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent("Couldn't load your conversations");
    // Inset by the list's own class: the kit's error variant has no side padding.
    expect(status).toHaveClass('gt-empty--error', 'messages-list__error');
    expect(screen.queryByText(/No conversations yet/)).toBeNull();
    await userEvent.click(within(status).getByRole('button', { name: 'Try again' }));
    expect(inbox.refetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the rows it has when a later refetch fails', () => {
    inbox.error = 'Request failed with status 503';
    render(<ConversationList loading={false} conversations={[conversation({ other_user: { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' } })]} />);
    expect(screen.getByText('Sam Lee')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('ConversationList times', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('moves a row’s time on as the clock ticks, without new data', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-10-11T10:00:20Z'));
    render(<ConversationList loading={false} conversations={[conversation({ team_name: null, other_user: { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' } })]} />);
    expect(screen.getByText('Just now')).toHaveClass('messages-list__time');
    act(() => {
      vi.advanceTimersByTime(5 * 60 * 1000);
    });
    expect(screen.getByText('5 Min')).toHaveClass('messages-list__time');
  });
});

describe('ConversationList search and rows', () => {
  const onSelect = vi.fn();
  const conversations = [
    conversation({ id: 'c1', other_user: { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' }, last_message: message('u2', 'about Trailhead') }),
    conversation({ id: 'c2', type: 'team_members', team_name: 'Trailhead' }),
  ];
  beforeEach(() => {
    onSelect.mockReset();
    render(<ConversationList loading={false} conversations={conversations} onSelect={onSelect} />);
  });

  it('filters by title, whatever the case, and Escape brings every row back', async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Search conversations' }));
    const search = screen.getByPlaceholderText('Search conversations...');
    await userEvent.type(search, 'TRAIL');
    expect(screen.getByText('Trailhead')).toBeInTheDocument();
    expect(screen.queryByText('Sam Lee')).toBeNull();
    await userEvent.type(search, 'er');
    expect(screen.getByText('No results for "TRAILer"')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByText('Sam Lee')).toBeInTheDocument();
    expect(screen.getByText('Trailhead')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Search conversations' }));
    expect(screen.getByPlaceholderText('Search conversations...')).toHaveValue('');
  });

  it('brings every row back when the search is closed with its button', async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Search conversations' }));
    await userEvent.type(screen.getByPlaceholderText('Search conversations...'), 'trail');
    expect(screen.queryByText('Sam Lee')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Close search' }));
    expect(screen.queryByPlaceholderText('Search conversations...')).toBeNull();
    expect(screen.getByText('Sam Lee')).toBeInTheDocument();
    expect(screen.getByText('Trailhead')).toBeInTheDocument();
  });

  it.each(['{Enter}', ' '])('opens the focused row on the key "%s"', async (key) => {
    screen.getByRole('button', { name: /^Trailhead/ }).focus();
    await userEvent.keyboard(key);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('c2');
  });
});
