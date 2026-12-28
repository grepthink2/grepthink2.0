import type { RefObject } from 'react';
import { useReorder } from '@components/hooks/useReorder';

/**
 * The kit's `useReorder` for a list of the board: `moved` settles last, ringed, and the others glide. While a dialog
 * covers the board every place is taken at once, since the order is then part of what resets the glide.
 */
export function useBoardOrder(
  rootRef: RefObject<HTMLElement | null>,
  { order, moved, covered, listKey = '' }: { order: string; moved: string | null; covered: boolean; listKey?: string },
): void {
  useReorder(rootRef, { order, moved, resetKey: covered ? `${listKey} covered ${order}` : listKey });
}
