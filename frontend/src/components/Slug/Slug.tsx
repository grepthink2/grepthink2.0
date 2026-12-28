import { useLayoutEffect, useState, type ReactNode } from 'react';
import './Slug.scss';

export interface SlugProps {
  /** Which visit to the page this is: the router's `location.key`. A new one starts a new crossing. */
  visit: string;
}

/** The visits whose crossing has begun. In memory only, and forgotten when the reader leaves the page. */
const begun = new Set<string>();

/**
 * The banana slug crosses the foot of its parent once: 48 by 24px, left to right, 45 seconds, linear. It crosses once per
 * `visit`, however often the page renders or mounts it: pass the router's `location.key`. The parent is `position: relative`.
 *
 * It is decoration: hidden from assistive tech, out of the pointer's way, and not drawn under reduced motion.
 */
export function Slug({ visit }: SlugProps): ReactNode {
  return <Crossing key={visit} visit={visit} />;
}

// Not lib/useMediaQuery: the entry chunk has it, and a part that loads on demand would have the bundler split it out
// into one more file for every visitor.
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function Crossing({ visit }: SlugProps): ReactNode {
  // Read once. If the reader turns reduced motion on meanwhile, index.css ends the animation, and that ends the crossing.
  const [crossing, setCrossing] = useState(() => !begun.has(visit) && !reducedMotion());

  // A page that swaps the slug for a skeleton while it reads its data again is still the same visit. Going to
  // another address ends it: the browser's Back brings the same key, and is a new visit. A layout effect cleans up
  // as the page goes; a passive one can run after a quick Back has the address again.
  useLayoutEffect(() => {
    const address = window.location.href;
    begun.add(visit);
    return () => {
      if (window.location.href !== address) begun.delete(visit);
    };
  }, [visit]);

  if (!crossing) return null;
  return (
    <div className="gt-slug" aria-hidden="true">
      <div className="gt-slug__way" onAnimationEnd={() => setCrossing(false)}>
        {/* design/assets/slug.svg, in the theme's colours */}
        <svg className="gt-slug__drawing" viewBox="0 0 96 48" width="48" height="24">
          <path className="gt-slug__body" d="M3 40C10 37 22 27 38 24C50 20.5 64 21 74 25C80 27 86 28 90 31C91 34 88 36.5 84 37C80 37.5 78 39 74 40Z" />
          <path d="M74 25C68 30 54 31 40 26.5" />
          <circle cx="67" cy="27.5" r="1.4" />
          <path d="M80 26.5C81.5 22.5 83.5 18.5 86 15M84 27.5C86.5 24 89 21 91 20" />
          <circle className="gt-slug__dot" cx="86.3" cy="14.6" r="1.5" />
          <circle className="gt-slug__dot" cx="91.3" cy="19.6" r="1.5" />
          <path d="M90.5 32.5l3-.5M89.5 34.5l2.5 1" />
          <path d="M86.5 34.5c1 1.2 2.3 1.2 3.3.3" />
          <circle className="gt-slug__dot" cx="26" cy="33.5" r=".9" />
          <circle className="gt-slug__dot" cx="48" cy="34" r=".9" />
          <circle className="gt-slug__dot" cx="58" cy="36" r=".9" />
        </svg>
      </div>
    </div>
  );
}
