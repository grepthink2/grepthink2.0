import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useTurn, type Turn } from '@/components/hooks/useTurn';
import { canTakeFocus, focusInside } from './useDialog';

export interface ModalTurnOptions {
  /** Names the view on show: the Modal's `glideKey`. */
  view: string;
  /** Which way the last change of view went. Without it (tabs, content that has loaded) the views change at once. */
  turn: Turn | undefined;
  /** The Modal's `open`. */
  open: boolean;
}

const headLines = (sheet: HTMLElement | null) =>
  Array.from(sheet?.querySelectorAll('.gt-modal__title, .gt-modal__subtitle') ?? []);

/**
 * A Modal that moves on to a view of its own, and back (useTurn): the new title and body settle from that side, and focus
 * goes into the view, or back to the button that opened it. Give the ref to the Modal, and the view's name as its
 * `glideKey`. Apart from Modal, which the landing page loads, so that only the dialogs that turn load this.
 */
export function useModalTurn({ view, turn, open }: ModalTurnOptions): RefObject<HTMLDivElement | null> {
  const sheetRef = useRef<HTMLDivElement>(null);
  // A line of the head that says the same in both views stays where it is.
  const headTexts = useRef<(string | null)[]>([]);
  useTurn(sheetRef, {
    view,
    turn,
    open,
    parts: () => [
      ...headLines(sheetRef.current).filter((line) => !headTexts.current.includes(line.textContent)),
      sheetRef.current?.querySelector('.gt-modal__body'),
    ],
    focus: (way, { opener }) => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      if (way === 'back' && opener instanceof HTMLElement && sheet.contains(opener) && canTakeFocus(opener)) opener.focus();
      // On the way there, and when the opener has gone or is off now (a list that has filled up).
      if (way === 'next' || document.activeElement !== opener) focusInside(sheet, null);
    },
  });
  // After the turn above, on every commit: what the head said is what it is compared with next time.
  useLayoutEffect(() => {
    headTexts.current = headLines(sheetRef.current).map((line) => line.textContent);
  });
  // A view of its own starts at its top, from its first frame.
  useLayoutEffect(() => {
    const body = sheetRef.current?.querySelector('.gt-modal__body');
    if (body && turn === 'next') body.scrollTop = 0;
  }, [view, turn]);
  return sheetRef;
}
