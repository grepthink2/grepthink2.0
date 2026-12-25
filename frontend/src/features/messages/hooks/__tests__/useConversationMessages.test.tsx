import { useLayoutEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ApiMessage } from '@/lib/api';

const getMessages = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ api: { getMessages } }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
// A channel that never reports SUBSCRIBED, so only the hook's own loads ask for the page.
vi.mock('@/lib/supabaseClient', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: vi.fn() } };
});

import { useConversationMessages } from '../useConversationMessages';

const hello: ApiMessage = { id: 'm1', sender_id: 'u2', body: 'Hello', created_at: '2026-10-11T10:00:00Z' };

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
});
