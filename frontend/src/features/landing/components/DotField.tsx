import { useLayoutEffect, useRef, type RefObject } from 'react';
import { SECTION_IDS } from '../landing.config';
import { createDotField, type PillBox } from '../scroll/dotField';
import './DotField.scss';

/**
 * How much of the gather the reader's scrolling has done: all of it a little under half a window down, which is
 * before the hero's cards swap.
 */
const gathered = () => Math.min(1, Math.max(0, window.scrollY / Math.min(480, Math.max(240, window.innerHeight * 0.45))));

/** The header's custom properties, which DotField.scss draws it from. The first three change at each frame. */
const PARTS = ['rest', 'bar', 'fill', 'y', 'logo-x', 'nav-x', 'wide', 'tall', 'thin'] as const;

/** How much thinner than the pill the bar draws in to, so that the dots land around what is left of it, in px. */
const STRIP_INSET = 12;

/**
 * Gathers the dots into the header's pill as the reader scrolls, gives them back on the way up, and draws the
 * header at every frame between: the bar's ground clears as it becomes the pill's shape, and the pill's own comes
 * in as the dots land in it. The ground under the dots goes white as they leave. `data-drawn` on the
 * header takes it from its own morph (DotField.scss) until this stops.
 */
function drive(canvas: HTMLCanvasElement, header: HTMLElement) {
  const inner = header.querySelector<HTMLElement>('.landing-header__inner')!;
  const nav = header.querySelector<HTMLElement>('.landing-header__nav')!;
  const set = (part: (typeof PARTS)[number], value: number | string) =>
    header.style.setProperty(`--gt-pill-${part}`, String(value));

  const ground = canvas.parentElement;
  header.dataset.drawn = '';

  /** Where the pill is, and how far from its place in the pill each part of the header stands in the bar. */
  const measure = (): PillBox => {
    // Of the header, so that the float is not in it.
    const page = header.getBoundingClientRect();
    const box = inner.getBoundingClientRect();
    const pill = { x: box.left - page.left, y: box.top - page.top, width: box.width, height: box.height };
    const own = getComputedStyle(inner);
    const bar = getComputedStyle(inner, '::before');
    const height = 2 * parseFloat(bar.paddingTop) + Math.max(parseFloat(bar.minHeight), nav.offsetHeight);
    const edge = Math.max(0, (page.width - parseFloat(bar.maxWidth)) / 2) + parseFloat(bar.paddingLeft);
    set('y', `${height / 2 - pill.y - pill.height / 2}px`);
    set('logo-x', `${edge - pill.x - parseFloat(own.paddingLeft)}px`);
    set('nav-x', `${page.width - edge - pill.x - pill.width + parseFloat(own.paddingRight)}px`);
    // Wide enough for the round ends to be past the window's edges.
    set('wide', page.width / (pill.width - pill.height));
    set('tall', height / pill.height);
    set('thin', (pill.height - STRIP_INSET) / pill.height);
    return pill;
  };

  let share = gathered();
  const field = createDotField(canvas, {
    pill: measure(),
    gathered: share,
    onFrame: (morph, fill, settled, done) => {
      set('rest', 1 - morph);
      // The bar's ground clears as it takes the pill's shape, slowly at first: the pill starts empty.
      set('bar', Math.sqrt(1 - morph));
      set('fill', fill);
      header.toggleAttribute('data-floating', settled);
      ground?.style.setProperty('--gt-ground-shade', String(1 - done));
    },
  });

  /** Takes the pill back from wherever its float has it, which would otherwise be a jump. */
  const land = () => {
    const { transform } = getComputedStyle(header);
    if (transform === 'none') return;
    header.animate([{ transform }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  };
  const onScroll = () => {
    const next = gathered();
    if (next === share) return;
    if (share === 1) land();
    share = next;
    // The hero is on screen again, whether or not its observer has said so yet.
    if (share < 1) field.setVisible(true);
    field.gather(share);
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  const sizes =
    globalThis.ResizeObserver &&
    new ResizeObserver(() => {
      field.resize(measure());
      // A window of another height is another way down the gather.
      onScroll();
    });
  sizes?.observe(header);
  sizes?.observe(canvas);
  const sight =
    globalThis.IntersectionObserver &&
    new IntersectionObserver((entries) => field.setVisible(share < 1 || entries.at(-1)!.isIntersecting));
  const hero = document.getElementById(SECTION_IDS.top);
  if (hero) sight?.observe(hero);

  return () => {
    window.removeEventListener('scroll', onScroll);
    sizes?.disconnect();
    sight?.disconnect();
    field.destroy();
    delete header.dataset.drawn;
    delete header.dataset.floating;
    ground?.style.removeProperty('--gt-ground-shade');
    for (const part of PARTS) header.style.removeProperty(`--gt-pill-${part}`);
  };
}

/**
 * The hero's dots, drawn on a canvas behind the page so that they can become the header's pill. The landing page
 * mounts it only where there is room and motion is allowed; elsewhere the dots are CSS and the header morphs by
 * itself, as it does here until this is mounted.
 */
export default function DotField({ header }: { header: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(
    () => (canvas.current && header.current ? drive(canvas.current, header.current) : undefined),
    [header],
  );

  return <canvas ref={canvas} className="landing-dots" />;
}
