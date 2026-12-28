import React, { useLayoutEffect, useRef } from 'react';
import { motionTokens, play } from '@/components/hooks/motion';
import { isPending, type ThreadMessage } from '../threadReducer';
import { MessageMarkdown } from './MessageMarkdown';

interface Props {
  message: ThreadMessage;
  isMine: boolean;
  /** Sender display name — rendered above the bubble for group threads. */
  author?: string | null;
}

/**
 * Single message bubble — left-aligned for theirs, right-aligned for mine.
 * Memoised so a thread update re-renders only the bubbles whose props changed.
 *
 * A message sent here settles from the composer under it, and one that comes in by itself arrives as a list item does:
 * each once, as its bubble is built. Loaded ones, older pages too, are there at once.
 */
export const MessageBubble = React.memo(function MessageBubble({ message, isMine, author }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const { arrival, failed } = message;
  useLayoutEffect(() => {
    if (!arrival || failed || !ref.current) return undefined;
    const { on, ms, ease, travel, travelSm } = motionTokens();
    // `offset`: a lone keyframe is otherwise the last one. The end is whatever the bubble's own style says.
    const from = { offset: 0, opacity: 0, translate: `0px ${(arrival === 'sent' ? travel : travelSm) * on}px` };
    const animation = play(ref.current, [from], { duration: ms.base, easing: ease.settle });
    return () => animation?.cancel();
  }, [arrival, failed]);

  return (
    <div
      ref={ref}
      className={[
        'messages-bubble',
        `messages-bubble--${isMine ? 'mine' : 'theirs'}`,
        isPending(message) ? 'messages-bubble--pending' : '',
      ].filter(Boolean).join(' ')}
    >
      {!isMine && author && <div className="messages-bubble__author">{author}</div>}
      <MessageMarkdown body={message.body} className="messages-bubble__body" />
      <div className="messages-bubble__time">
        {new Date(message.created_at).toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        })}
      </div>
    </div>
  );
});
