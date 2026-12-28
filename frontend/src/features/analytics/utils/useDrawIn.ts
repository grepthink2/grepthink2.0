import { useLayoutEffect, useState, type RefObject } from 'react';
import { canAnimate, motionTokens, play } from '@/components/hooks/motion';
import { whenOnScreen } from '@/components/hooks/whenOnScreen';

/** Which of a page's charts have drawn. The page keeps it, so a chart that gives way to its table does not draw again. */
export type DrawnCharts = Set<string>;

/** How far a clip reaches past the marks, in px: a line's stroke, a marker and its ring. */
const REACH = 10;
/** The clip that covers the marks, by the side they are uncovered from. */
const COVERED = {
  left: `inset(-${REACH}px calc(100% + ${REACH}px) -${REACH}px -${REACH}px)`,
  bottom: `inset(calc(100% + ${REACH}px) -${REACH}px -${REACH}px -${REACH}px)`,
};
const UNCOVERED = `inset(-${REACH}px)`;

/**
 * Draws a chart once, on its first data: each `.gt-draw` inside `ref` is uncovered by a clip, from its left end or up
 * from the baseline, one after the other in the stagger's order. Axes, gridlines and legends carry no `gt-draw`, so they
 * are there first. A chart under the window keeps its marks out of sight until it is reached. New values, a new range and
 * a new width change the marks at once; the clip is in shares of them, so it follows. Under reduced motion they are there.
 */
export function useDrawIn(
  ref: RefObject<HTMLElement | null>, { from, ready = true, id = '', drawn }: { from: 'left' | 'bottom'; ready?: boolean; id?: string; drawn?: DrawnCharts },
): void {
  const [own] = useState<DrawnCharts>(() => new Set());
  const memory = drawn ?? own;

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !ready || memory.has(id)) return undefined;
    const cancel = whenOnScreen(root, () => {
      memory.add(id);
      root.removeAttribute('data-undrawn');
      uncover(Array.from(root.querySelectorAll('.gt-draw')), from);
    });
    // On the root, for marks that a refresh adds before it is reached.
    if (!memory.has(id) && canAnimate() && motionTokens().on) root.setAttribute('data-undrawn', '');
    return () => {
      cancel();
      root.removeAttribute('data-undrawn');
    };
  }, [ref, ready, id, memory, from]);
}

/** Each gap is half the one before, as in useStagger. */
function uncover(marks: Element[], from: keyof typeof COVERED) {
  const { on, ms, ease, stagger } = motionTokens();
  marks.forEach((mark, i) => {
    play(mark, [{ clipPath: COVERED[from] }, { clipPath: UNCOVERED }], {
      duration: ms.slow * on,
      delay: 2 * stagger * (1 - 0.5 ** i),
      easing: ease.glide,
      fill: 'backwards',
    });
  });
}
