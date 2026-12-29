import { useEffect, useRef, useState, useCallback } from 'react';
import { api, type ApiMessage } from '@/lib/api';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/lib/auth';
import {
  applyIncoming, applyLatestPage, messageKey, prependOlder, reconcileOptimistic, type ThreadMessage,
} from '../threadReducer';
import { normalizeTimestamp, type IncomingMessageRow } from '../inboxReducer';

interface State {
  messages: ThreadMessage[];
  loading: boolean;
  loadingOlder: boolean;
  hasMore: boolean;
  /** The last request for an older page failed: loadOlder() asks for it again. */
  olderFailed: boolean;
  error: string | null;
}

interface ThreadState extends State {
  /** The conversation this state belongs to. */
  id: string | null;
}

/** A conversation just opened: empty, and loading unless there is none. */
function openedThread(id: string | null): ThreadState {
  return { id, messages: [], loading: id !== null, loadingOlder: false, hasMore: false, olderFailed: false, error: null };
}

/**
 * A thread's messages in chronological order (oldest first). Loads the
 * latest page once, then applies realtime INSERTs as deltas (deduped by id
 * against optimistic sends) — no refetch per event. loadOlder() pages
 * history upward via the keyset cursor. The cursor is OPAQUE: echo it
 * byte-for-byte; never parse or re-serialize it. A failed first load leaves
 * `error` set; reload() asks for the latest page again.
 */
export function useConversationMessages(conversationId: string | null) {
  const { user } = useAuth();
  const [thread, setThread] = useState<ThreadState>(() => openedThread(conversationId));
  // Full reset while rendering, so no stale bubbles from the previous thread are ever painted.
  if (thread.id !== conversationId) setThread(openedThread(conversationId));
  // Changes the thread only while `id` is still the open one: an answer or an event of the previous
  // conversation can arrive after the reset and before the effect below has cleaned up.
  const update = useCallback((id: string | null, change: (prev: ThreadState) => ThreadState) => {
    setThread(prev => (prev.id === id ? change(prev) : prev));
  }, []);
  const meIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    meIdRef.current = user?.id;
  }, [user?.id]);
  const cursor = useRef<string | null>(null);
  const cancelled = useRef(false);
  // Monotonic ticket per request: only the latest-issued request may commit
  // (state or cursor). The cancelled ref only covers unmount — it is reset
  // by the next effect run, so a stale response from a previous conversation
  // would otherwise leak into the new one's state.
  const requestSeq = useRef(0);

  // A promise chain: react-hooks/set-state-in-effect accepts setState in its callbacks.
  const loadInitial = useCallback((id: string) => {
    const seq = ++requestSeq.current;
    return api.getMessages(id).then(
      (res) => {
        if (cancelled.current || seq !== requestSeq.current) return;
        cursor.current = res.next_cursor;
        update(id, prev => ({
          id,
          messages: applyLatestPage(prev.messages, [...res.messages].reverse()), // newest-first → chronological
          loading: false, loadingOlder: false,
          hasMore: res.next_cursor != null, olderFailed: false, error: null,
        }));
      },
      (err: unknown) => {
        if (cancelled.current || seq !== requestSeq.current) return;
        update(id, prev => ({ ...prev, loading: false, loadingOlder: false, error: (err as Error).message }));
      },
    );
  }, [update]);

  const loadOlder = useCallback(async () => {
    const before = cursor.current;
    if (!conversationId || !before) return;
    const seq = ++requestSeq.current;
    update(conversationId, prev => prev.loadingOlder ? prev : { ...prev, loadingOlder: true, olderFailed: false });
    try {
      const res = await api.getMessages(conversationId, { before });
      if (cancelled.current || seq !== requestSeq.current) return;
      cursor.current = res.next_cursor;
      update(conversationId, prev => ({
        ...prev,
        messages: prependOlder(prev.messages, [...res.messages].reverse()),
        loadingOlder: false,
        hasMore: res.next_cursor != null,
      }));
    } catch {
      if (cancelled.current || seq !== requestSeq.current) return;
      update(conversationId, prev => ({ ...prev, loadingOlder: false, olderFailed: true }));
    }
  }, [conversationId, update]);

  useEffect(() => {
    cancelled.current = false;
    cursor.current = null;
    // Invalidate any in-flight request from the previous conversation —
    // before the null branch, so closing a thread also invalidates them.
    requestSeq.current += 1;
    if (!conversationId) return;
    void loadInitial(conversationId);
    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const row = payload.new as IncomingMessageRow;
          const msg: ApiMessage = {
            id: row.id, sender_id: row.sender_id, body: row.body,
            created_at: normalizeTimestamp(row.created_at),
          };
          update(conversationId, prev => {
            // meIdRef (not `user`) so the subscription doesn't need to re-bind
            // whenever the auth object identity changes.
            const next = applyIncoming(prev.messages, msg, meIdRef.current);
            return next === prev.messages ? prev : { ...prev, messages: next };
          });
        },
      )
      .subscribe((status) => {
        // On (re)connect, reload the latest page — events may have been missed.
        if (status === 'SUBSCRIBED') void loadInitial(conversationId);
      });
    return () => {
      cancelled.current = true;
      supabase.removeChannel(channel);
    };
  }, [conversationId, loadInitial, update]);

  const reload = useCallback(() => {
    if (!conversationId) return;
    update(conversationId, prev => ({ ...prev, loading: true, error: null }));
    void loadInitial(conversationId);
  }, [conversationId, loadInitial, update]);

  const addOptimisticMessage = useCallback((msg: ApiMessage) => {
    update(conversationId, prev => ({ ...prev, messages: [...prev.messages, { ...msg, arrival: 'sent' }] }));
  }, [conversationId, update]);

  const confirmOptimistic = useCallback((tempId: string, real: ApiMessage) => {
    update(conversationId, prev => ({
      ...prev,
      messages: reconcileOptimistic(prev.messages, tempId, real),
    }));
  }, [conversationId, update]);

  /** It was not sent. It stays, marked `failed`, for its bubble to leave; then removeFailed() takes it out. */
  const failOptimistic = useCallback((tempId: string) => {
    update(conversationId, prev => ({
      ...prev,
      messages: prev.messages.map(m => (m.id === tempId ? { ...m, failed: true } : m)),
    }));
  }, [conversationId, update]);

  const removeFailed = useCallback((key: string) => {
    update(conversationId, prev => ({
      ...prev,
      messages: prev.messages.filter(m => !m.failed || messageKey(m) !== key),
    }));
  }, [conversationId, update]);

  const { messages, loading, loadingOlder, hasMore, olderFailed, error } = thread;
  return {
    messages, loading, loadingOlder, hasMore, olderFailed, error, loadOlder, reload,
    addOptimisticMessage, confirmOptimistic, failOptimistic, removeFailed,
  };
}
