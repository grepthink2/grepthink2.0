import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiConversationSummary } from '@/lib/api';
import { deferred } from '@/test/deferred';

const getConversations = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ api: { getConversations } }));
const auth = vi.hoisted(() => ({ session: null as { user: { id: string }; access_token: string } | null }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: auth.session }) }));
vi.mock('@/lib/supabaseClient', async () => ({ supabase: (await import('../../__tests__/fakeRealtime')).supabase }));

import { channels, insertMessage, resetRealtime, setStatus, supabase } from '../../__tests__/fakeRealtime';
import { ConversationsProvider, useConversations } from '../useConversations';

const conversation = (id: string, overrides: Partial<ApiConversationSummary> = {}): ApiConversationSummary => ({
  id, type: 'dm', project_id: null, team_name: null, participants: [],
  other_user: { id: `peer-${id}`, email: `${id}@ucsc.edu`, name: `Peer ${id}` }, last_message: null,
  unread_count: 0, other_user_last_read_at: null, can_send: true, last_message_at: null, ...overrides,
});
const first = conversation('c1', { unread_count: 2, last_message_at: '2026-10-11T12:00:00Z' });
const second = conversation('c2', { unread_count: 5, last_message_at: '2026-10-11T11:00:00Z' });
const answer = (...conversations: ApiConversationSummary[]) => ({ conversations });
const row = (conversation_id: string) =>
  ({ id: 'm9', conversation_id, sender_id: 'u2', body: 'New one', created_at: '2026-10-11 13:00:00+00' });

const signIn = (id: string, access_token: string) => { auth.session = { user: { id }, access_token }; };
const open = () => renderHook(() => useConversations(), { wrapper: ConversationsProvider });
/** The inbox with both conversations loaded. */
async function openLoaded() {
  getConversations.mockResolvedValueOnce(answer(first, second));
  const view = open();
  await waitFor(() => expect(view.result.current.conversations).toEqual([first, second]));
  return view;
}

beforeEach(() => {
  resetRealtime();
  // A load no test expects stays open, so it shows in the count of calls.
  getConversations.mockReset().mockReturnValue(new Promise(() => {}));
  signIn('me', 'token-1');
});

describe('the inbox', () => {
  it('loads once, and again when the live connection comes up', async () => {
    const { result } = await openLoaded();
    expect(result.current.loading).toBe(false);
    expect(supabase.realtime.setAuth).toHaveBeenCalledExactlyOnceWith('token-1');
    act(() => setStatus('inbox:me', 'CHANNEL_ERROR'));
    expect(getConversations).toHaveBeenCalledTimes(1);
    getConversations.mockResolvedValueOnce(answer(second));
    act(() => setStatus('inbox:me', 'SUBSCRIBED'));
    await waitFor(() => expect(result.current.conversations).toEqual([second]));
    expect(getConversations).toHaveBeenCalledTimes(2);
  });

  it('puts a live message on its conversation without asking the server', async () => {
    const { result } = await openLoaded();
    act(() => insertMessage(row('c2')));
    expect(result.current.conversations).toEqual([
      {
        ...second,
        last_message: { id: 'm9', sender_id: 'u2', body: 'New one', created_at: '2026-10-11T13:00:00+00:00' },
        last_message_at: '2026-10-11T13:00:00+00:00',
        unread_count: 6,
      },
      first,
    ]);
    expect(getConversations).toHaveBeenCalledTimes(1);
  });

  it('asks again when a message comes in a conversation it does not have', async () => {
    const { result } = await openLoaded();
    const added = conversation('c3', { unread_count: 1 });
    getConversations.mockResolvedValueOnce(answer(added, first, second));
    act(() => insertMessage(row('c3')));
    await waitFor(() => expect(result.current.conversations).toEqual([added, first, second]));
    expect(getConversations).toHaveBeenCalledTimes(2);
  });

  it('keeps the later of two loads, even when it answers first', async () => {
    const early = deferred<{ conversations: ApiConversationSummary[] }>();
    const late = deferred<{ conversations: ApiConversationSummary[] }>();
    getConversations.mockReturnValueOnce(early.promise).mockReturnValueOnce(late.promise);
    const { result } = open();
    act(() => { void result.current.refetch(); });
    await act(async () => late.resolve(answer(second)));
    expect(result.current.conversations).toEqual([second]);
    await act(async () => early.resolve(answer(first)));
    expect(result.current.conversations).toEqual([second]);
  });

  it('keeps its rows when a load fails, and clears the error on the next that works', async () => {
    const { result } = await openLoaded();
    getConversations.mockRejectedValueOnce(new Error('Request failed with status 503'));
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Request failed with status 503');
    expect(result.current.conversations).toEqual([first, second]);
    getConversations.mockResolvedValueOnce(answer(second));
    await act(() => result.current.refetch());
    expect(result.current.error).toBeNull();
  });

  it('empties on signing out, and closes its live connection', async () => {
    const { result, rerender } = await openLoaded();
    expect(channels.map((c) => c.name)).toEqual(['inbox:me']);
    auth.session = null;
    rerender();
    expect(result.current.conversations).toEqual([]);
    expect(result.current.loading).toBe(false);
    expect(channels).toEqual([]);
  });

  it('keeps its live connection when the same person’s token is renewed', async () => {
    const { rerender } = await openLoaded();
    signIn('me', 'token-2');
    rerender();
    expect(supabase.channel).toHaveBeenCalledTimes(1);
    expect(supabase.removeChannel).not.toHaveBeenCalled();
    expect(getConversations).toHaveBeenCalledTimes(1);
  });

  it('clears the unread count of the conversation read, and no other', async () => {
    const { result } = await openLoaded();
    act(() => result.current.optimisticMarkRead('c2'));
    expect(result.current.conversations).toEqual([first, { ...second, unread_count: 0 }]);
  });

  it('takes a deleted conversation out at once', async () => {
    const { result } = await openLoaded();
    act(() => result.current.dropConversation('c1'));
    expect(result.current.conversations).toEqual([second]);
  });

  it('tells a load of the whole inbox from a refetch for one conversation', async () => {
    const { result } = await openLoaded();
    const loaded = result.current.loadCount;
    getConversations.mockResolvedValue(answer(first, second));
    await act(() => result.current.refetch());
    await act(async () => insertMessage(row('c3')));
    expect(getConversations).toHaveBeenCalledTimes(3);
    expect(result.current.loadCount).toBe(loaded);
    await act(async () => setStatus('inbox:me', 'SUBSCRIBED'));
    expect(result.current.loadCount).toBe(loaded + 1);
  });

  it('counts a load of the whole inbox that a refetch overtakes', async () => {
    const { result } = await openLoaded();
    const loaded = result.current.loadCount;
    act(() => setStatus('inbox:me', 'SUBSCRIBED'));
    getConversations.mockResolvedValue(answer(first, second));
    await act(() => result.current.refetch());
    expect(result.current.loadCount).toBe(loaded + 1);
    await act(() => result.current.refetch());
    expect(result.current.loadCount).toBe(loaded + 1);
  });
});
