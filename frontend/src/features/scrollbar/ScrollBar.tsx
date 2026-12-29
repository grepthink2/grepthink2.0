import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AT_REST,
  barAt,
  isAtRest,
  pageStep,
  pullOf,
  scrollForDrag,
  scrollMaxOf,
  stepSpring,
  type PageHeights,
} from './barShape';
import './ScrollBar.scss';

/** A frame's length in seconds, for the first one after a rest, which has none before it to count from. */
const ONE_FRAME = 1 / 60;

/** How long the track is held before it pages again, and then between pages, in ms. */
const REPEAT_AFTER = 400;
const REPEAT_EVERY = 100;

/** How long the bar stays once nothing needs it, in ms. */
const HIDE_AFTER = 1000;
/** How close to the window's right edge the mouse brings it back, in px. */
const NEAR = 32;
/** How long after a change of page a scroll is the page being put in its place, not the reader, in ms. */
const ARRIVING = 500;

/** Whether the mouse is near the right edge, and still in the window: a drag is followed past it. */
const isAtEdge = (x: number) => x >= window.innerWidth - NEAR && x < window.innerWidth;

/** Whether a dialog holds the page still. A script could scroll it all the same. */
const isLocked = () => getComputedStyle(document.body).overflowY === 'hidden';

/**
 * Draws the bar from the page's scrolling, and scrolls the page from the bar. Each scroll starts one frame loop,
 * which ends when the bar's shape is at rest again. Under reduced motion the shape never leaves rest.
 *
 * The bar shows (`data-shown`) while the page scrolls, while it is held and while the mouse is near it, and for
 * HIDE_AFTER more. `arrive` tells it that another page has opened.
 */
function drive(bar: HTMLElement) {
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let page: PageHeights = { viewport: 0, content: 0, track: 0 };
  let trackTop = 0;
  let spring = AT_REST;

  // Held within the page, since a browser may let it be pulled past its ends.
  const place = () => Math.min(scrollMaxOf(page), Math.max(0, window.scrollY));

  const draw = () => {
    const { y, length, thickness } = barAt(page, place(), spring.value);
    bar.style.setProperty('--gt-bar-y', y.toFixed(2));
    bar.style.setProperty('--gt-bar-length', length.toFixed(2));
    bar.style.setProperty('--gt-bar-thick', thickness.toFixed(2));
    bar.style.setProperty('--gt-bar-speed', Math.min(1, Math.abs(spring.value)).toFixed(3));
  };
  const measure = () => {
    const { clientHeight, scrollHeight } = document.documentElement;
    bar.hidden = false; // it has a box to measure only while it is drawn
    const { top, height } = bar.getBoundingClientRect();
    trackTop = top;
    page = { viewport: clientHeight, content: scrollHeight, track: height };
    bar.hidden = !scrollMaxOf(page);
    draw();
  };
  measure();

  let held: { pointer: number; scroll: number } | null = null;
  let near = false;
  let idle: ReturnType<typeof setTimeout> | undefined;

  const hide = () => {
    if (!held && !near) delete bar.dataset.shown;
  };
  /** Puts the bar away at once, whoever is using it. */
  const putAway = () => {
    letGo();
    near = false;
    clearTimeout(idle);
    hide();
  };
  const hideSoon = () => {
    clearTimeout(idle);
    idle = setTimeout(hide, HIDE_AFTER);
  };
  const show = () => {
    if ('shown' in bar.dataset || isLocked()) return;
    measure(); // a page can grow without its body growing, which nothing reports
    bar.dataset.shown = '';
  };

  let running = false;
  let frame = 0;
  let drawnAt = place();
  let before: number | null = null;

  const turn = (now: number) => {
    const at = place();
    const moved = at - drawnAt;
    const seconds = (before !== null && (now - before) / 1000) || ONE_FRAME;
    drawnAt = at;
    before = now;
    if (moved) bar.dataset.direction = moved > 0 ? 'down' : 'up';
    const pull = reduced?.matches ? 0 : pullOf(moved / seconds);
    spring = stepSpring(spring, pull, seconds);
    running = pull !== 0 || !isAtRest(spring);
    if (!running) {
      spring = AT_REST;
      before = null;
    }
    draw();
    if (running) frame = requestAnimationFrame(turn);
  };
  // A page opened part-way down is put in its place too.
  let arrivingUntil = performance.now() + ARRIVING;
  const arrive = () => {
    cancelAnimationFrame(frame);
    running = false;
    spring = AT_REST;
    before = null;
    drawnAt = place();
    arrivingUntil = performance.now() + ARRIVING;
    hide();
    draw();
  };
  const onScroll = () => {
    if (performance.now() < arrivingUntil) {
      drawnAt = place();
      draw();
      return;
    }
    show();
    hideSoon();
    if (running) return;
    running = true;
    frame = requestAnimationFrame(turn);
  };

  let pointer = 0;
  let repeat: ReturnType<typeof setTimeout> | undefined;

  const letGo = () => {
    held = null;
    delete bar.dataset.held;
    clearTimeout(repeat);
    hideSoon();
  };
  /** Scrolls the page to `top`, or puts the bar away if a dialog has locked it since. Says whether it scrolled. */
  const goTo = (top: number) => {
    if (isLocked()) {
      putAway();
      return false;
    }
    window.scrollTo({ top, behavior: 'instant' });
    return true;
  };

  // Pages towards the pointer for as long as the track is held, until the bar gets there.
  const pageOn = (way: 1 | -1, wait: number) => {
    const { y, length } = barAt(page, place(), 0);
    if (way > 0 ? pointer <= y + length : pointer >= y) return;
    if (!goTo(place() + way * pageStep(page))) return;
    repeat = setTimeout(pageOn, wait, way, REPEAT_EVERY);
  };
  const onPointerDown = (event: PointerEvent) => {
    // A press with Control is a right click on a Mac.
    if (event.button !== 0 || !event.isPrimary || event.ctrlKey) return;
    bar.setPointerCapture(event.pointerId);
    pointer = event.clientY - trackTop;
    const { y, length } = barAt(page, place(), spring.value);
    if (pointer < y) pageOn(-1, REPEAT_AFTER);
    else if (pointer > y + length) pageOn(1, REPEAT_AFTER);
    else {
      held = { pointer, scroll: place() };
      bar.dataset.held = '';
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    // Let go where the browser could not see it, as outside the window.
    if (held && !event.buttons) letGo();
    pointer = event.clientY - trackTop;
    if (held) goTo(held.scroll + scrollForDrag(page, pointer - held.pointer));
  };
  // Anywhere on the page: a hidden bar takes no pointer of its own.
  const onAnyMove = (event: PointerEvent) => {
    const isNear = event.pointerType !== 'touch' && isAtEdge(event.clientX) && !isLocked();
    if (isNear === near) return;
    near = isNear;
    if (near) show();
    else hideSoon();
  };
  const onLeaveWindow = () => {
    if (!near) return;
    near = false;
    hideSoon();
  };
  // Pressing a scrollbar neither selects the page's text nor takes the focus from where it is.
  const onMouseDown = (event: MouseEvent) => event.preventDefault();

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure);
  window.addEventListener('pointermove', onAnyMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeaveWindow);
  const observer = globalThis.ResizeObserver && new ResizeObserver(measure);
  observer?.observe(document.body);
  // A dialog locks the page in body's own style (scrollLock.ts, and the hand-built modals).
  const locks = new MutationObserver(() => {
    if ('shown' in bar.dataset && isLocked()) putAway();
  });
  locks.observe(document.body, { attributeFilter: ['style'] });
  observer?.observe(bar); // its track is shorter under the preview's banner
  // These go with the element.
  bar.addEventListener('pointerdown', onPointerDown);
  bar.addEventListener('pointermove', onPointerMove);
  bar.addEventListener('pointerup', letGo);
  bar.addEventListener('pointercancel', letGo);
  bar.addEventListener('lostpointercapture', letGo);
  bar.addEventListener('mousedown', onMouseDown);
  const stop = () => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', measure);
    window.removeEventListener('pointermove', onAnyMove);
    document.documentElement.removeEventListener('pointerleave', onLeaveWindow);
    observer?.disconnect();
    locks.disconnect();
    bar.removeEventListener('pointerdown', onPointerDown);
    bar.removeEventListener('pointermove', onPointerMove);
    bar.removeEventListener('pointerup', letGo);
    bar.removeEventListener('pointercancel', letGo);
    bar.removeEventListener('lostpointercapture', letGo);
    bar.removeEventListener('mousedown', onMouseDown);
    cancelAnimationFrame(frame);
    letGo();
    clearTimeout(idle);
    delete bar.dataset.shown;
  };
  return { arrive, stop };
}

/** A banana slug's head and its two eye stalks, tucked under one end of the bar until that end leads. */
function SlugHead({ end }: { end: 'top' | 'bottom' }) {
  return (
    <span className={`page-slug-end page-slug-end--${end}`}>
      <span className="page-slug">
        <span className="page-slug__lead">
          <span className="page-slug__head" />
          <span className="page-slug__stalk">
            <i className="page-slug__stem" />
            <i className="page-slug__eye" />
          </span>
          <span className="page-slug__stalk page-slug__stalk--r">
            <i className="page-slug__stem" />
            <i className="page-slug__eye" />
          </span>
        </span>
      </span>
    </span>
  );
}

/**
 * The page's own scrollbar, in place of the browser's (PageScrollBar.tsx). It is out of sight until it is needed. Its place follows the scroll with
 * no easing; its length and thickness follow the speed, on a spring. It drags, and its track pages. Wheel, touch
 * and keyboard scrolling stay the browser's, so it takes no focus and is hidden from assistive technology.
 *
 * On its root, for what is drawn on it: `--gt-bar-speed` (0 to 1), `data-direction` (`down` or `up`, the last
 * way it went), `data-shown` while it is in sight and `data-held` while it is dragged. `.page-scrollbar__head` is at the end that leads, and
 * holds a slug's head for each end of the bar: the one at the leading end comes out as the bar moves.
 */
export default function ScrollBar() {
  const { pathname } = useLocation();
  const root = useRef<HTMLDivElement>(null);

  const driver = useRef<ReturnType<typeof drive> | null>(null);
  const drawnFor = useRef(pathname);

  useLayoutEffect(() => {
    if (!root.current) return;
    const driving = drive(root.current);
    driver.current = driving;
    return driving.stop;
  }, []);
  useLayoutEffect(() => {
    if (drawnFor.current === pathname) return;
    drawnFor.current = pathname;
    driver.current?.arrive();
  }, [pathname]);

  return (
    <div ref={root} className="page-scrollbar" data-direction="down" aria-hidden="true">
      <div className="page-scrollbar__thumb">
        <span className="page-scrollbar__body" />
        <span className="page-scrollbar__head">
          <SlugHead end="top" />
          <SlugHead end="bottom" />
        </span>
      </div>
    </div>
  );
}
