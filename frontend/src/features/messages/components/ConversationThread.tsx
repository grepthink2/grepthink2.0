import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { api, type ApiConversationSummary } from '@/lib/api';
import { useConversationMessages } from '../hooks/useConversationMessages';
import { useConversations } from '../hooks/useConversations';
import { conversationAvatarName, conversationTitle } from '../conversationTitle';
import { messageKey } from '../threadReducer';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';
import { ConversationMenu } from './ConversationMenu';
import { Fade } from './Fade';
import { FailedRow } from './FailedRow';
import { Avatar } from '@/components/Avatar/Avatar';
import { Button } from '@/components/Button/Button';
import type { AvatarSize } from '@/components/Avatar/avatarHelpers';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { useStagger } from '@/components/hooks/useStagger';

/** A few alternating bubble placeholders shown while the thread loads. */
const THREAD_SKELETON_BUBBLES: Array<{ mine: boolean; width: number }> = [
  { mine: false, width: 180 },
  { mine: true, width: 140 },
  { mine: false, width: 220 },
  { mine: true, width: 90 },
  { mine: false, width: 160 },
];

/** The conversations opened since the app was loaded: each one's messages arrive once. */
const openedThreads = new Set<string>();

/** Marks what is on screen in the scroller, for the stagger to count from the first of it. */
const ON_SCREEN = 'data-on-screen';
function markOnScreen(scroller: HTMLElement) {
  const top = scroller.getBoundingClientRect().top;
  for (const row of scroller.children) {
    row.toggleAttribute(ON_SCREEN, row.getBoundingClientRect().bottom >= top);
  }
}

const dayOf = (iso: string) => new Date(iso).toDateString();

interface Props {
  /** The conversation summary from the inbox cache. */
  conversation: ApiConversationSummary;
  /** Called after the thread is deleted via the header menu. */
  onDeleted?: () => void;
  /** The header avatar's size. Default 'lg' (48px, the page). */
  headerAvatarSize?: AvatarSize;
  /** When true, the thread's own header is hidden — used inside the
   *  floating widget where the popover provides its own header. */
  hideHeader?: boolean;
  /**
   * Draws the heading's content in place of the plain title. The Messages page passes the link to
   * the person (ThreadTitle); it is a prop, not an import, so the floating widget's panel, which
   * renders this thread with its own header, does not load ThreadTitle's code.
   */
  renderTitle?: (conversation: ApiConversationSummary, title: string) => React.ReactNode;
}

export const ConversationThread: React.FC<Props> = ({
  conversation,
  onDeleted,
  headerAvatarSize = 'lg',
  hideHeader = false,
  renderTitle,
}) => {
  const { user } = useAuth();
  const {
    messages,
    loading,
    loadingOlder,
    hasMore,
    olderFailed,
    error,
    loadOlder,
    reload,
    addOptimisticMessage,
    confirmOptimistic,
    failOptimistic,
    removeFailed,
  } = useConversationMessages(conversation.id);
  const { refetch: refetchInbox, optimisticMarkRead, draftOf, keepDraft } = useConversations();
  const scrollRef = useRef<HTMLDivElement>(null);
  const topSentinelRef = useRef<HTMLDivElement>(null);

  // Scroll bookkeeping: initial open lands at the newest message; prepends
  // stay anchored; a message sent from here is gone to, and another new one is followed
  // when the reader is near the bottom.
  const prevFirstId = useRef<string | null>(null);
  const prevScrollHeight = useRef(0);
  const prevCount = useRef(0);
  const prevSeen = useRef(false);
  const prevLastKey = useRef<string | null>(null);
  const didInitialScroll = useRef(false);

  useEffect(() => {
    didInitialScroll.current = false;
    prevFirstId.current = null;
    prevScrollHeight.current = 0;
    prevCount.current = 0;
    prevSeen.current = false;
    prevLastKey.current = null;
  }, [conversation.id]);

  const [opening, setOpening] = useState(() => ({ id: conversation.id, first: !openedThreads.has(conversation.id) }));
  if (opening.id !== conversation.id) {
    setOpening({ id: conversation.id, first: !openedThreads.has(conversation.id) });
  }

  const isGroup = conversation.type !== 'dm';
  const senderNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of conversation.participants) {
      const name = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || p.email || 'Unknown';
      map.set(p.id, name);
    }
    return map;
  }, [conversation.participants]);

  const title = conversationTitle(conversation);

  // Without one that failed to send and is on its way out.
  const current = useMemo(() => messages.filter((m) => !m.failed), [messages]);
  const userId = user?.id;
  const myLatestSent = useMemo(() => current.filter((m) => m.sender_id === userId).at(-1), [current, userId]);

  const seenAt =
    conversation.type === 'dm' &&
    conversation.other_user_last_read_at &&
    myLatestSent &&
    new Date(conversation.other_user_last_read_at) >= new Date(myLatestSent.created_at)
      ? new Date(conversation.other_user_last_read_at)
      : null;
  const seen = seenAt !== null;
  // The message "Seen" stands under. While it fades it stays there, and what was just sent takes its place.
  const lastKey = current.length > 0 ? messageKey(current[current.length - 1]) : null;
  const [seenUnder, setSeenUnder] = useState<string | null>(null);
  if (seen && seenUnder !== lastKey) setSeenUnder(lastKey);
  const seenRow = current.some((m) => messageKey(m) === seenUnder) ? seenUnder : lastKey;

  // Mark read on mount and whenever new messages arrive; also clears the
  // sidebar unread badge immediately instead of waiting on the next inbox
  // refetch. The server call stays unconditional (idempotent); the local
  // clear is gated so it only fires when there is a badge to clear.
  useEffect(() => {
    api.markConversationRead(conversation.id).catch(() => {
      // Non-fatal — next mount will retry.
    });
    if (conversation.unread_count > 0) optimisticMarkRead(conversation.id);
  }, [conversation.id, current.length, conversation.unread_count, optimisticMarkRead]);

  // Load older history when the top sentinel scrolls into view. Not after a failure: the sentinel is
  // still in view then, so it would ask again at once, without end.
  useEffect(() => {
    const sentinel = topSentinelRef.current;
    const scroller = scrollRef.current;
    if (!sentinel || !scroller || !hasMore || olderFailed) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !loadingOlder) void loadOlder();
    }, { root: scroller, rootMargin: '120px' });
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [hasMore, olderFailed, loadingOlder, loadOlder]);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const firstId = messages[0]?.id ?? null;
    const prevId = prevFirstId.current;
    // The last message is new, and not only the last one left: a failed one that goes makes the thread shorter.
    const sentNow =
      current.length > prevCount.current && lastKey !== prevLastKey.current && current.at(-1)?.arrival === 'sent';

    if (!didInitialScroll.current && !loading && messages.length > 0) {
      // First page landed: open at the newest message. Also keeps the top
      // sentinel out of view so it can't self-trigger a page fetch on open.
      scroller.scrollTop = scroller.scrollHeight;
      didInitialScroll.current = true;
      markOnScreen(scroller);
    } else if (
      prevId !== null && firstId !== null && firstId !== prevId &&
      messages.some(m => m.id === prevId)
    ) {
      // Older page prepended (previous first message still present, deeper):
      // keep the viewport anchored. A bottom append never changes the first
      // id, so a realtime arrival landing between the page request and its
      // answer can't consume the anchor, and a reconnect reload (prevId
      // absent) skips anchoring.
      scroller.scrollTop += scroller.scrollHeight - prevScrollHeight.current;
    } else if (
      sentNow ||
      ((current.length !== prevCount.current || (seen && !prevSeen.current)) &&
        prevScrollHeight.current - scroller.scrollTop - scroller.clientHeight < 200)
    ) {
      // Measured from the bottom as it was before the message, or the "Seen" line, so a tall one is followed too.
      scroller.scrollTop = scroller.scrollHeight;
    }

    prevFirstId.current = firstId;
    prevScrollHeight.current = scroller.scrollHeight;
    prevCount.current = current.length;
    prevSeen.current = seen;
    prevLastKey.current = lastKey;
  }, [messages, current, loading, seen, lastKey]);

  // After the effect above, which scrolls to the newest message and marks what that leaves on screen.
  const loaded = !loading && error === null;
  useStagger(scrollRef, opening.first && loaded, { items: `[${ON_SCREEN}]`, arrivalKey: conversation.id });
  useEffect(() => {
    if (loaded) openedThreads.add(conversation.id);
  }, [loaded, conversation.id]);

  const handleSend = async (body: string) => {
    const tempId = `temp-${Date.now()}`;
    addOptimisticMessage({
      id: tempId,
      sender_id: user!.id,
      body,
      created_at: new Date().toISOString(),
    });
    try {
      const res = await api.sendMessage({ conversationId: conversation.id, body });
      confirmOptimistic(tempId, res.message);
      // One inbox refetch per send (not per received event): it refreshes seen-at and
      // can_send, which neither realtime subscription carries: both listen for message
      // INSERTs only.
      void refetchInbox();
    } catch (err) {
      // The message leaves the thread on failure, so the thread reflects truth.
      failOptimistic(tempId);
      throw err;
    }
  };

  const rows: React.ReactNode[] = [];
  let day: string | null = null;
  for (const m of messages) {
    const key = messageKey(m);
    const dayLine = dayOf(m.created_at) !== day && (
      <div key={`day-${key}`} className="messages-thread__day">
        {new Date(m.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
      </div>
    );
    const bubble = (
      <MessageBubble
        key={key}
        message={m}
        isMine={m.sender_id === userId}
        author={isGroup ? senderNames.get(m.sender_id) ?? 'Unknown' : null}
      />
    );
    if (m.failed) {
      rows.push(<FailedRow key={`failed-${key}`} onLeft={() => removeFailed(key)}>{dayLine}{bubble}</FailedRow>);
      continue;
    }
    day = dayOf(m.created_at);
    if (dayLine) rows.push(dayLine);
    rows.push(bubble);
    if (key === seenRow) {
      rows.push(
        <Fade key={`seen-${conversation.id}`} open={seen} className="messages-thread__seen">
          Seen{' '}
          {seenAt?.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </Fade>,
      );
    }
  }

  return (
    <div className="messages-thread">
      {!hideHeader && (
        <header className="messages-thread__header">
          <div className="messages-thread__header-left">
            <Avatar
              name={conversationAvatarName(conversation)}
              src={isGroup ? undefined : conversation.other_user?.image_url ?? undefined}
              size={headerAvatarSize}
              decorative
            />
            <div className="messages-thread__header-text">
              <h2 className="messages-thread__title">
                {renderTitle ? renderTitle(conversation, title) : title}
              </h2>
              {isGroup && (
                <div className="messages-thread__subtitle">
                  {Array.from(senderNames.values()).join(', ')}
                </div>
              )}
            </div>
          </div>
          <ConversationMenu
            conversationId={conversation.id}
            onDeleted={onDeleted}
            alwaysVisible
          />
        </header>
      )}

      <div className="messages-thread__scroll" ref={scrollRef}>
        {hasMore && (
          <div ref={topSentinelRef} className="messages-thread__older">
            {loadingOlder ? 'Loading earlier messages…' : ''}
            {olderFailed && (
              <>
                Couldn't load earlier messages.{' '}
                <Button variant="ghost" size="sm" onClick={() => void loadOlder()}>Try again</Button>
              </>
            )}
          </div>
        )}
        {loading && messages.length === 0 ? (
          <div className="messages-thread__skeleton" aria-busy="true">
            {THREAD_SKELETON_BUBBLES.map((b, i) => (
              <Skeleton
                key={i}
                width={b.width}
                height={36}
                radius={10}
                style={{ alignSelf: b.mine ? 'flex-end' : 'flex-start' }}
              />
            ))}
          </div>
        ) : messages.length === 0 && error ? (
          <EmptyState
            variant="error"
            title="Couldn't load these messages"
            description="Check your connection and try again."
            titleAs="p"
            onRetry={reload}
          />
        ) : messages.length === 0 ? (
          <div className="messages-thread__empty">
            No messages yet. Send the first one below.
          </div>
        ) : (
          rows
        )}
      </div>

      <MessageComposer
        key={conversation.id}
        initialBody={() => draftOf(conversation.id)}
        onBodyChange={(text) => keepDraft(conversation.id, text)}
        disabled={!conversation.can_send}
        disabledReason={isGroup
          ? "You're no longer in this team channel."
          : `You and ${title} don't currently share a class. Conversation is read-only.`}
        onSend={handleSend}
      />
    </div>
  );
};
