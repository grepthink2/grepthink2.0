import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import { ChevronDown as ChevronDownIcon, ChevronLeft as ChevronLeftIcon } from 'lucide-react';
import { Avatar } from '@/components/Avatar/Avatar';
import { useTurn } from '@/components/hooks/useTurn';
import { UnreadBadge } from '@/components/UnreadBadge/UnreadBadge';
import { touchScreen } from '@/lib/touchScreen';
import { useConversations } from '../hooks/useConversations';
import { useUnreadTotal } from '../hooks/useUnreadTotal';
import { conversationAvatarName, conversationTitle } from '../conversationTitle';
import { ConversationList } from './ConversationList';
import { ConversationThread } from './ConversationThread';
import { ConversationMenu } from './ConversationMenu';
// The inbox's and the thread's styles, shared with the Messages page (Vite dedupes the import).
import '../pages/Messages.scss';

interface Props {
  /** The open conversation, or null for the inbox. */
  selectedId: string | null;
  onSelect: (conversationId: string | null) => void;
  onMinimize: () => void;
  /** Its code is there: called before it is first painted. */
  onShown: () => void;
  /** The move it makes, from MessageWidget. */
  className: string;
  ref: Ref<HTMLDivElement>;
}

/**
 * The floating message widget's open popover: the inbox, or one conversation with a way back.
 * It turns from one to the other as a dialog does to a view of its own. MessageWidget loads it on first open, so the shell's first download carries none of it.
 */
export default function MessageWidgetPanel({ selectedId, onSelect, onMinimize, onShown, className, ref }: Props) {
  useLayoutEffect(() => onShown(), [onShown]);
  const { conversations, loading } = useConversations();
  const unreadTotal = useUnreadTotal();

  const selected = selectedId
    ? conversations.find(c => c.id === selectedId) ?? null
    : null;

  // Titled as ConversationList titles its rows: DMs show the peer's name or email, channels the
  // team's name (other_user is null for a channel).
  const isChannel = selected ? selected.type !== 'dm' : false;
  const title = selected ? conversationTitle(selected) : '';

  const panelRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => panelRef.current as HTMLDivElement);
  useTurn(panelRef, {
    view: selectedId ?? 'inbox',
    turn: selectedId ? 'next' : 'back',
    parts: () => panelRef.current?.querySelectorAll('.message-widget__header > [data-turns], .message-widget__body') ?? [],
    // The message box (on a touch screen the panel, so the keyboard leaves the messages in view), or the row of the
    // conversation that was open.
    focus: (way, from) => {
      const panel = panelRef.current;
      const rows = Array.from(panel?.querySelectorAll<HTMLElement>('[data-reorder-id]') ?? []);
      const to = way === 'next'
        ? !touchScreen() && panel?.querySelector<HTMLElement>('.messages-composer__input')
        : rows.find((row) => row.dataset.reorderId === from.view);
      (to || panel)?.focus();
    },
  });

  return (
    <div
      ref={panelRef}
      className={`message-widget message-widget--popover ${className}`.trim()}
      role="dialog"
      aria-label="Messages"
      tabIndex={-1}
    >
      <header className="message-widget__header">
        {selected ? (
          <>
            <button
              type="button"
              className="message-widget__back"
              onClick={() => onSelect(null)}
              aria-label="Back to inbox"
            >
              <ChevronLeftIcon size={20} aria-hidden="true" />
            </button>
            <Avatar
              name={conversationAvatarName(selected)}
              src={isChannel ? undefined : selected.other_user?.image_url ?? undefined}
              size="md"
              decorative
              data-turns=""
            />
            <span className="message-widget__title" data-turns="">{title}</span>
            <ConversationMenu
              conversationId={selected.id}
              onDeleted={() => onSelect(null)}
              alwaysVisible
            />
          </>
        ) : (
          <>
            <span className="message-widget__title" data-turns="">Messages</span>
            <UnreadBadge count={unreadTotal} />
          </>
        )}
        <button
          type="button"
          className="message-widget__minimize"
          onClick={onMinimize}
          aria-label="Minimize"
        >
          <ChevronDownIcon size={20} aria-hidden="true" />
        </button>
      </header>

      <div className="message-widget__body">
        {selected ? (
          <ConversationThread
            conversation={selected}
            onDeleted={() => onSelect(null)}
            hideHeader
          />
        ) : (
          <ConversationList
            conversations={conversations}
            loading={loading}
            activeId={null}
            avatarSize="md"
            showHeader={false}
            onSelect={(id) => onSelect(id)}
          />
        )}
      </div>
    </div>
  );
}
