import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { insertMessage, resetRealtime, setStatus } from './fakeRealtime';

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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

describe('earlier messages', () => {
  it('asks once for a page that fails, says so, and asks again when told to', async () => {
    // The top is in view the whole time, as in a short thread.
    vi.stubGlobal('IntersectionObserver', class {
      private timer: ReturnType<typeof setTimeout> | undefined;
      private readonly report: (entries: { isIntersecting: boolean }[]) => void;
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        this.report = report;
      }
      observe() {
        this.timer = setTimeout(() => this.report([{ isIntersecting: true }]), 1);
      }
      disconnect() {
        clearTimeout(this.timer);
      }
    });
    pages.c1 = { messages: [message('s1', 'u2', 'Hello from Sam')], next_cursor: '2026-10-11T12:00:00+00:00|s1' };
    let olderPage: () => Promise<Page> = () => new Promise((_resolve, reject) => {
      setTimeout(() => reject(new Error('Request failed with status 503')), 5);
    });
    const older = () => mocks.getMessages.mock.calls.filter(([, opts]) => opts);
    mocks.getMessages.mockImplementation((id: string, opts?: { before: string }) =>
      opts ? olderPage() : Promise.resolve(pages[id]));
    render(<ConversationThread conversation={sam} />);
    expect(await screen.findByText("Couldn't load earlier messages.")).toBeInTheDocument();

    const settled = Date.now() + 200;
    await waitFor(() => expect(Date.now()).toBeGreaterThan(settled));
    expect(older()).toEqual([['c1', { before: '2026-10-11T12:00:00+00:00|s1' }]]);

    olderPage = () => Promise.resolve({
      messages: [message('s0', 'me', 'Hello before that', '2026-10-11T11:59:00Z')], next_cursor: null,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Hello before that');
    expect(older()).toEqual(Array(2).fill(['c1', { before: '2026-10-11T12:00:00+00:00|s1' }]));
    expect(screen.getAllByText(/^Hello/).map((el) => el.textContent)).toEqual(['Hello before that', 'Hello from Sam']);
    expect(screen.queryByText("Couldn't load earlier messages.")).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

describe('scrolling', () => {
  const VIEW = 300;
  /** A message takes 100px, or the height its text gives ("tall 250"). */
  const heightOf = (body: string) => Number(/^tall (\d+)/.exec(body)?.[1] ?? 100);
  let bodies: string[];
  let reachTop: (() => void) | undefined;

  // The layout jsdom lacks: as tall as the messages drawn, and scrolled only as far as they go.
  beforeEach(() => {
    bodies = [];
    reachTop = undefined;
    const tops = new WeakMap<Element, number>();
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(VIEW);
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      const drawn = bodies.filter((body) => this.textContent?.includes(`${body}.`));
      return Math.max(VIEW, drawn.reduce((sum, body) => sum + heightOf(body), 0));
    });
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) {
      return tops.get(this) ?? 0;
    });
    vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (this: Element, top: number) {
      tops.set(this, Math.min(Math.max(0, top), this.scrollHeight - VIEW));
    });
    vi.stubGlobal('IntersectionObserver', class {
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        reachTop = () => report([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    });
  });

  /** A page of messages from Sam, given oldest first. */
  const pageOf = (texts: string[], next_cursor: string | null): Page => {
    bodies.push(...texts);
    return { messages: texts.map((text) => message(text, 'u2', `${text}.`)).reverse(), next_cursor };
  };
  const numbered = (from: number, count: number) => Array.from({ length: count }, (_, i) => `note ${from + i}`);
  /** Opens a conversation of `count` messages, with older ones on the server. */
  async function openPage(count: number): Promise<Element> {
    pages.c1 = pageOf(numbered(100, count), 'older');
    render(<ConversationThread conversation={sam} />);
    return (await screen.findByText('note 100.')).closest('.messages-thread__scroll')!;
  }
  const arrive = (body: string) => {
    bodies.push(body);
    act(() => insertMessage({ id: body, conversation_id: 'c1', sender_id: 'u2', body: `${body}.`, created_at: '2026-10-11 12:05:00+00' }));
    expect(screen.getByText(`${body}.`)).toBeInTheDocument();
  };

  it('opens at the newest message', async () => {
    const scroller = await openPage(10);
    expect(scroller.scrollTop).toBe(700);
  });

  it.each([
    ['a long thread', 10, 50],
    ['a thread not much taller than the window', 4, 0],
  ])('keeps the message being read in place when older ones load in %s', async (_thread, count, readingAt) => {
    const scroller = await openPage(count);
    scroller.scrollTop = readingAt;
    mocks.getMessages.mockResolvedValueOnce(pageOf(numbered(10, 4), null));
    // The thread starts to watch its top just after the messages are drawn.
    await waitFor(() => expect(reachTop).toBeDefined());
    await act(async () => reachTop?.());
    expect(screen.getByText('note 10.')).toBeInTheDocument();
    expect(scroller.scrollTop).toBe(readingAt + 400);
  });

  it.each([
    ['at the bottom', 700, 'note 200'],
    ['near the bottom', 550, 'note 200'],
    ['at the bottom, for a tall message', 700, 'tall 250'],
  ])('follows a new message when the reader is %s', async (_where, readingAt, body) => {
    const scroller = await openPage(10);
    scroller.scrollTop = readingAt;
    arrive(body);
    expect(scroller.scrollTop).toBe(700 + heightOf(body));
  });

  it('leaves the reader further up where they are when a message arrives', async () => {
    const scroller = await openPage(10);
    scroller.scrollTop = 300;
    arrive('note 200');
    expect(scroller.scrollTop).toBe(300);
  });

  it('goes down to a message sent from further up, and stays put when it then fails', async () => {
    const answer = deferred<never>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    const scroller = await openPage(10);
    scroller.scrollTop = 300;
    bodies.push('tall 250');
    await userEvent.type(box(), 'tall 250.{Enter}');
    expect(scroller.scrollTop).toBe(950);

    scroller.scrollTop = 300;
    await act(async () => answer.reject(new Error('Cannot message this user')));
    expect(scroller.scrollTop).toBe(300);
  });

  it('stays where the reader went after sending, when the answer comes and when a reply does', async () => {
    const answer = deferred<{ conversation_id: string; message: ApiMessage }>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    const scroller = await openPage(10);
    bodies.push('mine 1');
    await userEvent.type(box(), 'mine 1.{Enter}');
    scroller.scrollTop = 200;
    await act(async () => answer.resolve({ conversation_id: 'c1', message: message('s2', 'me', 'mine 1.') }));
    expect(scroller.scrollTop).toBe(200);
    arrive('note 200');
    expect(scroller.scrollTop).toBe(200);
  });

  it('leaves the reader further up when a reconnect brings a message from before the one they sent', async () => {
    const scroller = await openPage(10);
    const mine = { ...message('s2', 'me', 'mine 1.', '2026-10-11T12:05:00Z') };
    mocks.sendMessage.mockResolvedValueOnce({ conversation_id: 'c1', message: mine });
    bodies.push('mine 1');
    await userEvent.type(box(), 'mine 1.{Enter}');
    scroller.scrollTop = 200;
    bodies.push('missed 1');
    const missed = message('s3', 'u2', 'missed 1.', '2026-10-11T12:04:00Z');
    pages.c1 = { ...pages.c1, messages: [mine, missed, ...pages.c1.messages] };
    await act(async () => setStatus('messages:c1', 'SUBSCRIBED'));
    expect(screen.getByText('missed 1.')).toBeInTheDocument();
    expect(scroller.scrollTop).toBe(200);
  });

  it('leaves the reader where they are when a reconnect brings nothing new', async () => {
    const scroller = await openPage(10);
    scroller.scrollTop = 550;
    await act(async () => setStatus('messages:c1', 'SUBSCRIBED'));
    expect(mocks.getMessages).toHaveBeenCalledTimes(2);
    expect(scroller.scrollTop).toBe(550);
  });
});

describe('sending', () => {
  const live = (body: string) =>
    ({ id: 's2', conversation_id: 'c1', sender_id: 'me', body, created_at: '2026-10-11 12:05:00+00' });

  it.each([
    ['the answer', false],
    ['the live copy', true],
  ])('shows a message at once, and once only, when %s comes first', async (_first, liveFirst) => {
    const answer = deferred<{ conversation_id: string; message: ApiMessage }>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    await open(sam);
    await userEvent.type(box(), 'On my way{Enter}');
    expect(screen.getAllByText('On my way')).toHaveLength(1);
    expect(box()).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();

    const settle = async () =>
      answer.resolve({ conversation_id: 'c1', message: message('s2', 'me', 'On my way', '2026-10-11T12:05:00Z') });
    if (liveFirst) act(() => insertMessage(live('On my way')));
    else await act(settle);
    expect(screen.getAllByText('On my way')).toHaveLength(1);
    if (liveFirst) await act(settle);
    else act(() => insertMessage(live('On my way')));
    expect(screen.getAllByText('On my way')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
    expect(inbox.refetch).toHaveBeenCalledTimes(1);
  });

  it('takes a failed message out of the thread and puts it back in the box, with the reason', async () => {
    const answer = deferred<never>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    await open(sam);
    await userEvent.type(box(), 'On my way{Enter}');
    expect(screen.getByText('On my way')).not.toBe(box());
    await act(async () => answer.reject(new Error('Cannot message this user')));
    expect(screen.getByText('On my way')).toBe(box());
    expect(box()).toHaveValue('On my way');
    expect(screen.getByText('Cannot message this user')).toBeInTheDocument();
    expect(inbox.refetch).not.toHaveBeenCalled();
  });
});

describe('reading', () => {
  it('marks an unread conversation read on opening it, and again when a message arrives', async () => {
    await open(conversation({ unread_count: 4 }));
    expect(new Set(mocks.markConversationRead.mock.calls.flat())).toEqual(new Set(['c1']));
    expect(inbox.optimisticMarkRead).toHaveBeenCalledWith('c1');
    mocks.markConversationRead.mockClear();
    act(() => insertMessage({ id: 's2', conversation_id: 'c1', sender_id: 'u2', body: 'Still there?', created_at: '2026-10-11 12:05:00+00' }));
    expect(mocks.markConversationRead).toHaveBeenCalledExactlyOnceWith('c1');
  });

  it('dates each day once', async () => {
    pages.c1.messages = [
      message('s3', 'u2', 'Hello from Sam', '2026-10-13T12:05:00Z'),
      message('s2', 'me', 'Tuesday', '2026-10-13T12:00:00Z'),
      message('s1', 'u2', 'Sunday', '2026-10-11T12:00:00Z'),
    ];
    await open(sam);
    const dates = ['2026-10-11T12:00:00Z', '2026-10-13T12:00:00Z'].map((at) =>
      new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }));
    const order = screen.getAllByText((text) => dates.includes(text) || ['Sunday', 'Tuesday', 'Hello from Sam'].includes(text));
    expect(order.map((el) => el.textContent)).toEqual([dates[0], 'Sunday', dates[1], 'Tuesday', 'Hello from Sam']);
  });

  // My latest message is from 12:00; Sam wrote after it, at 12:10.
  it.each([
    ['before my latest message', 'dm', '2026-10-11T11:59:00Z', false],
    ['at my latest message', 'dm', '2026-10-11T12:00:00Z', true],
    ['after it', 'dm', '2026-10-11T12:04:00Z', true],
    ['never', 'dm', null, false],
    ['after it, in a team channel', 'team_members', '2026-10-11T12:04:00Z', false],
  ] as const)('read %s: Seen shows only for a direct message read since', async (_when, type, readAt, seen) => {
    pages.c1.messages = [
      message('s3', 'u2', 'Hello from Sam', '2026-10-11T12:10:00Z'),
      message('s2', 'me', 'My latest', '2026-10-11T12:00:00Z'),
      message('s1', 'me', 'My first', '2026-10-11T11:00:00Z'),
    ];
    await open(conversation({ type, other_user_last_read_at: readAt }));
    const label = screen.queryByText(/^Seen/);
    if (seen) {
      const at = new Date(readAt!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      expect(label?.textContent).toBe(`Seen ${at}`);
    } else {
      expect(label).toBeNull();
    }
  });

  it('names each message’s author in a team channel, and not in a direct message', async () => {
    const participants = [
      { id: 'u2', email: 'sam@ucsc.edu', first_name: 'Sam', last_name: 'Lee' },
      { id: 'u3', email: 'bo@ucsc.edu', first_name: null, last_name: null },
      { id: 'me', email: 'ana@ucsc.edu', first_name: 'Ana', last_name: 'Ruiz' },
    ] as ApiConversationSummary['participants'];
    pages.c1.messages = [
      message('s3', 'me', 'From me'),
      message('s2', 'u3', 'From Bo'),
      message('s1', 'u2', 'Hello from Sam'),
    ];
    const team = conversation({ type: 'team_members', team_name: 'Trailhead', participants });
    const { rerender } = render(<ConversationThread conversation={team} />);
    const before = (body: string) => screen.getByText(body).closest('div')?.previousElementSibling?.textContent;
    await screen.findByText('Hello from Sam');
    expect(before('Hello from Sam')).toBe('Sam Lee');
    expect(before('From Bo')).toBe('bo@ucsc.edu');
    expect(screen.queryByText('Ana Ruiz')).toBeNull();

    rerender(<ConversationThread conversation={{ ...team, type: 'dm' }} />);
    expect(screen.getAllByText('Sam Lee')).toEqual([screen.getByRole('heading', { name: 'Sam Lee' })]);
    expect(screen.queryByText('bo@ucsc.edu')).toBeNull();
  });

  it.each([
    ['dm', "You and Sam Lee don't currently share a class. Conversation is read-only."],
    ['team_ta', "You're no longer in this team channel."],
  ] as const)('says why a %s cannot be written in', async (type, reason) => {
    await open(conversation({ type, can_send: false }));
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });
});
