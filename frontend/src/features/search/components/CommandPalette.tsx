import { lazy, Suspense, useCallback, useRef, useState } from 'react';
import { usePresence } from '@/components/hooks/usePresence';
import { usePaletteHotkey } from '../hooks/usePaletteHotkey';
import type { SearchIndexState } from '../hooks/useSearchIndex';

// The dialog (ranking, recents, result rows, paging) loads on first open; AppView starts the same
// import when the header's search trigger is hovered or focused.
const PaletteDialog = lazy(() => import('./PaletteDialog'));

export interface CommandPaletteProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  userId: string | null;
  index: SearchIndexState;
}

/**
 * Global ⌘K search. Mounted once in AppView, which holds whether it is open; closed, it renders nothing once
 * the dialog has left. It holds the hotkey, and ⌘K while the dialog leaves opens it again. The dialog's own
 * state (query, scope, page, active row) lives in `PaletteDialog`, a lazy module that mounts per opening, so
 * every one starts clean without any effect having to reset it.
 */
export function CommandPalette({ open, onOpen, onClose, userId, index }: CommandPaletteProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(open, panelRef);
  const [wasOpen, setWasOpen] = useState(open);
  const [opening, setOpening] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening(opening + 1);
  }

  const toggle = useCallback(() => (open ? onClose() : onOpen()), [open, onClose, onOpen]);
  usePaletteHotkey(toggle);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <PaletteDialog key={opening} panelRef={panelRef} closing={leaving} requestClose={onClose} userId={userId} index={index} />
    </Suspense>
  );
}
