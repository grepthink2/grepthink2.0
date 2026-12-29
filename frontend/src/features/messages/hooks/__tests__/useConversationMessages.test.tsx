import { useLayoutEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ApiMessage } from '@/lib/api';

const getMessages = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ api: { getMessages } }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
// Reports SUBSCRIBED only when a test says so; until then only the hook's own loads ask for the page.
vi.mock('@/lib/supabaseClient', async () => ({ supabase: (await import('../../__tests__/fakeRealtime')).supabase }));

import { channels, insertMessage, resetRealtime, setStatus } from '../../__tests__/fakeRealtime';
import { useConversationMessages } from '../useConversationMessages';

const hello: ApiMessage = { id: 'm1', sender_id: 'u2', body: 'Hello', created_at: '2026-10-11T10:00:00Z' };

beforeEach(() => {
  resetRealtime();
  getMessages.mockReset();
});

describe('useConversationMessages', () => {
  it('keeps a failed first load as an error, and reload() asks for the page again', async () => {
    getMessages.mockRejectedValueOnce(new Error('Request failed with status 503'));
    const { result } = renderHook(() => useConversationMessages('c1'));
    await waitFor(() => expect(result.current.error).toBe('Request failed with status 503'));
    expect(result.current.loading).toBe(false);
    expect(result.current.messages).toEqual([]);

    getMessages.mockResolvedValueOnce({ messages: [hello], next_cursor: null });
    act(() => result.current.reload());
    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.messages).toEqual([hello]));
    expect(result.current.loading).toBe(false);
    expect(getMessages).toHaveBeenCalledTimes(2);
    expect(getMessages).toHaveBeenLastCalledWith('c1');
  });

  it('empties the thread before the next one is painted, and drops the old one\'s late answer', async () => {
    const seen: { id: string | null; bodies: string[]; loading: boolean }[] = [];
    getMessages.mockResolvedValueOnce({ messages: [hello], next_cursor: 'older' });
    const { result, rerender } = renderHook(({ id }: { id: string | null }) => {
      const thread = useConversationMessages(id);
      // A layout effect runs once per painted render, before the hook's own effects.
      useLayoutEffect(() => {
        seen.push({ id, bodies: thread.messages.map((m) => m.body), loading: thread.loading });
      });
      return thread;
    }, { initialProps: { id: 'c1' as string | null } });
    await waitFor(() => expect(result.current.messages).toEqual([hello]));

    let answerLate: (page: unknown) => void = () => {};
    getMessages.mockReturnValueOnce(new Promise((resolve) => { answerLate = resolve; }));
    act(() => { void result.current.loadOlder(); });
    const other: ApiMessage = { ...hello, id: 'm2', body: 'Another thread' };
    getMessages.mockResolvedValueOnce({ messages: [other], next_cursor: null });
    seen.length = 0;
    rerender({ id: 'c2' });
    expect(seen[0]).toEqual({ id: 'c2', bodies: [], loading: true });
    await act(async () => answerLate({ messages: [{ ...hello, id: 'm0' }], next_cursor: null }));
    await waitFor(() => expect(result.current.messages).toEqual([other]));

    rerender({ id: null });
    expect(result.current).toMatchObject({ messages: [], loading: false, hasMore: false, error: null });
  });

  it('changes only the conversation a message was sent from', async () => {
    const fromBo: ApiMessage = { ...hello, id: 'b1', sender_id: 'u3', body: 'Hello from Bo' };
    getMessages.mockImplementation((id: string) =>
      Promise.resolve({ messages: [id === 'c1' ? hello : fromBo], next_cursor: null }));
    const { result, rerender } = renderHook(({ id }) => useConversationMessages(id), { initialProps: { id: 'c1' } });
    await waitFor(() => expect(result.current.messages).toEqual([hello]));
    const sentFromC1 = result.current;
    const sending: ApiMessage = { ...hello, id: 'temp-1', sender_id: 'me', body: 'Only for c1' };
    const sent: ApiMessage = { ...sending, id: 'm2' };

    rerender({ id: 'c2' });
    await waitFor(() => expect(result.current.messages).toEqual([fromBo]));
    act(() => sentFromC1.addOptimisticMessage(sending));
    expect(result.current.messages).toEqual([fromBo]);
    act(() => sentFromC1.confirmOptimistic('temp-1', sent));
    expect(result.current.messages).toEqual([fromBo]);
    act(() => sentFromC1.failOptimistic('b1'));
    expect(result.current.messages).toEqual([fromBo]);

    // Back in its own conversation, the answer still lands.
    rerender({ id: 'c1' });
    await waitFor(() => expect(result.current.messages).toEqual([hello]));
    act(() => sentFromC1.confirmOptimistic('temp-1', sent));
    expect(result.current.messages).toEqual([hello, sent]);
  });

  it('asks for older pages with the cursor as received, until the last one', async () => {
    const cursor = '2026-10-11T10:00:00.120000+00:00|m1';
    const older: ApiMessage = { ...hello, id: 'm0', body: 'Earlier' };
    const beforeOlder: ApiMessage = { ...hello, id: 'm00', body: 'Before that' };
    const oldest: ApiMessage = { ...hello, id: 'm-1', body: 'Earliest' };
    getMessages
      .mockResolvedValueOnce({ messages: [hello], next_cursor: cursor })
      .mockResolvedValueOnce({ messages: [older, beforeOlder], next_cursor: 'next page' })
      .mockResolvedValueOnce({ messages: [oldest], next_cursor: null });
    const { result } = renderHook(() => useConversationMessages('c1'));
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    await act(() => result.current.loadOlder());
    expect(getMessages).toHaveBeenLastCalledWith('c1', { before: cursor });
    expect(result.current.messages).toEqual([beforeOlder, older, hello]);
    expect(result.current.hasMore).toBe(true);

    await act(() => result.current.loadOlder());
    expect(getMessages).toHaveBeenLastCalledWith('c1', { before: 'next page' });
    expect(result.current.messages).toEqual([oldest, beforeOlder, older, hello]);
    expect(result.current.hasMore).toBe(false);

    await act(() => result.current.loadOlder());
    expect(getMessages).toHaveBeenCalledTimes(3);
  });

  it('reads the newest page again when the live connection comes up', async () => {
    const missed: ApiMessage = { ...hello, id: 'm2', body: 'Sent while offline' };
    getMessages
      .mockResolvedValueOnce({ messages: [hello], next_cursor: null })
      .mockResolvedValueOnce({ messages: [missed, hello], next_cursor: null });
    const { result } = renderHook(() => useConversationMessages('c1'));
    await waitFor(() => expect(result.current.messages).toEqual([hello]));
    act(() => setStatus('messages:c1', 'CHANNEL_ERROR'));
    expect(getMessages).toHaveBeenCalledTimes(1);
    act(() => setStatus('messages:c1', 'SUBSCRIBED'));
    await waitFor(() => expect(result.current.messages).toEqual([hello, missed]));
    expect(getMessages.mock.calls).toEqual([['c1'], ['c1']]);
  });

  it('closes the live connection of the conversation left', () => {
    getMessages.mockReturnValue(new Promise(() => {}));
    const { rerender, unmount } = renderHook(({ id }) => useConversationMessages(id), { initialProps: { id: 'c1' } });
    expect(channels.map((c) => c.name)).toEqual(['messages:c1']);
    rerender({ id: 'c2' });
    expect(channels.map((c) => c.name)).toEqual(['messages:c2']);
    unmount();
    expect(channels).toEqual([]);
  });

  it('adds a live message to its own conversation only', async () => {
    getMessages.mockResolvedValue({ messages: [hello], next_cursor: null });
    const { result } = renderHook(() => useConversationMessages('c1'));
    await waitFor(() => expect(result.current.messages).toEqual([hello]));
    act(() => insertMessage({ id: 'x1', conversation_id: 'c2', sender_id: 'u3', body: 'Elsewhere', created_at: '2026-10-11 10:01:00+00' }));
    act(() => insertMessage({ id: 'm2', conversation_id: 'c1', sender_id: 'u2', body: 'Here', created_at: '2026-10-11 10:02:00+00' }));
    expect(result.current.messages).toEqual([
      hello,
      { id: 'm2', sender_id: 'u2', body: 'Here', created_at: '2026-10-11T10:02:00+00:00', arrival: 'live' },
    ]);
  });
});
