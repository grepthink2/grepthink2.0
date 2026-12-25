/**
 * When a name's contact card shows. It is for pointing only, with PersonLink's timing: a mouse that
 * rests on a name opens it, and it stays while the pointer is on the name or the card. A press puts it
 * away, and only leaving the name and coming back brings it again. Touch and keyboard focus never open it.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { HOVER_CLOSE_MS, HOVER_OPEN_MS } from '@/components/PersonLink/PersonLink';
import type { PersonPick } from './selection';

export interface ContactCard {
  /** Whose card is open, and on which side of the graph; null for none. */
  open: PersonPick | null;
  /** The pointer came onto a name (`hasCard`: there is a card for it). */
  enter: (event: PointerEvent, who: PersonPick, hasCard: boolean) => void;
  /** It left the name and its card. */
  leave: (event: PointerEvent) => void;
  /** Closes it, and one about to open. */
  putAway: () => void;
}

export function useContactCard(): ContactCard {
  const [open, setOpen] = useState<PersonPick | null>(null);
  const opening = useRef<number | undefined>(undefined);
  const closing = useRef<number | undefined>(undefined);
  const stopTimers = useCallback(() => {
    window.clearTimeout(opening.current);
    window.clearTimeout(closing.current);
  }, []);
  useEffect(() => stopTimers, [stopTimers]);

  const enter = useCallback(
    (event: PointerEvent, who: PersonPick, hasCard: boolean) => {
      if (event.pointerType !== 'mouse') return;
      stopTimers();
      opening.current = window.setTimeout(() => setOpen(hasCard ? who : null), HOVER_OPEN_MS);
    },
    [stopTimers],
  );
  const leave = useCallback(
    (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      stopTimers();
      closing.current = window.setTimeout(() => setOpen(null), HOVER_CLOSE_MS);
    },
    [stopTimers],
  );
  const putAway = useCallback(() => {
    stopTimers();
    setOpen(null);
  }, [stopTimers]);

  return { open, enter, leave, putAway };
}
