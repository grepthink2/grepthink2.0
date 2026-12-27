import React, { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/lib/api';
import { useConversations } from '../hooks/useConversations';
import { MessageComposer } from './MessageComposer';

/**
 * The right-pane view when a user clicked Message on a project page for
 * someone they have no existing conversation with. On first send, the
 * backend creates the conversation and we navigate into it.
 */
export const NewConversationCompose: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { refetch: refetchInbox, draftOf, keepDraft } = useConversations();

  const toUserId = params.get('to');
  // Who is being written to now, null once this view is closed.
  const writingTo = useRef<string | null>(null);
  useEffect(() => {
    writingTo.current = toUserId;
    return () => { writingTo.current = null; };
  }, [toUserId]);

  const toUserName = params.get('name') || 'this user';

  if (!toUserId) {
    return (
      <div className="messages-thread messages-thread--empty">
        Missing recipient. Go back to the project page and click Message again.
      </div>
    );
  }

  // Unsent text is kept by conversation; this one has no id yet.
  const draftId = `to:${toUserId}`;

  const handleSend = async (body: string) => {
    const res = await api.sendMessage({ toUserId, body });
    await refetchInbox();
    // Sent, but the sender has moved on: leave them where they are.
    if (writingTo.current !== toUserId) return;
    navigate(`/app/messages/${res.conversation_id}`, { replace: true, viewTransition: true });
  };

  return (
    <div className="messages-thread">
      <header className="messages-thread__header">
        <div className="messages-thread__header-text">
          <h2 className="messages-thread__title">{toUserName}</h2>
          <p className="messages-thread__subtitle">Starting a new conversation</p>
        </div>
      </header>
      <div className="messages-thread__scroll messages-thread__empty">
        Send the first message below.
      </div>
      <MessageComposer
        key={toUserId}
        initialBody={() => draftOf(draftId)}
        onBodyChange={(text) => keepDraft(draftId, text)}
        onSend={handleSend}
      />
    </div>
  );
};
