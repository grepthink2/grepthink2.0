import { useEffect, useRef, useState } from 'react';
import { mediaMatches } from '../scroll/useMediaQuery';

export interface InViewState {
  /** Latches true the first time the element enters the watched area. */
  seen: boolean;
}

/** The upper 80% of the viewport: a band counts as seen once it rises past the bottom fifth. */
const WATCHED_AREA = '0px 0px -20% 0px';

function startsSeen(): boolean {
  return !globalThis.IntersectionObserver || (mediaMatches('(prefers-reduced-motion: reduce)') ?? false);
}

/**
 * Watches one element for the landing page's one-time reveal, and stops watching once it has been seen.
 * With reduced motion, or without IntersectionObserver, `seen` is true from the first render, so the
 * final frame shows straight away. A root margin, not a visibility ratio, decides "seen", so a band
 * taller than the viewport still triggers.
 */
export function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(startsSeen);

  useEffect(() => {
    const element = ref.current;
    if (seen || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
      },
      { rootMargin: WATCHED_AREA },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen]);

  return [ref, { seen } satisfies InViewState] as const;
}
