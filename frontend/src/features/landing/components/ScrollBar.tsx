import { useLayoutEffect, useRef } from 'react';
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
} from '../scroll/barShape';
import { useMediaQuery } from '../scroll/useMediaQuery';
import './ScrollBar.scss';

/** On `<html>` while this bar is there (ScrollBar.scss). */
const STAND_IN = 'landing-own-scrollbar';
const ROOM = '--gt-bar-room';

/** A frame's length in seconds, for the first one after a rest, which has none before it to count from. */
const ONE_FRAME = 1 / 60;

/** How long the track is held before it pages again, and then between pages, in ms. */
const REPEAT_AFTER = 400;
const REPEAT_EVERY = 100;

/** On `<html>` as well, where the browser's bar overlays the page and so takes no room. */
const OVERLAID = 'landing-own-scrollbar--overlaid';

/**
 * Has the browser make the page's scrollbar again. WebKit reads a scroller's `::-webkit-scrollbar` rules when it
 * makes the bar and not when they change, so a class added later hides nothing in Safari until then. Nothing is
 * painted in between.
 */
function remakeBrowserBar(html: HTMLElement) {
  const { overflow } = html.style;
  html.style.overflow = 'hidden';
  void html.offsetHeight;
  html.style.overflow = overflow;
}

/** Makes the browser's own bar invisible and keeps the room it was taking, which is none for one that overlays the page. */
function hideBrowserBar() {
  const html = document.documentElement;
  const room = window.innerWidth - html.clientWidth;
  html.style.setProperty(ROOM, `${room}px`);
  html.classList.add(STAND_IN);
  html.classList.toggle(OVERLAID, room === 0);
  remakeBrowserBar(html);
  return () => {
    html.classList.remove(STAND_IN, OVERLAID);
    html.style.removeProperty(ROOM);
    remakeBrowserBar(html);
  };
}

/**
 * Draws the bar from the page's scrolling, and scrolls the page from the bar. Each scroll starts one frame loop,
 * which ends when the bar's shape is at rest again. With `still`, the shape never leaves rest.
 */
function drive(bar: HTMLElement, still: boolean) {
  let page: PageHeights = { viewport: 0, content: 0 };
  let spring = AT_REST;

  // Held within the page, since a browser may let it be pulled past its ends.
  const place = () => Math.min(scrollMaxOf(page), Math.max(0, window.scrollY));
  const goTo = (top: number) => window.scrollTo({ top, behavior: 'instant' });

  const draw = () => {
    const { y, length, thickness } = barAt(page, place(), spring.value);
    bar.style.setProperty('--gt-bar-y', y.toFixed(2));
    bar.style.setProperty('--gt-bar-length', length.toFixed(2));
    bar.style.setProperty('--gt-bar-thick', thickness.toFixed(2));
    bar.style.setProperty('--gt-bar-speed', Math.min(1, Math.abs(spring.value)).toFixed(3));
  };
  const measure = () => {
    const { clientHeight, scrollHeight } = document.documentElement;
    page = { viewport: clientHeight, content: scrollHeight };
    bar.hidden = !scrollMaxOf(page);
    draw();
  };
  measure();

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
    const pull = still ? 0 : pullOf(moved / seconds);
    spring = stepSpring(spring, pull, seconds);
    running = pull !== 0 || !isAtRest(spring);
    if (!running) {
      spring = AT_REST;
      before = null;
    }
    draw();
    if (running) frame = requestAnimationFrame(turn);
  };
  const onScroll = () => {
    if (running) return;
    running = true;
    frame = requestAnimationFrame(turn);
  };

  let held: { pointer: number; scroll: number } | null = null;
  let pointer = 0;
  let repeat: ReturnType<typeof setTimeout> | undefined;

  // Pages towards the pointer for as long as the track is held, until the bar gets there.
  const pageOn = (way: 1 | -1, wait: number) => {
    const { y, length } = barAt(page, place(), 0);
    if (way > 0 ? pointer <= y + length : pointer >= y) return;
    goTo(place() + way * pageStep(page));
    repeat = setTimeout(pageOn, wait, way, REPEAT_EVERY);
  };
  const onPointerDown = (event: PointerEvent) => {
    // A press with Control is a right click on a Mac.
    if (event.button !== 0 || !event.isPrimary || event.ctrlKey) return;
    bar.setPointerCapture(event.pointerId);
    pointer = event.clientY;
    const { y, length } = barAt(page, place(), spring.value);
    if (pointer < y) pageOn(-1, REPEAT_AFTER);
    else if (pointer > y + length) pageOn(1, REPEAT_AFTER);
    else {
      held = { pointer, scroll: place() };
      bar.dataset.held = '';
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    pointer = event.clientY;
    if (held) goTo(held.scroll + scrollForDrag(page, pointer - held.pointer));
  };
  const letGo = () => {
    held = null;
    delete bar.dataset.held;
    clearTimeout(repeat);
  };
  // Pressing a scrollbar neither selects the page's text nor takes the focus from where it is.
  const onMouseDown = (event: MouseEvent) => event.preventDefault();

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure);
  const observer = globalThis.ResizeObserver && new ResizeObserver(measure);
  observer?.observe(document.body);
  // These go with the element.
  bar.addEventListener('pointerdown', onPointerDown);
  bar.addEventListener('pointermove', onPointerMove);
  bar.addEventListener('pointerup', letGo);
  bar.addEventListener('pointercancel', letGo);
  bar.addEventListener('lostpointercapture', letGo);
  bar.addEventListener('mousedown', onMouseDown);
  return () => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', measure);
    observer?.disconnect();
    bar.removeEventListener('pointerdown', onPointerDown);
    bar.removeEventListener('pointermove', onPointerMove);
    bar.removeEventListener('pointerup', letGo);
    bar.removeEventListener('pointercancel', letGo);
    bar.removeEventListener('lostpointercapture', letGo);
    bar.removeEventListener('mousedown', onMouseDown);
    cancelAnimationFrame(frame);
    letGo();
  };
}

/** A banana slug's head and its two eye stalks, tucked under one end of the bar until that end leads. */
function SlugHead({ end }: { end: 'top' | 'bottom' }) {
  return (
    <span className={`landing-slug-end landing-slug-end--${end}`}>
      <span className="landing-slug">
        <span className="landing-slug__lead">
          <span className="landing-slug__head" />
          <span className="landing-slug__stalk">
            <i className="landing-slug__stem" />
            <i className="landing-slug__eye" />
          </span>
          <span className="landing-slug__stalk landing-slug__stalk--r">
            <i className="landing-slug__stem" />
            <i className="landing-slug__eye" />
          </span>
        </span>
      </span>
    </span>
  );
}

/**
 * The landing page's scrollbar, in place of the browser's while it is mounted. Its place follows the scroll with
 * no easing; its length and thickness follow the speed, on a spring. It drags, and its track pages. Wheel, touch
 * and keyboard scrolling stay the browser's, so it takes no focus and is hidden from assistive technology.
 *
 * On its root, for what is drawn on it: `--gt-bar-speed` (0 to 1), `data-direction` (`down` or `up`, the last
 * way it went) and `data-held` while it is dragged. `.landing-scrollbar__head` is at the end that leads, and
 * holds a slug's head for each end of the bar: the one at the leading end comes out as the bar moves.
 */
export default function ScrollBar() {
  const root = useRef<HTMLDivElement>(null);
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');

  useLayoutEffect(hideBrowserBar, []);
  useLayoutEffect(() => (root.current ? drive(root.current, still) : undefined), [still]);

  return (
    <div ref={root} className="landing-scrollbar" data-direction="down" aria-hidden="true">
      <div className="landing-scrollbar__thumb">
        <span className="landing-scrollbar__body" />
        <span className="landing-scrollbar__head">
          <SlugHead end="top" />
          <SlugHead end="bottom" />
        </span>
      </div>
    </div>
  );
}
