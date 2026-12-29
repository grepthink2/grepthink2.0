/** The bar at rest, in px: how thick it is, and the shortest it gets on a long page. */
export const REST_THICKNESS = 6;
export const MIN_LENGTH = 48;
/** What full speed makes of it: this thick, in px, and this many times as long. */
export const FULL_THICKNESS = 10;
export const FULL_STRETCH = 1.6;
/** Full speed, in px of scrolling a second. */
export const FULL_SPEED = 3000;
/** How much of a screen one press on the track goes, as browsers do. */
const PAGE_SHARE = 0.875;
/**
 * The spring's stiffness, per second. A critically damped spring has 1% of its way left when this times the
 * time is 6.64, so the shape is back at rest in 400ms, `--gt-dur-slow`.
 */
const STIFFNESS = 6.64 / 0.4;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The heights the bar is drawn from, in px: the window's, the whole document's, and the bar's own track's. */
export interface PageHeights {
  viewport: number;
  content: number;
  track: number;
}

export interface Bar {
  /** From the top of the track to the top of the bar, in px. */
  y: number;
  length: number;
  thickness: number;
}

/** The furthest the page scrolls. */
export const scrollMaxOf = ({ viewport, content }: PageHeights) => Math.max(0, content - viewport);

/** The window's share of the document, along the track. */
export const restLength = ({ viewport, content, track }: PageHeights) =>
  Math.min(track, Math.max(MIN_LENGTH, (track * viewport) / Math.max(content, viewport, 1)));

/**
 * The bar for a scroll position and a pull: -1 (full speed up) to 1 (full speed down), 0 at rest. The end that
 * leads stays where the scroll puts it, and the extra length trails behind it as far as the track goes.
 */
export function barAt(page: PageHeights, scrollY: number, pull: number): Bar {
  const speed = Math.min(1, Math.abs(pull));
  const scrollMax = scrollMaxOf(page);
  const rest = restLength(page);
  const top = scrollMax ? clamp(scrollY / scrollMax, 0, 1) * (page.track - rest) : 0;
  const extra = rest * (FULL_STRETCH - 1) * speed;
  const start = pull > 0 ? Math.max(0, top - extra) : top;
  const end = pull < 0 ? Math.min(page.track, top + rest + extra) : top + rest;
  return { y: start, length: end - start, thickness: REST_THICKNESS + (FULL_THICKNESS - REST_THICKNESS) * speed };
}

/** How far the page scrolls when the bar is dragged this far. */
export function scrollForDrag(page: PageHeights, distance: number): number {
  const travel = page.track - restLength(page);
  return travel > 0 ? (distance * scrollMaxOf(page)) / travel : 0;
}

/** How far one press on the track scrolls. */
export const pageStep = ({ viewport }: PageHeights) => viewport * PAGE_SHARE;

/** The pull of a speed in px a second, down being positive. */
export const pullOf = (speed: number) => clamp(speed / FULL_SPEED, -1, 1);

export interface Spring {
  value: number;
  /** Per second. */
  velocity: number;
}

export const AT_REST: Spring = { value: 0, velocity: 0 };

/**
 * A critically damped spring some seconds later, on its way to `target`. It is the exact solution and not a
 * step towards it, so a dropped frame changes nothing.
 */
export function stepSpring({ value, velocity }: Spring, target: number, seconds: number): Spring {
  const away = value - target;
  const push = velocity + STIFFNESS * away;
  const decay = Math.exp(-STIFFNESS * seconds);
  return {
    value: target + (away + push * seconds) * decay,
    velocity: (velocity - STIFFNESS * push * seconds) * decay,
  };
}

/** Whether what is left of the way back to 0 is too little to see. */
export const isAtRest = ({ value, velocity }: Spring) => Math.abs(value) < 0.002 && Math.abs(velocity) < 0.02;
