import React, { createContext, useContext, useEffect, useEffectEvent, useRef, useState, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { api, type ApiConversationSummary } from '@/lib/api';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/lib/auth';
import { applyIncomingMessage, type IncomingMessageRow } from '../inboxReducer';

interface ConversationsValue {
  conversations: ApiConversationSummary[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  optimisticMarkRead: (conversationId: string) => void;
  /** Takes a conversation the server has deleted out of the inbox, without waiting for a refetch. */
  dropConversation: (conversationId: string) => void;
  /** Changes when the whole inbox was loaded, at first or on a reconnect: what is new in it then did not just arrive. */
  loadCount: number;
  /** The text typed but not sent in a conversation, '' when there is none. */
  draftOf: (id: string) => string;
  keepDraft: (id: string, text: string) => void;
}

const ConversationsContext = createContext<ConversationsValue | undefined>(undefined);

/**
 * Single source of truth for the inbox AND the unread badge — both surfaces
 * read from this provider. Loads /api/messages/conversations once, then
 * subscribes to Supabase Realtime (postgres_changes INSERT on `messages`,
 * scoped to this user server-side by the participant RLS SELECT policy) and
 * delta-applies each incoming row via applyIncomingMessage — patching the
 * affected conversation's preview/unread/sort in place. No refetch per
 * event; we only refetch on (re)connect (the initial SUBSCRIBED callback,
 * which also covers reconnects after a dropped socket) or when a message
 * arrives for a conversation not yet in the list (new DM / new channel).
 *
 * Mounted once at the app root (via Layout) so the badge updates even
 * when the user isn't on the Messages page.
 */
export const ConversationsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const [conversations, setConversations] = useState<ApiConversationSummary[]>([]);
  // Signed out, there is nothing to load.
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState<string | null>(null);
  const [loadCount, setLoadCount] = useState(0);
  const cancelled = useRef(false);

  // Signing out empties the inbox. Adjusted while rendering; the effect below
  // only loads and subscribes.
  const [prevUserId, setPrevUserId] = useState(userId);
  if (prevUserId !== userId) {
    setPrevUserId(userId);
    if (!userId) {
      setConversations([]);
      setLoading(false);
    }
  }

  const optimisticMarkRead = useCallback((conversationId: string) => {
    setConversations(prev =>
      prev.map(c => c.id === conversationId ? { ...c, unread_count: 0 } : c),
    );
  }, []);

  const dropConversation = useCallback((conversationId: string) => {
    setConversations(prev => prev.filter(c => c.id !== conversationId));
  }, []);

  // A ref, so typing doesn't render every reader of the inbox.
  const drafts = useRef(new Map<string, string>());
  const draftOf = useCallback((id: string) => drafts.current.get(id) ?? '', []);
  const keepDraft = useCallback((id: string, text: string) => {
    drafts.current.set(id, text);
  }, []);

  // Monotonic ticket per refetch: only the latest-issued request may commit,
  // so a stale late-resolving response can't clobber fresher delta state.
  const requestSeq = useRef(0);

  // A load of the whole inbox has been asked for and not come: the answer that does come, though it may be a later
  // refetch's, stands for it.
  const wholeOwed = useRef(false);

  // State is committed in the promise callbacks, once the request settles.
  const load = useCallback((whole: boolean) => {
    if (whole) wholeOwed.current = true;
    const seq = ++requestSeq.current;
    return api
      .getConversations()
      .then((res) => {
        if (cancelled.current || seq !== requestSeq.current) return;
        setConversations(res.conversations);
        if (wholeOwed.current) setLoadCount(count => count + 1);
        wholeOwed.current = false;
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled.current || seq !== requestSeq.current) return;
        // Whatever is loaded stays: ConversationList shows the error (with a retry) only when
        // nothing is.
        setError((err as Error).message);
        setLoading(false);
      });
  }, []);

  const refetch = useCallback(() => load(false), [load]);

  // Point the realtime socket at this user's JWT. Read through an Effect Event
  // so a token refresh doesn't tear down and rebuild the channel.
  const authorizeRealtime = useEffectEvent(() => {
    if (session) supabase.realtime.setAuth(session.access_token);
  });

  useEffect(() => {
    cancelled.current = false;
    if (!userId) return;
    authorizeRealtime();
    void load(true);
    // No column filter: the RLS policy messages_select_participant on `messages`
    // scopes delivery to rows this user can see server-side.
    const channel = supabase
      .channel(`inbox:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const row = payload.new as IncomingMessageRow;
          setConversations(prev => {
            const { next, unknownConversation } = applyIncomingMessage(prev, row, userId);
            if (unknownConversation) void refetch();
            return next;
          });
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void load(true);
      });
    return () => {
      cancelled.current = true;
      supabase.removeChannel(channel);
    };
  }, [userId, load, refetch]);

  const value = useMemo<ConversationsValue>(
    () => ({ conversations, loading, error, refetch, optimisticMarkRead, dropConversation, loadCount, draftOf, keepDraft }),
    [conversations, loading, error, refetch, optimisticMarkRead, dropConversation, loadCount, draftOf, keepDraft],
  );

  return <ConversationsContext.Provider value={value}>{children}</ConversationsContext.Provider>;
};

// oxlint-disable-next-line react/only-export-components -- hook lives beside its provider
export const useConversations = (): ConversationsValue => {
  const ctx = useContext(ConversationsContext);
  if (!ctx) {
    throw new Error('useConversations must be used inside ConversationsProvider');
  }
  return ctx;
};
