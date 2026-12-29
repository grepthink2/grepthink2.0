import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ApiConversationSummary } from '@/lib/api';
import { ConversationThread } from '../components/ConversationThread';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/api', () => ({ api: { markConversationRead: vi.fn(() => Promise.resolve()), sendMessage: vi.fn() } }));
// An empty thread that has loaded (or failed to: `error`), and an inbox with nothing to refetch;
// stable across renders.
const thread = vi.hoisted(() => ({
  messages: [], loading: false, loadingOlder: false, hasMore: false, olderFailed: false, error: null as string | null,
  loadOlder: vi.fn(), reload: vi.fn(),
  addOptimisticMessage: vi.fn(), confirmOptimistic: vi.fn(), dropOptimistic: vi.fn(),
}));
vi.mock('../hooks/useConversationMessages', () => ({ useConversationMessages: () => thread }));
vi.mock('../hooks/useConversations', () => {
  const inbox = { refetch: vi.fn(), optimisticMarkRead: vi.fn(), draftOf: () => '', keepDraft: vi.fn() };
  return { useConversations: () => inbox };
});
vi.mock('../components/ConversationMenu', () => ({ ConversationMenu: () => null }));

const dm = (otherUser: ApiConversationSummary['other_user']): ApiConversationSummary => ({
  id: 'c1', type: 'dm', project_id: null, team_name: null, participants: [], other_user: otherUser,
  last_message: null, unread_count: 0, other_user_last_read_at: null, can_send: true, last_message_at: null,
});

beforeEach(() => {
  thread.error = null;
  thread.reload.mockClear();
});

describe('ConversationThread header', () => {
  it('draws the avatar hidden beside the title, and "?" for a DM with no peer', () => {
    const { container, rerender } = render(
      <ConversationThread conversation={dm({ id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee', image_url: 'https://img.example/sam.png' })} />,
    );
    expect(screen.getByRole('heading', { name: 'Sam Lee' })).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    const photo = container.querySelector('.messages-thread__header .gt-avatar');
    expect(photo?.tagName).toBe('IMG');
    expect(photo).toHaveAttribute('aria-hidden', 'true');
    expect(photo).toHaveClass('gt-avatar--lg');

    rerender(<ConversationThread conversation={dm(null)} />);
    expect(screen.getByRole('heading', { name: 'Unknown' })).toBeInTheDocument();
    expect(container.querySelector('.messages-thread__header .gt-avatar')).toHaveTextContent(/^\?$/);
  });

  it('lets its host draw the title, inside the heading', () => {
    const sam = { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee', image_url: null };
    render(
      <ConversationThread
        conversation={dm(sam)}
        renderTitle={(conversation, title) => <a href={`/people/${conversation.other_user?.id}`}>{title}</a>}
      />,
    );
    const heading = screen.getByRole('heading', { name: 'Sam Lee' });
    expect(heading).toHaveClass('messages-thread__title');
    expect(heading.querySelector('a')).toHaveAttribute('href', '/people/u2');
  });
});

describe('ConversationThread when the thread fails to load', () => {
  it('says so with a retry, not that the thread is empty', async () => {
    thread.error = 'Request failed with status 503';
    render(<ConversationThread conversation={dm({ id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' })} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent("Couldn't load these messages");
    expect(screen.queryByText(/No messages yet/)).toBeNull();
    await userEvent.click(within(status).getByRole('button', { name: 'Try again' }));
    expect(thread.reload).toHaveBeenCalledTimes(1);
  });

  it('shows the empty thread when it loaded with no messages', () => {
    render(<ConversationThread conversation={dm({ id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' })} />);
    expect(screen.getByText('No messages yet. Send the first one below.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
