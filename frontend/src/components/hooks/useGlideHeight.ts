import { useLayoutEffect, useRef, type RefObject } from 'react';
import { motionTokens, play } from './motion';

interface Tracked {
  el: HTMLElement;
  key: string;
  /** The height last on screen, a glide's own steps included. */
  height: number;
  glide: Animation | null;
  observer: ResizeObserver | null;
}

const heightOf = (el: HTMLElement) => el.getBoundingClientRect().height;

/**
 * Glides an element's height when `key` changes, from the height that was on screen to the new one. For
 * a sheet whose tab or step has other content. A change of height without a new key (typing in a field)
 * is there at once, and so is every change under reduced motion. Without a key it does nothing.
 *
 * While it glides the element carries `data-gliding`, for a stylesheet to hold back a scrollbar or
 * content that is taller than the sheet for the moment.
 */
export function useGlideHeight(ref: RefObject<HTMLElement | null>, key: string | undefined): void {
  const tracked = useRef<Tracked | null>(null);

  // On every commit: the element comes and goes with its card, which no dependency tells.
  useLayoutEffect(() => {
    const el = ref.current;
    const was = tracked.current;
    if (!el || key === undefined || was?.el !== el) {
      was?.observer?.disconnect();
      tracked.current = el && key !== undefined ? track(el, key) : null;
      return;
    }
    if (was.key === key) return;
    was.key = key;
    was.glide?.cancel();
    const from = was.height;
    const to = heightOf(el);
    was.height = to;
    if (from === to) return;
    const { on, ms, ease } = motionTokens();
    const glide = play(el, [{ height: `${from}px` }, { height: `${to}px` }], { duration: ms.base * on, easing: ease.glide });
    was.glide = glide;
    if (!glide) return;
    el.setAttribute('data-gliding', '');
    const done = () => {
      if (was.glide === glide) el.removeAttribute('data-gliding');
    };
    glide.finished.then(done, done);
  });

  useLayoutEffect(() => () => {
    tracked.current?.observer?.disconnect();
    tracked.current = null;
  }, []);
}

function track(el: HTMLElement, key: string): Tracked {
  const tracked: Tracked = { el, key, height: heightOf(el), glide: null, observer: null };
  if (typeof ResizeObserver === 'function') {
    tracked.observer = new ResizeObserver(() => {
      tracked.height = heightOf(el);
    });
    tracked.observer.observe(el);
  }
  return tracked;
}
