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

/** Where everything in or near the window is, by id, with `moved` wherever it is. */
function placesIn(root: HTMLElement, moved: string | null | undefined): Map<string, Place> {
  const lists = new Map<Element, HTMLElement[]>();
  const all = movable(root);
  for (const el of all) {
    const list = listOf(el, root);
    const rows = lists.get(list);
    if (rows) rows.push(el);
    else lists.set(list, [el]);
  }
  const frame = root.getBoundingClientRect();
  const near = Array.from(lists.values()).flatMap((rows) => nearWindow(rows));
  const measured = [...near, ...all.filter((el) => idOf(el) === moved)].filter(isDrawn);
  return new Map(measured.map((el) => [idOf(el), placeOf(el, frame)]));
}

/**
 * Glides `[data-reorder-id]` elements inside `rootRef` from their old places to their new ones when `order` changes.
 * `moved` settles last, ringed. Without it, only the neighbours glide. A new `resetKey` moves nothing: a sort, a filter,
 * another class. Ids may sit in different columns under one root.
 *
 * Give `moved` with the order that moves it, and clear it for a change that is not the person's: it rings again
 * whenever its place changes. Places are measured against the root, whose own top left corner should not move with its
 * rows. Under reduced motion the places are taken at once, and the ring stays for the same time.
 */
export function useReorder(
  rootRef: RefObject<HTMLElement | null>, options: { order: string; moved?: string | null; resetKey?: string },
): void {
  const { order, moved, resetKey } = options;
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
    const moves = movable(root).flatMap((el) => {
      const from = old.get(idOf(el));
      if (!from || !isDrawn(el)) return [];
      const to = placeOf(el, frame);
      const x = from.left - to.left;
      const y = from.top - to.top;
      return x || y ? [{ el, id: idOf(el), x, y }] : [];
    });

    const { on, ms, ease, stagger } = motionTokens();
    for (const { el, id, x, y } of moves) {
      const isMoved = id === moved;
      if (!on && !isMoved) continue;
      // `offset`: a lone keyframe is otherwise the last one. With no keyframes it only keeps the ring's time.
      const animation = play(el, on ? [{ offset: 0, translate: `${x}px ${y}px` }] : [], isMoved
        ? { duration: ms.slow, delay: stagger, easing: ease.settle, fill: 'backwards' }
        : { duration: ms.steady, easing: ease.glide });
      if (!animation) continue;
      gliding.current.set(id, { el, animation });
      if (isMoved) el.classList.add('gt-moved');
      const rest = () => {
        if (gliding.current.get(id)?.animation !== animation) return;
        gliding.current.delete(id);
        el.classList.remove('gt-moved');
      };
      animation.finished.then(rest, rest);
    }
  }, [rootRef, order, moved, resetKey]);
}
