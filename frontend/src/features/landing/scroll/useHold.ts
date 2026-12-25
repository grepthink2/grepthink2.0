import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Whether the reader is past the half of a hold: a section taller than the window, whose content stays in place
 * while the rest of its height scrolls by. It has one passive scroll listener at one frame per event, and renders
 * again only at the half.
 *
 * While `held` is false nothing listens, and the answer stays what it last was.
 */
export function useHold(section: RefObject<HTMLElement | null>, held: boolean): boolean {
  const [past, setPast] = useState(false);

  useLayoutEffect(() => {
    if (!held) return;
    const update = () => {
      if (!section.current) return;
      const { top, height } = section.current.getBoundingClientRect();
      const length = height - window.innerHeight;
      setPast(length > 0 && -top >= length / 2);
    };
    update();

    let queued = false;
    let frame = 0;
    const onMove = () => {
      if (queued) return;
      queued = true;
      frame = requestAnimationFrame(() => {
        queued = false;
        update();
      });
    };
    window.addEventListener('scroll', onMove, { passive: true });
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('scroll', onMove);
      window.removeEventListener('resize', onMove);
      cancelAnimationFrame(frame);
    };
  }, [section, held]);

  return past;
}
