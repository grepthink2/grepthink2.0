import React, { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle as MessageCircleIcon } from 'lucide-react';
import { UnreadBadge } from '@/components/UnreadBadge/UnreadBadge';
import { usePresence } from '@/components/hooks/usePresence';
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
  const [isOpen, setIsOpen] = useState(false);
  // The popover's code is loaded and it has been drawn once.
  const [loaded, setLoaded] = useState(false);
  // Kept here, not in the panel, so minimizing and reopening returns to the same conversation.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const onLoaded = useCallback(() => setLoaded(true), []);

  // Hide on the full Messages page to avoid duplicate UI.
  if (location.pathname.startsWith('/app/messages')) return null;
  return (
    <Widget
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      loaded={loaded}
      onLoaded={onLoaded}
      selectedId={selectedId}
      onSelect={setSelectedId}
    />
  );
};

interface WidgetProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  loaded: boolean;
  onLoaded: () => void;
  selectedId: string | null;
  onSelect: (conversationId: string | null) => void;
}

/**
 * The tab and the popover, which take each other's place: the popover settles over the tab as it fades, and goes back
 * down as the tab fades in. Focus goes with them. A component of its own, so that coming back from the Messages page
 * finds the popover as it was, with no move.
 */
function Widget({ isOpen, onOpenChange, loaded, onLoaded, selectedId, onSelect }: WidgetProps) {
  const unreadTotal = useUnreadTotal();
  const tabRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // The tab stays in place while the panel's code loads.
  const shown = isOpen && loaded;
  const tab = usePresence(!shown, tabRef);
  const panel = usePresence(isOpen, panelRef);

  const wasShown = useRef(shown);
  useLayoutEffect(() => {
    if (wasShown.current === shown) return;
    wasShown.current = shown;
    const [from, to] = shown ? [tabRef.current, panelRef.current] : [panelRef.current, tabRef.current];
    // Not when it has moved on, while the code loaded, to something else on the page.
    const active = document.activeElement;
    if (!active || active === document.body || from?.contains(active)) to?.focus({ preventScroll: true });
  }, [shown]);

  const move = ({ leaving, opened }: { leaving: boolean; opened: boolean }) =>
    leaving ? 'message-widget--leaving' : opened ? 'message-widget--arriving' : '';

  return (
    <>
      {tab.mounted && (
        <button
          ref={tabRef}
          type="button"
          className={`message-widget message-widget--tab ${move(tab)}`.trim()}
          onClick={() => onOpenChange(true)}
          onMouseEnter={preloadPanel}
          onFocus={preloadPanel}
          aria-label={unreadTotal > 0 ? `Open messages, ${unreadTotal} unread` : 'Open messages'}
          aria-busy={(isOpen && !loaded) || undefined}
        >
          <MessageCircleIcon size={18} aria-hidden="true" />
          <span className="message-widget__label">Messages</span>
          <UnreadBadge count={unreadTotal} />
        </button>
      )}
      {panel.mounted && (
        <Suspense fallback={null}>
          <MessageWidgetPanel
            ref={panelRef}
            className={move(panel)}
            selectedId={selectedId}
            onSelect={onSelect}
            onMinimize={() => onOpenChange(false)}
            onShown={onLoaded}
          />
        </Suspense>
      )}
    </>
  );
}
