/**
 * The motion grammar's shared parts for TypeScript: the tokens of styles/tokens/spacing.css, and what
 * the browser says about the animations that run on an element. The CSS side is styles/_motion.scss.
 * Nothing here, or in what is built on it, writes a time, a curve or a distance of its own.
 */

export type MotionDuration = 'instant' | 'fast' | 'base' | 'steady' | 'slow';
export type MotionEase = 'settle' | 'leave' | 'glide';

export interface MotionTokens {
  /** --gt-motion: 0 under reduced motion. Multiply every distance and every size-change duration by it. */
  on: 0 | 1;
  ms: Record<MotionDuration, number>;
  ease: Record<MotionEase, string>;
  travel: number;
  travelSm: number;
  stagger: number;
}

/** The motion tokens, read from the document's computed style. `on` is --gt-motion. A token that is missing reads as 0. */
export function motionTokens(): MotionTokens {
  const style = getComputedStyle(document.documentElement);
  const text = (name: string) => style.getPropertyValue(name).trim();
  const number = (name: string) => Number.parseFloat(text(name)) || 0;
  // A build may write 240ms as .24s.
  const ms = (name: string) => number(name) * (/\ds$/.test(text(name)) ? 1000 : 1);
  // An empty easing makes element.animate() throw; a move without its tokens has no duration anyway.
  const ease = (name: string) => text(name) || 'linear';
  return {
    on: number('--gt-motion') === 0 ? 0 : 1,
    ms: {
      instant: ms('--gt-dur-instant'),
      fast: ms('--gt-dur-fast'),
      base: ms('--gt-dur-base'),
      steady: ms('--gt-dur-steady'),
      slow: ms('--gt-dur-slow'),
    },
    ease: {
      settle: ease('--gt-ease-settle'),
      leave: ease('--gt-ease-leave'),
      glide: ease('--gt-ease-glide'),
    },
    travel: number('--gt-travel'),
    travelSm: number('--gt-travel-sm'),
    stagger: ms('--gt-stagger-base'),
  };
}

/** element.animate(), or null where the browser has none or the duration is 0. */
export function play(el: Element, frames: Keyframe[], timing: KeyframeAnimationOptions): Animation | null {
  if (typeof el.animate !== 'function' || !Number(timing.duration)) return null;
  return el.animate(frames, timing);
}

/**
 * Resolves when the element's own finite animations have ended; at once when it has none. What runs
 * inside the element (a spinner, a skeleton) does not count, and nor does an animation that repeats
 * for ever. An animation that is cancelled has ended.
 */
export async function settled(el: Element): Promise<void> {
  if (typeof el.getAnimations !== 'function') return;
  const finite = el.getAnimations().filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
  await Promise.allSettled(finite.map((animation) => animation.finished));
}

/** Whether a leaving card can wait for its animation: false in the unit tests. */
export function canAnimate(): boolean {
  return typeof Element.prototype.getAnimations === 'function';
}

/** Whether any of the element's box is in the window. An element that is not drawn has no box. */
function inWindow(el: Element): boolean {
  if (el.getClientRects().length === 0) return false;
  const box = el.getBoundingClientRect();
  return box.bottom >= 0 && box.right >= 0 && box.top <= window.innerHeight && box.left <= window.innerWidth;
}

/** Runs `seen` once, when the element is in the window: at once if it is, and where IntersectionObserver is missing. Returns the cancel. */
export function whenOnScreen(el: Element, seen: () => void): () => void {
  if (typeof IntersectionObserver !== 'function' || inWindow(el)) {
    seen();
    return () => {};
  }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    seen();
  });
  observer.observe(el);
  return () => observer.disconnect();
}

/** How far outside the window an item still moves, in px: a small scroll during the move shows it. */
const NEAR = 100;

/**
 * The items of one list, in reading order, that are in the window or just outside it. It looks for the first and stops
 * after the last, so a list of 300 rows has a dozen measured, not 300.
 */
export function nearWindow<T extends Element>(items: readonly T[]): T[] {
  let first = 0;
  let end = items.length;
  while (first < end) {
    const middle = Math.floor((first + end) / 2);
    if (items[middle].getBoundingClientRect().bottom < -NEAR) first = middle + 1;
    else end = middle;
  }
  const near: T[] = [];
  for (const item of items.slice(first)) {
    if (item.getBoundingClientRect().top > window.innerHeight + NEAR) break;
    near.push(item);
  }
  return near;
}
