import { useLayoutEffect, useState, type RefObject } from 'react';
import { currentSection, measureSections, placeKept, progressAt } from './measure';

export interface SectionScroll {
  /** The index of the section the reader is in. */
  current: number;
  /** Where each section's mark sits on the rail, 0 to 1. Empty while disabled. */
  marks: number[];
}

interface SectionScrollOptions {
  /** While false, nothing is measured and nothing listens. */
  enabled: boolean;
  /** The rail: `--gt-rail-progress` (0 to 1) and `--gt-rail-y` (the same, in px along it) are written on it. */
  railRef?: RefObject<HTMLElement | null>;
  /** The trail steps from mark to mark instead of following the scroll. @default false */
  stepped?: boolean;
}

const AT_REST: SectionScroll = { current: 0, marks: [] };

/**
 * Which of the page's sections the reader is in, from one passive scroll listener at one frame per event.
 * It renders again only when the section or a mark changes; what follows the scroll frame by frame goes
 * straight onto the rail. The sections are measured before the first paint, so a page opened part-way
 * down is right at once, and again when the window or the page changes size. When that moves the section
 * the reader is in, as a change of layout does, the page goes with it, so what is on screen stays there.
 */
export function useSectionScroll(
  ids: readonly string[],
  { enabled, railRef, stepped = false }: SectionScrollOptions,
): SectionScroll {
  const [state, setState] = useState(AT_REST);
  const order = ids.join(' ');

  useLayoutEffect(() => {
    if (!enabled) return;

    // The sections' tops, closed by the end of the document.
    const readEdges = () => {
      let above = 0;
      const tops = order.split(' ').map((id) => {
        const section = document.getElementById(id);
        if (section) above = section.getBoundingClientRect().top + window.scrollY;
        return above;
      });
      return [...tops, document.documentElement.scrollHeight];
    };
    const measure = () => measureSections(edges.slice(0, -1), window.innerHeight, edges[edges.length - 1]);

    let edges = readEdges();
    let page = measure();
    // Where the reader was at the last frame: a browser may move the page itself while its shape changes.
    let place = { section: 0, scrollY: 0 };

    const update = () => {
      const { marks } = page;
      const current = currentSection(page, window.scrollY);
      place = { section: current, scrollY: window.scrollY };
      const rail = railRef?.current;
      if (rail) {
        const progress = stepped ? marks[current] : progressAt(page, window.scrollY);
        const y = progress * rail.clientHeight;
        rail.style.setProperty('--gt-rail-progress', progress.toFixed(4));
        rail.style.setProperty('--gt-rail-y', `${y.toFixed(1)}px`);
      }
      setState((last) =>
        last.current === current && last.marks.join() === marks.join() ? last : { current, marks },
      );
    };

    const measureAgain = () => {
      const before = edges;
      edges = readEdges();
      page = measure();
      const kept = placeKept(before, edges, place.section, place.scrollY);
      if (kept !== null && Math.abs(kept - window.scrollY) >= 1) window.scrollTo(0, kept);
      update();
    };

    let queued = false;
    let resized = false;
    let frame = 0;
    const onFrame = () => {
      queued = false;
      if (resized) measureAgain();
      else update();
      resized = false;
    };
    const onScroll = () => {
      if (queued) return;
      queued = true;
      frame = requestAnimationFrame(onFrame);
    };
    const onResize = () => {
      resized = true;
      onScroll();
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    const observer = globalThis.ResizeObserver && new ResizeObserver(measureAgain);
    // Its turn comes after layout and before paint, so it needs no frame of its own.
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [order, enabled, railRef, stepped]);

  return enabled ? state : AT_REST;
}
