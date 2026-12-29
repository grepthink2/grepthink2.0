import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { usePresence } from '@/components/hooks/usePresence';

/**
 * Holds what a dialog changed on the page until the dialog has left it, so that the change is seen and not covered.
 * Put `sheetRef` on the Modal or ConfirmDialog, and call `after(change)` just before closing it. A dialog that opens
 * again as it leaves lets the change through at once.
 */
export function useAfterDialog(open: boolean): { sheetRef: RefObject<HTMLDivElement | null>; after: (change: () => void) => void } {
  const sheetRef = useRef<HTMLDivElement>(null);
  const { mounted } = usePresence(open, sheetRef);
  const held = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (mounted && !open) return;
    const change = held.current;
    held.current = null;
    change?.();
  }, [mounted, open]);
  const after = useCallback((change: () => void) => {
    held.current = change;
  }, []);
  return { sheetRef, after };
}
