import { useEffect, useState, type RefObject } from 'react';
import { canAnimate, motionTokens, settled } from '@/components/hooks/motion';
import { whenOnScreen } from '@/components/hooks/whenOnScreen';

/**
 * Whether a table row has been seen and its arrival is over, for a bar in it that draws after that and not along with
 * it. True from the start where nothing travels: under reduced motion, and in the unit tests.
 */
export function useRowIn(rowRef: RefObject<HTMLElement | null>): boolean {
  const [isIn, setIsIn] = useState(() => !canAnimate() || !motionTokens().on);

  // Not a layout effect: the table's stagger starts in one of its own, after its rows'.
  useEffect(() => {
    const row = rowRef.current;
    if (isIn || !row) return undefined;
    let current = true;
    const cancel = whenOnScreen(row, () => {
      void settled(row).then(() => {
        if (current) setIsIn(true);
      });
    });
    return () => {
      current = false;
      cancel();
    };
  }, [isIn, rowRef]);

  return isIn;
}
