import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiConversationSummary, ApiMessage } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const mocks = vi.hoisted(() => ({ getMessages: vi.fn(), sendMessage: vi.fn(), markConversationRead: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: mocks }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/supabaseClient', async () => ({ supabase: (await import('./fakeRealtime')).supabase }));
const inbox = vi.hoisted(() => ({
  refetch: () => Promise.resolve(), optimisticMarkRead: () => {}, draftOf: () => '', keepDraft: () => {},
}));
vi.mock('../hooks/useConversations', () => ({ useConversations: () => inbox }));

import { ConversationThread } from '../components/ConversationThread';
import { insertMessage, resetRealtime, setStatus } from './fakeRealtime';

type Answer = { conversation_id: string; message: ApiMessage };

// A conversation's messages arrive only the first time it is opened, so each test has one of its own.
let count = 0;
let id: string;
let motion: ReturnType<typeof stubMotion>;

const conversation = (overrides: Partial<ApiConversationSummary> = {}): ApiConversationSummary => ({
  id, type: 'dm', project_id: null, team_name: null, participants: [],
  other_user: { id: 'u2', email: 'sam@ucsc.edu', name: 'Sam Lee' }, last_message: null, unread_count: 0,
  other_user_last_read_at: null, can_send: true, last_message_at: null, ...overrides,
});
const message = (messageId: string, sender_id: string, body: string, created_at = '2026-10-11T12:00:00Z'): ApiMessage =>
  ({ id: messageId, sender_id, body, created_at });
const live = (messageId: string, sender_id: string, body: string) =>
  ({ id: messageId, conversation_id: id, sender_id, body, created_at: '2026-10-11 12:05:00+00' });
const page = (...messages: ApiMessage[]) => ({ messages: [...messages].reverse(), next_cursor: null });

const bubble = (body: string) => screen.getAllByText(body).map((el) => el.closest('.messages-bubble')).find(Boolean) as HTMLElement;
const bubbles = () => Array.from(document.querySelectorAll('.messages-bubble__body'), (el) => el.textContent);
const box = () => screen.getByPlaceholderText('Send a message...');
/** What has moved so far, by the bubble's words, and from how far under its place. */
const moves = () => motion.played.map(({ el, frames }) => [el.querySelector('.messages-bubble__body')?.textContent, frames[0].translate]);

async function open(overrides: Partial<ApiConversationSummary> = {}) {
  const view = render(<ConversationThread conversation={conversation(overrides)} />);
  await screen.findByText('Hello');
  return view;
}

beforeEach(() => {
  resetRealtime();
  count += 1;
  id = `motion-${count}`;
  motion = stubMotion();
  mocks.getMessages.mockReset().mockResolvedValue(page(message('a', 'u2', 'Hello'), message('b', 'me', 'Hi Sam')));
  mocks.sendMessage.mockReset();
  mocks.markConversationRead.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  motion.restore();
});

describe('a conversation opens', () => {
  it('plays its messages in turn the first time, and not when it is opened again', async () => {
    const { unmount } = await open();
    expect(moves()).toEqual([[undefined, '0px 6px'], ['Hello', '0px 6px'], ['Hi Sam', '0px 6px']]);
    expect(motion.played.map(({ timing }) => timing.delay)).toEqual([0, 60, 90]);
    unmount();
    await open();
    expect(motion.played).toHaveLength(3);
  });

  it('counts from the first message on screen', async () => {
    const place = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      // The day and the first message are above the top edge of the scroller, at 200.
      const above = this.matches('.messages-thread__day') || (this.matches('.messages-bubble') && this.textContent?.startsWith('Hello'));
      return new DOMRect(0, above ? 120 : 200, 100, 40);
    });
    await open();
    expect(moves()).toEqual([['Hi Sam', '0px 6px']]);
    place.mockRestore();
  });

  it('plays nothing for older messages, or for a page asked for again', async () => {
    let reachTop = () => {};
    vi.stubGlobal('IntersectionObserver', class {
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) { reachTop = () => report([{ isIntersecting: true }]); }
      observe() {}
      disconnect() {}
    });
    // On screen, for the stagger to start.
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
    mocks.getMessages.mockResolvedValueOnce({ ...page(message('a', 'u2', 'Hello')), next_cursor: 'older' });
    await open();
    expect(motion.played.length).toBeGreaterThan(0);
    motion.played.length = 0;
    mocks.getMessages.mockResolvedValueOnce(page(message('z', 'u2', 'Long before', '2026-10-10T12:00:00Z')));
    await act(async () => reachTop());
    expect(screen.getByText('Long before')).toBeInTheDocument();
    expect(motion.played).toEqual([]);
    motion.played.length = 0;
    mocks.getMessages.mockResolvedValue(page(message('a', 'u2', 'Hello'), message('b', 'me', 'Hi Sam'), message('c', 'u2', 'Missed')));
    await act(async () => setStatus(`messages:${id}`, 'SUBSCRIBED'));
    expect(screen.getByText('Missed')).toBeInTheDocument();
    expect(motion.played).toEqual([]);
  });
});

describe('a message arrives', () => {
  it('fades and rises once when it comes by itself, and the ones there stay still', async () => {
    await open();
    motion.played.length = 0;
    act(() => insertMessage(live('c', 'u2', 'Lunch?')));
    expect(moves()).toEqual([['Lunch?', '0px 6px']]);
    expect(motion.played[0].timing).toMatchObject({ duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });

  it('keeps only the fade under reduced motion', async () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    await open();
    motion.played.length = 0;
    act(() => insertMessage(live('c', 'u2', 'Lunch?')));
    expect(motion.played[0].frames[0]).toEqual({ offset: 0, opacity: 0, translate: '0px 0px' });
    expect(motion.played[0].timing.duration).toBe(240);
  });
});

describe('a sent message', () => {
  it.each([
    ['the answer', ['answer', 'live']],
    ['the live copy', ['live', 'answer']],
    ['a page asked for again', ['page', 'answer']],
  ])('moves once and is one and the same bubble when %s comes first', async (_first, order) => {
    const answer = deferred<Answer>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    await open();
    motion.played.length = 0;
    await userEvent.type(box(), 'On my way{Enter}');
    const own = bubble('On my way');
    expect(own).toHaveClass('messages-bubble--pending');
    const real = message('c', 'me', 'On my way', new Date().toISOString());
    const come = {
      answer: async () => answer.resolve({ conversation_id: id, message: real }),
      live: async () => insertMessage(live('c', 'me', 'On my way')),
      page: async () => {
        mocks.getMessages.mockResolvedValueOnce(page(message('b', 'me', 'Hi Sam'), real));
        setStatus(`messages:${id}`, 'SUBSCRIBED');
      },
    };
    for (const what of order) {
      await act(come[what as keyof typeof come]);
      expect(bubble('On my way')).toBe(own);
      expect(own).not.toHaveClass('messages-bubble--pending');
    }
    expect(moves()).toEqual([['On my way', '0px 8px']]);
  });

  it('stays while it is being sent when the page is asked for again without it', async () => {
    mocks.sendMessage.mockReturnValueOnce(deferred<Answer>().promise);
    await open();
    await userEvent.type(box(), 'On my way{Enter}');
    const own = bubble('On my way');
    await act(async () => setStatus(`messages:${id}`, 'SUBSCRIBED'));
    expect(bubble('On my way')).toBe(own);
    expect(bubbles()).toEqual(['Hello', 'Hi Sam', 'On my way']);
  });

  it('folds away when it fails, with its words back in the box at once and the reason fading in', async () => {
    const answer = deferred<Answer>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    await open();
    await userEvent.type(box(), 'On my way{Enter}');
    await act(async () => answer.reject(new Error('Cannot message this user')));
    expect(box()).toHaveValue('On my way');
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot message this user');
    expect(screen.getByRole('alert')).toHaveClass('messages-fade--in');
    expect(bubble('On my way').closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(bubbles()).toEqual(['Hello', 'Hi Sam']);

    // The next try takes the reason away, still readable as it goes.
    mocks.sendMessage.mockReturnValueOnce(deferred<Answer>().promise);
    await userEvent.type(box(), '{Enter}');
    const reason = screen.getByText('Cannot message this user');
    expect(reason).toHaveAttribute('inert');
    await motion.finish();
    expect(reason).not.toBeInTheDocument();
  });
});

describe('Seen', () => {
  it('is there with the conversation, fades out under the next message sent, and fades in when that is read', async () => {
    const readAt = '2026-10-11T12:04:00Z';
    const { rerender } = await open({ other_user_last_read_at: readAt });
    const line = screen.getByText(/^Seen/);
    expect(line).not.toHaveClass('messages-fade--in');
    const answer = deferred<Answer>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    await userEvent.type(box(), 'On my way{Enter}');
    expect(line).toHaveClass('messages-fade--out');
    expect(line).toHaveTextContent(/^Seen \d/);
    // It stands where it stood: the new message takes its place.
    expect(line.compareDocumentPosition(bubble('On my way'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await motion.finish();
    expect(line).not.toBeInTheDocument();

    await act(async () => answer.resolve({ conversation_id: id, message: message('c', 'me', 'On my way', '2026-10-11T12:05:00Z') }));
    rerender(<ConversationThread conversation={conversation({ other_user_last_read_at: '2026-10-11T12:06:00Z' })} />);
    const next = screen.getByText(/^Seen/);
    expect(next).toHaveClass('messages-fade--in');
    expect(bubble('On my way').compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
