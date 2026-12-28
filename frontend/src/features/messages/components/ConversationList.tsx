import React, { useRef, useState } from 'react';
import { Search as SearchIcon, X as XIcon } from 'lucide-react';
import type { ApiConversationSummary } from '@/lib/api';
import { Avatar } from '@/components/Avatar/Avatar';
import { AVATAR_PX, type AvatarSize } from '@/components/Avatar/avatarHelpers';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { FoldList } from '@/components/Fold/Fold';
import { SearchField } from '@/components/SearchField/SearchField';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { UnreadBadge } from '@/components/UnreadBadge/UnreadBadge';
import { useReorder } from '@/components/hooks/useReorder';
import { useStagger } from '@/components/hooks/useStagger';
import { useAuth } from '@/lib/auth';
import { useNow } from '@/lib/useNow';
import { useConversations } from '../hooks/useConversations';
import { conversationAvatarName, conversationTitle, conversationBadge } from '../conversationTitle';
import { formatRelativeTime } from '../utils/relativeTime';
import { MessagePlainText } from './MessageMarkdown';
import { ConversationMenu } from './ConversationMenu';
import { Fade } from './Fade';
import { NewConversationSearch } from './NewConversationSearch';

interface Props {
  conversations: ApiConversationSummary[];
  loading: boolean;
  /** Currently-selected conversation id (for highlight). Optional so the
   *  widget can pass its own selection without reading the URL. */
  activeId?: string | null;
  /** Click handler for a row. Defaults to undefined so the parent decides
   *  navigation vs. inline selection. */
  onSelect?: (conversationId: string) => void;
  /** Avatar size in this surface: 'lg' (48px) on the page by default; the widget passes 'md' (36px). */
  avatarSize?: AvatarSize;
  /** Whether to render the "All Messages" + search header. Default true. */
  showHeader?: boolean;
}

/** Inbox list with header bar, avatar, name+preview, time, unread badge,
 *  and per-row three-dot menu. Used both on the Messages page and inside
 *  the floating widget. The rows come by props; a failed load and its retry
 *  come from the inbox provider.
 *
 *  The rows arrive in turn after the skeleton. A new conversation folds in, a deleted one folds away, and one with a
 *  new message glides to the top; a search and a reload of the inbox change them at once. */
export const ConversationList: React.FC<Props> = ({
  conversations,
  loading,
  activeId,
  onSelect,
  avatarSize = 'lg',
  showHeader = true,
}) => {
  const { user } = useAuth();
  const { error, refetch, loadCount } = useConversations();
  // Ticks, so "Just now" and "5 Min" move on without a reload.
  const now = useNow();
  const [searchOpen, setSearchOpen] = useState(false);
  // Each opening has a field of its own, so one that opens again as the last one leaves takes focus too.
  const [searches, setSearches] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = searchQuery
    ? conversations.filter(c =>
        conversationTitle(c).toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : conversations;

  const openSearch = () => {
    setSearchOpen(true);
    setSearches((n) => n + 1);
  };
  const closeSearch = () => {
    setSearchQuery('');
    setSearchOpen(false);
  };

  const waiting = loading && conversations.length === 0;
  const failed = !waiting && conversations.length === 0 && error !== null;
  const rowsRef = useRef<HTMLDivElement>(null);
  // Rows that are already loaded on the first render do not arrive, so this plays only after the skeleton.
  useStagger(rowsRef, !waiting && !failed, { items: '.messages-list__item' });
  // Another search, or the whole inbox loaded again: the rows are there at once.
  const swapKey = `${loadCount}:${searchQuery}`;
  useReorder(rowsRef, { order: filtered.map((c) => c.id).join('|'), resetKey: swapKey });

  const places = new Map(filtered.map((c, i) => [c.id, i]));
  const renderRow = (c: ApiConversationSummary) => {
    const isActive = c.id === activeId;
    const isChannel = c.type !== 'dm';
    const name = conversationTitle(c);
    const mine = c.last_message?.sender_id === user?.id;
    const badge = conversationBadge(c.type);
    const chip = badge && (
      <span className={`gt-convo__chip gt-convo__chip--${c.type}`}>{badge}</span>
    );
    // A team's TA and instructor channels show their label where the preview would
    // be, so a long label never squeezes the team name on the first row.
    const chipInPreview = c.type === 'team_ta' || c.type === 'team_instructor';
    const time = formatRelativeTime(c.last_message_at, now);
    // The open one is being read: a message that comes in it is not counted here, not even for a moment.
    const unread = isActive ? 0 : c.unread_count;
    return (
      <div
        data-reorder-id={c.id}
        // Over the rows under it: the one that glides to the top passes in front of the others.
        style={{ zIndex: filtered.length - (places.get(c.id) ?? 0) }}
        className={[
          'messages-list__item',
          isActive ? 'messages-list__item--active' : '',
          unread > 0 ? 'messages-list__item--unread' : '',
        ].filter(Boolean).join(' ')}
        onClick={() => onSelect?.(c.id)}
        tabIndex={0}
        role="button"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect?.(c.id);
          }
        }}
      >
        <Avatar
          name={conversationAvatarName(c)}
          src={isChannel ? undefined : c.other_user?.image_url ?? undefined}
          size={avatarSize}
          decorative
        />
        <div className="messages-list__body">
          <div className="messages-list__row">
            <span className="messages-list__name">{name}</span>
            {!chipInPreview && chip}
            <span className="messages-list__time">{time}</span>
          </div>
          <div className="messages-list__row">
            {chipInPreview ? (
              chip
            ) : (
              <span className="messages-list__preview">
                {c.last_message && (
                  <>
                    {mine && 'You: '}
                    <MessagePlainText body={c.last_message.body} />
                  </>
                )}
              </span>
            )}
            <UnreadBadge count={unread} />
          </div>
        </div>
        <ConversationMenu conversationId={c.id} unread_count={c.unread_count} />
      </div>
    );
  };

  return (
    <div className="messages-list">
      {showHeader && (
        <div className="messages-list__header">
          <div className="messages-list__heading">
            <Fade open={!searchOpen} className="messages-list__title">All Messages</Fade>
            <Fade open={searchOpen} className="messages-list__search-field">
              <SearchField
                key={searches}
                compact
                fullWidth
                label="Search conversations"
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={setSearchQuery}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') closeSearch();
                }}
                autoFocus
              />
            </Fade>
          </div>
          <button
            type="button"
            className="messages-list__search"
            aria-label={searchOpen ? 'Close search' : 'Search conversations'}
            onClick={searchOpen ? closeSearch : openSearch}
          >
            <SwapLabel name={searchOpen ? 'close' : 'search'}>
              {searchOpen ? <XIcon size={18} aria-hidden="true" /> : <SearchIcon size={18} aria-hidden="true" />}
            </SwapLabel>
          </button>
          <Fade open={!searchOpen} className="messages-list__new"><NewConversationSearch /></Fade>
        </div>
      )}
      <div ref={rowsRef} className="messages-list__rows">
        {waiting ? (
          <ul className="messages-list__items" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <li key={i} className="messages-list__item" style={{ cursor: 'default' }}>
                <Skeleton circle height={AVATAR_PX[avatarSize]} />
                <div className="messages-list__body">
                  <div className="messages-list__row">
                    <Skeleton width="40%" height={13} />
                    <Skeleton width={32} height={11} />
                  </div>
                  <div className="messages-list__row">
                    <Skeleton width="70%" height={12} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : failed ? (
          <EmptyState
            className="messages-list__error"
            variant="error"
            title="Couldn't load your conversations"
            description="Check your connection and try again."
            titleAs="p"
            onRetry={() => { void refetch(); }}
          />
        ) : (
          <FoldList
            className="messages-list__items"
            items={filtered}
            itemKey={(c) => c.id}
            resetKey={swapKey}
            renderItem={renderRow}
            empty={(
              <div className="messages-list__empty">
                {searchQuery
                  ? `No results for "${searchQuery}"`
                  : 'No conversations yet. Visit a project page and click Message to start one.'}
              </div>
            )}
          />
        )}
      </div>
    </div>
  );
};
