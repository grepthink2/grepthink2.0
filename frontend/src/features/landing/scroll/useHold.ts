import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Whether the reader is past the half of a hold: a section taller than the window, whose content stays in place
 * while the rest of its height scrolls by. It has one passive scroll listener at one frame per event, and renders
 * again only at the half.
 *
 * While `held` is false nothing listens, and the answer stays what it last was. When the hold ends with the reader
 * inside it, the page goes to the section's top: the content they were looking at was in place there, and without
 * the hold the same scroll position is some way past it.
 */
export function useHold(section: RefObject<HTMLElement | null>, held: boolean): boolean {
  const [past, setPast] = useState(false);
  // The reader was inside the hold at the last frame it was measured.
  const inside = useRef(false);

  useLayoutEffect(() => {
    if (!held) {
      if (inside.current && section.current) {
        window.scrollTo(0, window.scrollY + section.current.getBoundingClientRect().top);
      }
      inside.current = false;
      return;
    }
    const update = () => {
      if (!section.current) return;
      const { top, height } = section.current.getBoundingClientRect();
      const length = height - window.innerHeight;
      inside.current = length > 0 && -top > 0 && -top <= length;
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
