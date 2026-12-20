import React, { lazy, Suspense, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle as MessageCircleIcon } from 'lucide-react';
import { useUnreadTotal } from '../hooks/useUnreadTotal';
import './MessageWidget.scss';

// The open popover (the inbox, the thread, the Markdown renderer and the Messages styles) loads on
// first open, and on hover or focus of the tab before that, so the shell's first download has none of it.
const loadPanel = () => import('./MessageWidgetPanel');
const MessageWidgetPanel = lazy(loadPanel);
const preloadPanel = () => {
  // A failed load is reported when the panel itself renders.
  loadPanel().catch(() => {});
};

/**
 * Floating chat tab in the bottom-right corner. Collapsed by default; clicking expands to a 360×480
 * popover (MessageWidgetPanel) with the inbox and the open conversation.
 *
 * Auto-hides on /app/messages* (where the full-page route already lives) and on screens < 768px
 * (handled in CSS).
 *
 * The unread count comes from the inbox provider mounted higher up, so this component adds no
 * request of its own.
 */
export const MessageWidget: React.FC = () => {
  const location = useLocation();
  const unreadTotal = useUnreadTotal();
  const [isOpen, setIsOpen] = useState(false);
  // Kept here, not in the panel, so minimizing and reopening returns to the same conversation.
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Hide on the full Messages page to avoid duplicate UI.
  if (location.pathname.startsWith('/app/messages')) return null;

  const tab = (
    <button
      type="button"
      className="message-widget message-widget--tab"
      onClick={() => setIsOpen(true)}
      onMouseEnter={preloadPanel}
      onFocus={preloadPanel}
      aria-label="Open messages"
      aria-busy={isOpen || undefined}
    >
      <MessageCircleIcon size={18} aria-hidden="true" />
      <span className="message-widget__label">Messages</span>
      {unreadTotal > 0 && (
        <span className="message-widget__unread" aria-label={`${unreadTotal} unread`}>
          {unreadTotal > 99 ? '99+' : unreadTotal}
        </span>
      )}
    </button>
  );

  if (!isOpen) return tab;

  // The tab stays in place while the panel's code loads.
  return (
    <Suspense fallback={tab}>
      <MessageWidgetPanel
        selectedId={selectedId}
        onSelect={setSelectedId}
        onMinimize={() => setIsOpen(false)}
      />
    </Suspense>
  );
};
