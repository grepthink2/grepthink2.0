import { useLayoutEffect, useRef, type RefObject } from 'react';
import { canAnimate, motionTokens, nearWindow, play } from './motion';
import './useReorder.scss';

interface Place {
  left: number;
  top: number;
}
interface Glide {
  el: HTMLElement;
  animation: Animation;
}

const idOf = (el: HTMLElement) => el.dataset.reorderId ?? '';
/** What can move, in document order. A row on its way out (FoldList) keeps its id, and is not one. */
const movable = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('[data-reorder-id]')).filter((el) => !el.closest('[inert]'));

/** An element in a hidden column or tab has no box, and so no place. */
const isDrawn = (el: HTMLElement) => el.getClientRects().length > 0;

function placeOf(el: HTMLElement, frame: DOMRect): Place {
  const box = el.getBoundingClientRect();
  return { left: box.left - frame.left, top: box.top - frame.top };
}

/** The list an element is a row of: the nearest box that holds more than its own wrappers. */
function listOf(el: HTMLElement, root: HTMLElement): Element {
  let list: Element = el.parentElement ?? root;
  while (list !== root && list.parentElement && list.childElementCount === 1) list = list.parentElement;
  return list;
}

/** The elements in or near the window, of every list under the root. */
function nearIn(root: HTMLElement, all: HTMLElement[]): HTMLElement[] {
  const lists = new Map<Element, HTMLElement[]>();
  for (const el of all) {
    const list = listOf(el, root);
    const rows = lists.get(list);
    if (rows) rows.push(el);
    else lists.set(list, [el]);
  }
  return Array.from(lists.values()).flatMap((rows) => nearWindow(rows));
}

/** Where everything in or near the window is, by id, with `moved` wherever it is. */
function placesIn(root: HTMLElement, moved: string | null | undefined): Map<string, Place> {
  const all = movable(root);
  const frame = root.getBoundingClientRect();
  const measured = [...nearIn(root, all), ...all.filter((el) => idOf(el) === moved)].filter(isDrawn);
  return new Map(measured.map((el) => [idOf(el), placeOf(el, frame)]));
}

/**
 * Glides `[data-reorder-id]` elements inside `rootRef` from their old places to their new ones when `order` changes.
 * `moved` settles last, ringed. Without it, only the neighbours glide. A new `resetKey` moves nothing: a sort, a filter,
 * another class. Ids may sit in different columns under one root.
 *
 * `sorted` is for a list whose `order` names its sort ("name asc"), not its items: an item with both places in the window
 * glides, one that comes into the window fades in, and one that leaves it is gone at once. Anything else that changes the
 * rows (a filter, a page) leaves `order` as it was, and so moves nothing.
 *
 * Give `moved` with the order that moves it, and clear it for a change that is not the person's: it rings again
 * whenever its place changes. Places are measured against the root, whose own top left corner should not move with its
 * rows. Under reduced motion the places are taken at once, and the ring stays for the same time.
 */
export function useReorder(
  rootRef: RefObject<HTMLElement | null>, options: { order: string; moved?: string | null; resetKey?: string; sorted?: boolean },
): void {
  const { order, moved, resetKey, sorted = false } = options;
  const last = useRef<{ order: string; resetKey: string | undefined } | null>(null);
  const before = useRef<Map<string, Place> | null>(null);
  const gliding = useRef(new Map<string, Glide>());

  // Measured while rendering the change, when the page still shows the old order. So a place is never one from
  // before a resize or an image that loaded, a glide under way counts from where it is, and no other render measures.
  /* oxlint-disable react/refs -- the only moment that has both the new order and the old places on screen */
  if (last.current && last.current.order !== order) {
    const root = rootRef.current;
    before.current = root && canAnimate() && last.current.resetKey === resetKey ? placesIn(root, moved) : null;
  }
  /* oxlint-enable react/refs */

  useLayoutEffect(() => {
    const was = last.current;
    last.current = { order, resetKey };
    if (!was || (was.order === order && was.resetKey === resetKey)) return;
    const old = before.current;
    before.current = null;
    // Glides under way end here, so that what is measured next is where each element belongs.
    for (const { el, animation } of gliding.current.values()) {
      animation.cancel();
      el.classList.remove('gt-moved');
    }
    gliding.current.clear();
    const root = rootRef.current;
    if (!old || !root) return;

    const frame = root.getBoundingClientRect();
    const all = movable(root);
    const shown = sorted ? nearIn(root, all) : all;
    const arrived = sorted ? shown.filter((el) => !old.has(idOf(el)) && isDrawn(el)) : [];
    const moves = shown.flatMap((el) => {
      const from = old.get(idOf(el));
      if (!from || !isDrawn(el)) return [];
      const to = placeOf(el, frame);
      const x = from.left - to.left;
      const y = from.top - to.top;
      return x || y ? [{ el, id: idOf(el), x, y }] : [];
    });

    const { on, ms, ease, stagger } = motionTokens();
    const track = (el: HTMLElement, id: string, animation: Animation) => {
      gliding.current.set(id, { el, animation });
      const rest = () => {
        if (gliding.current.get(id)?.animation !== animation) return;
        gliding.current.delete(id);
        el.classList.remove('gt-moved');
      };
      animation.finished.then(rest, rest);
    };
    for (const el of on ? arrived : []) {
      const animation = play(el, [{ offset: 0, opacity: 0 }], { duration: ms.fast, easing: 'linear' });
      if (animation) track(el, idOf(el), animation);
    }
    for (const { el, id, x, y } of moves) {
      const isMoved = id === moved;
      if (!on && !isMoved) continue;
      // `offset`: a lone keyframe is otherwise the last one. With no keyframes it only keeps the ring's time.
      const animation = play(el, on ? [{ offset: 0, translate: `${x}px ${y}px` }] : [], isMoved
        ? { duration: ms.slow, delay: stagger, easing: ease.settle, fill: 'backwards' }
        : { duration: ms.steady, easing: ease.glide });
      if (!animation) continue;
      track(el, id, animation);
      if (isMoved) el.classList.add('gt-moved');
    }
  }, [rootRef, order, moved, resetKey, sorted]);
}
