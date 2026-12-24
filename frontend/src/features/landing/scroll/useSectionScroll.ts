import { useLayoutEffect, useRef, useState } from 'react';
import { currentSection, measureSections, placeKept, progressAt, type SectionMeasure } from './measure';

export interface SectionScroll {
  /** The index of the section the reader is in. */
  current: number;
  /** Where each section's mark sits on the rail, 0 to 1. Empty while disabled. */
  marks: number[];
}

interface SectionScrollOptions {
  /** While false, nothing is measured and nothing listens. */
  enabled: boolean;
  /** The rail, once there is one: `--gt-rail-progress` (0 to 1) and `--gt-rail-y` (the same, in px along it) are written on it. */
  rail?: HTMLElement | null;
  /** The trail steps from mark to mark instead of following the scroll. @default false */
  stepped?: boolean;
}

const AT_REST: SectionScroll = { current: 0, marks: [] };

/** The page's shape at the last frame, and where the reader was in it. */
interface Place {
  /** The sections' tops, closed by the end of the document. */
  edges: number[];
  current: number;
  scrollY: number;
}

/**
 * Which of the page's sections the reader is in, from one passive scroll listener at one frame per event.
 * It renders again only when the section or a mark changes; what follows the scroll frame by frame goes
 * straight onto the rail. The sections are measured before the first paint, so a page opened part-way
 * down is right at once, and again when the window or the page changes size. When that moves the section
 * the reader is in, as a change of layout does, the page goes with it, so what is on screen stays there.
 *
 * `ids` names the sections from the top of the page down, and stays the same while the page is shown.
 */
export function useSectionScroll(ids: readonly string[], { enabled, rail, stepped }: SectionScrollOptions): SectionScroll {
  const [state, setState] = useState(AT_REST);
  const order = ids.join(' ');
  // Outlives the effect: one resize can change the layout and take the rail away, which starts the effect over.
  const place = useRef<Place>(null);

  useLayoutEffect(() => {
    let page: SectionMeasure;
    let edges: number[];

    const update = () => {
      const { marks } = page;
      const { scrollY } = window;
      const current = currentSection(page, scrollY);
      place.current = { edges, current, scrollY };
      if (rail) {
        const progress = stepped ? marks[current] : progressAt(page, scrollY);
        rail.style.setProperty('--gt-rail-progress', progress.toFixed(4));
        rail.style.setProperty('--gt-rail-y', `${(progress * rail.clientHeight).toFixed(1)}px`);
      }
      setState((last) => (last.current === current && String(last.marks) === String(marks) ? last : { current, marks }));
    };
    const measure = () => {
      let above = 0;
      edges = order.split(' ').map((id) => {
        const section = document.getElementById(id);
        if (section) above = section.getBoundingClientRect().top + window.scrollY;
        return above;
      });
      const end = document.documentElement.scrollHeight;
      page = measureSections(edges, window.innerHeight, end);
      edges.push(end);
      const last = place.current;
      // From the last frame's place, since a browser may move the page itself while its shape changes.
      const kept = last && placeKept(last.edges, edges, last.current, last.scrollY);
      if (kept !== null && Math.abs(kept - window.scrollY) >= 1) window.scrollTo(0, kept);
      update();
    };

    if (enabled || place.current) measure();
    if (!enabled) {
      // Nothing listens from here on: the place was kept this once, and is out of date at the next scroll.
      place.current = null;
      return;
    }

    let queued = false;
    let frame = 0;
    let turn = update;
    const onScroll = () => {
      if (queued) return;
      queued = true;
      frame = requestAnimationFrame(() => {
        queued = false;
        turn();
        turn = update;
      });
    };
    const onResize = () => {
      turn = measure;
      onScroll();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    const observer = globalThis.ResizeObserver && new ResizeObserver(measure);
    // Its turn comes after layout and before paint, so it needs no frame of its own.
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [order, enabled, rail, stepped]);

  return enabled ? state : AT_REST;
}
