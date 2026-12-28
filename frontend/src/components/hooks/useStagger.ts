import { useLayoutEffect, useRef, type RefObject } from 'react';
import { canAnimate, motionTokens, nearWindow, play } from './motion';
import { whenOnScreen } from './whenOnScreen';

/**
 * Plays a list's arrival once: when `ready` first turns true and the list is on screen.
 * `items` picks what arrives (the list's children by default). A new `arrivalKey` is a new arrival (another class).
 *
 * Call it where the skeleton is, above the list, so it sees `ready` turn true: a list that is ready on the first
 * render, its data already loaded, is there at once. A list under the window is out of sight until it is reached.
 * Only the items in or near the window move.
 *
 * Take `arrivalKey` from the data on show, not from the selection: with a key that changes while the old rows are still
 * there and `ready`, those are what plays.
 */
export function useStagger(
  listRef: RefObject<HTMLElement | null>, ready: boolean, options: { items?: string; arrivalKey?: string } = {},
): void {
  const { items, arrivalKey } = options;
  const arrival = useRef<{ key: string | undefined; over: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!arrival.current) arrival.current = { key: arrivalKey, over: ready };
    else if (arrival.current.key !== arrivalKey) arrival.current = { key: arrivalKey, over: false };
    const own = arrival.current;
    const list = listRef.current;
    if (!ready || own.over || !list || !canAnimate()) return undefined;

    const opacity = list.style.opacity;
    const cancel = whenOnScreen(list, () => {
      own.over = true;
      list.style.opacity = opacity;
      arrive(nearWindow(items ? Array.from(list.querySelectorAll(items)) : Array.from(list.children)));
    });
    if (own.over) return undefined;
    list.style.opacity = '0';
    return () => {
      cancel();
      list.style.opacity = opacity;
    };
  }, [listRef, ready, items, arrivalKey]);
}

/** Each gap is half the one before, so thirty items take no longer than three. Together, and only a fade, under reduced motion. */
function arrive(items: Element[]) {
  const { on, ms, ease, travelSm, stagger } = motionTokens();
  items.forEach((item, i) => {
    // `offset`: a lone keyframe is otherwise the last one. The end is whatever the item's own style says.
    play(item, [{ offset: 0, opacity: 0, translate: `0px ${travelSm * on}px` }], {
      duration: ms.base,
      delay: 2 * stagger * (1 - 0.5 ** i) * on,
      easing: ease.settle,
      fill: 'backwards',
    });
  });
}
