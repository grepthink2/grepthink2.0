import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiConversationSummary, ApiMessage } from '@/lib/api';
import { deferred } from '@/test/deferred';

const mocks = vi.hoisted(() => ({
  getMessages: vi.fn(),
  sendMessage: vi.fn(),
  markConversationRead: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api: mocks }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/supabaseClient', async () => ({ supabase: (await import('./fakeRealtime')).supabase }));
const inbox = vi.hoisted(() => {
  const drafts = new Map<string, string>();
  return {
    drafts,
    refetch: vi.fn(() => Promise.resolve()),
    optimisticMarkRead: vi.fn(),
    draftOf: (id: string) => drafts.get(id) ?? '',
    keepDraft: (id: string, text: string) => { drafts.set(id, text); },
  };
});
vi.mock('../hooks/useConversations', () => ({ useConversations: () => inbox }));

import { ConversationThread } from '../components/ConversationThread';
import { resetRealtime } from './fakeRealtime';

type Page = { messages: ApiMessage[]; next_cursor: string | null };

const conversation = (overrides: Partial<ApiConversationSummary>): ApiConversationSummary => ({
  id: 'c1', type: 'dm', project_id: null, team_name: null, participants: [],
  other_user: { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' }, last_message: null, unread_count: 0,
  other_user_last_read_at: null, can_send: true, last_message_at: null, ...overrides,
});
const sam = conversation({});
const bo = conversation({ id: 'c2', other_user: { id: 'u3', email: 'bo@ucsc.edu', name: 'Bo Park' } });

const message = (id: string, sender_id: string, body: string, created_at = '2026-10-11T12:00:00Z'): ApiMessage =>
  ({ id, sender_id, body, created_at });

/** Each conversation's newest page, newest message first, as the API answers. */
let pages: Record<string, Page>;

beforeEach(() => {
  resetRealtime();
  inbox.drafts.clear();
  pages = {
    c1: { messages: [message('s1', 'u2', 'Hello from Sam')], next_cursor: null },
    c2: { messages: [message('b1', 'u3', 'Hello from Bo')], next_cursor: null },
  };
  mocks.getMessages.mockReset().mockImplementation((id: string) => Promise.resolve(pages[id]));
  mocks.sendMessage.mockReset();
  mocks.markConversationRead.mockReset().mockResolvedValue(undefined);
});

const box = () => screen.getByPlaceholderText('Send a message...');

/** Opens `first`; the answer switches the same thread to another conversation. */
async function open(first: ApiConversationSummary) {
  const { rerender } = render(<ConversationThread conversation={first} />);
  await screen.findByText(`Hello from ${first.other_user?.name?.split(' ')[0]}`);
  return async (next: ApiConversationSummary) => {
    rerender(<ConversationThread conversation={next} />);
    await screen.findByText(`Hello from ${next.other_user?.name?.split(' ')[0]}`);
  };
}

describe('switching conversations', () => {
  it.each([
    ['is answered', true],
    ['fails', false],
  ])('keeps a message out of the conversation opened before it %s', async (_when, succeeds) => {
    const answer = deferred<{ conversation_id: string; message: ApiMessage }>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    const switchTo = await open(sam);
    await userEvent.type(box(), 'Only for Sam{Enter}');
    expect(screen.getByText('Only for Sam')).toBeInTheDocument();

    await switchTo(bo);
    expect(screen.queryByText('Only for Sam')).toBeNull();
    expect(box()).toHaveValue('');
    expect(box()).toBeEnabled();
    await act(async () => {
      if (succeeds) answer.resolve({ conversation_id: 'c1', message: message('s2', 'me', 'Only for Sam') });
      else answer.reject(new Error('Cannot message this user'));
    });
    expect(screen.queryByText('Only for Sam')).toBeNull();
    expect(screen.queryByText('Cannot message this user')).toBeNull();
    expect(box()).toHaveValue('');
    expect(mocks.sendMessage).toHaveBeenCalledExactlyOnceWith({ conversationId: 'c1', body: 'Only for Sam' });

    // A failed message is back where it was written, a sent one is not offered again.
    await switchTo(sam);
    expect(box()).toHaveValue(succeeds ? '' : 'Only for Sam');
  });

  it('keeps what is typed for each person in their own box', async () => {
    const switchTo = await open(sam);
    await userEvent.type(box(), 'for Sam');
    await switchTo(bo);
    expect(box()).toHaveValue('');
    await userEvent.type(box(), 'for Bo');
    await switchTo(sam);
    expect(box()).toHaveValue('for Sam');
    await switchTo(bo);
    expect(box()).toHaveValue('for Bo');
  });

  it('keeps the text typed after coming back when the earlier message fails', async () => {
    const answer = deferred<never>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    const switchTo = await open(sam);
    await userEvent.type(box(), 'first{Enter}');
    await switchTo(bo);
    await switchTo(sam);
    await userEvent.type(box(), 'second');
    await act(async () => answer.reject(new Error('Request failed with status 503')));
    await switchTo(bo);
    expect(box()).toHaveValue('');
    await switchTo(sam);
    expect(box()).toHaveValue('first\nsecond');
  });
});
