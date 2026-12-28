import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePaletteHotkey } from '../hooks/usePaletteHotkey';
import type { SearchIndexState } from '../hooks/useSearchIndex';

// The dialog (ranking, recents, result rows, paging) loads on first open; AppView starts the same
// import when the header's search trigger is hovered or focused.
const PaletteDialog = lazy(() => import('./PaletteDialog'));

/** The exit animation's length (palette.scss `gt-palette-out`). */
const CLOSE_MS = 150;

export interface CommandPaletteProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  userId: string | null;
  index: SearchIndexState;
}

/**
 * Global ⌘K search. Mounted once in AppView; renders nothing while closed. It holds the hotkey and the
 * close animation's timer; AppView holds whether it is open. The dialog's own state (query, scope,
 * page, active row) lives in `PaletteDialog`, a lazy module that mounts per open, so every open
 * starts clean without any effect having to reset it.
 */
export function CommandPalette({ open, onOpen, onClose, userId, index }: CommandPaletteProps) {
  const [closing, setClosing] = useState(false);
  const timer = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (closing || !open) return;
    setClosing(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setClosing(false);
      onClose();
    }, CLOSE_MS);
  }, [closing, open, onClose]);

  useEffect(() => {
    const clear = () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
    return clear;
  }, []);

  const toggle = useCallback(() => {
    if (open) requestClose();
    else onOpen();
  }, [open, requestClose, onOpen]);
  usePaletteHotkey(toggle);

  if (!open && !closing) return null;
  return (
    <Suspense fallback={null}>
      <PaletteDialog closing={closing} requestClose={requestClose} userId={userId} index={index} />
    </Suspense>
  );
}

