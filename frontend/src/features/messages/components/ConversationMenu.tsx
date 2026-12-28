import React, { startTransition, useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { EllipsisVertical as EllipsisVerticalIcon } from 'lucide-react';
import type { ConfirmDialogProps } from '@/components/ConfirmDialog/ConfirmDialog';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { Menu, MenuItem, MenuSeparator } from '@/components/Menu/Menu';
import { Popover } from '@/components/Popover/Popover';
import { usePresence } from '@/components/hooks/usePresence';
import { api } from '@/lib/api';
import { lazyModal } from '@/lib/lazyModal';
import { useConversations } from '../hooks/useConversations';

// The app shell mounts the chat widget, so this file is in the entry chunk: the dialog's code loads
// the first time someone deletes.
const ConfirmDialog = lazyModal<ConfirmDialogProps>(
  () => import('@/components/ConfirmDialog/ConfirmDialog').then((m) => ({ default: m.ConfirmDialog })),
  (p) => Boolean(p.open),
);

interface Props {
  conversationId: string;
  unread_count?: number;
  /** Called after a successful delete. */
  onDeleted?: () => void;
  /** When true, the icon is always visible (used in the thread header).
   *  When false (default), the parent controls visibility via hover/focus CSS. */
  alwaysVisible?: boolean;
}

/**
 * Vertical-dots button opening the kit Menu with "Mark as read" and "Delete". Delete asks first in
 * a ConfirmDialog, which shows a failed delete in place; once deleted, the dialog leaves first, and then the
 * conversation, so its going is seen and not covered. Hover/focus reveal is handled by the
 * parent's CSS when `alwaysVisible` is false.
 *
 * The menu sits inside a conversation row that opens on a click, Enter or Space. Clicks, and those
 * two keys, stop at this component (the dialog's too: a portal's events still travel the React
 * tree), so using the menu never opens the conversation. Esc and Tab pass, for the Popover and
 * the dialog.
 */
export const ConversationMenu: React.FC<Props> = ({
  conversationId,
  unread_count,
  onDeleted,
  alwaysVisible = false,
}) => {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { refetch, optimisticMarkRead, dropConversation } = useConversations();

  // Esc, a click outside and a chosen row all close the menu here. Focus on a row would go down
  // with it, so it goes back to the trigger first, which is also what the dialog returns it to.
  // Stable, so Popover keeps its listeners.
  const closeMenu = useCallback(() => {
    if (document.activeElement?.closest('.conversation-menu__menu')) {
      triggerRef.current?.focus({ preventScroll: true });
    }
    setOpen(false);
  }, []);

  const handleMarkRead = async () => {
    closeMenu();
    optimisticMarkRead(conversationId);
    try {
      await api.markConversationRead(conversationId);
    } catch {
      // Nothing to show: the refetch below puts the server's unread count back on the row.
    }
    await refetch();
  };

  const sheetRef = useRef<HTMLDivElement>(null);
  const { mounted: asking } = usePresence(confirming, sheetRef);
  /** The conversation deleted on the server, still in the inbox until the dialog has left. */
  const deleted = useRef<string | null>(null);
  const gone = useRef(false);
  const finishDelete = (here: boolean) => {
    const id = deleted.current;
    if (id === null) return;
    deleted.current = null;
    // Together, or the page would say for a moment that the conversation it still has open is not found: the router
    // moves in a transition.
    startTransition(() => {
      // The thread's header may show another conversation by now.
      if (here && id === conversationId) onDeleted?.();
      dropConversation(id);
    });
    void refetch();
  };
  const finish = useEffectEvent(finishDelete);
  useLayoutEffect(() => {
    if (!asking) finish(true);
  }, [asking]);
  // Closed meanwhile (another page): the inbox still has to lose it, and nobody is to be taken anywhere.
  useLayoutEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      finish(false);
    };
  }, []);

  const handleDelete = async () => {
    await api.deleteConversation(conversationId);
    deleted.current = conversationId;
    if (gone.current) finishDelete(false);
    else setConfirming(false);
  };

  return (
    <div
      className={`conversation-menu ${alwaysVisible ? 'conversation-menu--always-visible' : ''}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      }}
    >
      <Popover
        open={open}
        onClose={closeMenu}
        align="end"
        padded={false}
        anchor={
          <button
            ref={triggerRef}
            type="button"
            className="conversation-menu__trigger"
            aria-label="Conversation actions"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <EllipsisVerticalIcon size={18} aria-hidden="true" />
          </button>
        }
      >
        <Menu ariaLabel="Conversation actions" autoFocus onClose={closeMenu} className="conversation-menu__menu">
          <MenuItem
            className={unread_count ? 'conversation-menu__item--unread' : undefined}
            onSelect={() => void handleMarkRead()}
          >
            Mark as read
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            destructive
            onSelect={() => {
              closeMenu();
              setConfirming(true);
            }}
          >
            Delete
          </MenuItem>
        </Menu>
      </Popover>
      {/* Dialog code that fails to load (a tab left open across a deploy) leaves the inbox as it was. */}
      <ErrorBoundary fallback={null}>
        <ConfirmDialog
          ref={sheetRef}
          open={confirming}
          destructive
          title="Delete this conversation?"
          message="It leaves your inbox. The other people in it keep it, and it comes back if someone sends a new message."
          confirmLabel="Delete"
          busyLabel="Deleting…"
          errorText="Could not delete the conversation. Try again."
          onConfirm={handleDelete}
          onCancel={() => setConfirming(false)}
        />
      </ErrorBoundary>
    </div>
  );
};
