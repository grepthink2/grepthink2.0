import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import './Spotlight.scss';

/** A box in the window's coordinates, as getBoundingClientRect gives one, with an optional corner radius. */
export interface SpotlightBox { left: number; top: number; width: number; height: number; radius?: number }

export interface SpotlightProps {
  /**
   * The control: a CSS selector inside the scene, or a function that is given the scene's element and returns a box,
   * for something with no element of its own (a slider's thumb).
   */
  target: string | ((world: HTMLElement) => SpotlightBox | null);
  /** One or two words: what the hand does. "Press", "Type here", "Drag". Left out, only the ring shows. */
  tag?: string;
  /**
   * Where the tag stands. 'auto' is above the ring, or below it when there is no room. 'beside' is to its right, where a
   * tag covers least, and falls back to 'auto' when the stage is too narrow for it. @default 'auto'
   */
  side?: 'auto' | 'beside' | 'top' | 'bottom';
  /** Which end of the ring the tag lines up with, above or below it. @default 'start' */
  align?: 'start' | 'end';
  /** Already there: it does not arrive. For a gallery, or a picture that is not a step. @default false */
  still?: boolean;
}

/** The ring's box inside the world, and the world's size, in px. */
interface Mark { left: number; top: number; width: number; height: number; radius: number; worldWidth: number; worldHeight: number }

const RING = 4; // from the control to the ring's outer edge, px
const EDGE = 4; // the ring never comes closer than this to the stage's edge
const TAG_ROOM = 34; // what the tag needs above or below the ring
const SQUARE_RADIUS = 4; // for a control with square corners, so that the ring is still round
const BOX_RADIUS = 7; // for a box that names none: the kit's --gt-radius-sm

/** The room the tag needs beside the ring: about its width, with something to spare for wide letters, and its gap. */
const besideRoom = (tag: string) => tag.length * 7.2 + 32;

/** The control's box in the window, from a CSS selector or a function given the world element. */
function find(target: SpotlightProps['target'], world: HTMLElement): SpotlightBox | null {
  if (typeof target === 'function') return target(world);
  const el = world.querySelector(target);
  if (!el) return null;
  const { left, top, width, height } = el.getBoundingClientRect();
  return { left, top, width, height, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || SQUARE_RADIUS };
}

/** The ring round the control, held inside the world. None when the control is not there or out of the frame. */
function markFor(target: SpotlightProps['target'], world: HTMLElement): Mark | null {
  const at = find(target, world);
  if (!at) return null;
  const base = world.getBoundingClientRect();
  const worldWidth = world.clientWidth;
  const worldHeight = world.clientHeight;
  const left = Math.max(EDGE, at.left - base.left - RING);
  const top = Math.max(EDGE, at.top - base.top - RING);
  const width = Math.min(worldWidth - EDGE, at.left - base.left + at.width + RING) - left;
  const height = Math.min(worldHeight - EDGE, at.top - base.top + at.height + RING) - top;
  // Not `<= 0`: a function's box can hold a NaN, which equals nothing, itself included, and would be set for ever.
  if (!(width > 0 && height > 0)) return null;
  return { left, top, width, height, radius: (at.radius ?? BOX_RADIUS) + RING, worldWidth, worldHeight };
}

const same = (a: Mark | null, b: Mark | null) =>
  a === b || (a !== null && b !== null && (Object.keys(a) as (keyof Mark)[]).every((key) => a[key] === b[key]));

/**
 * The veil: four strips round the control. One sheet with a hole cut in it would do, but Chromium lets a backdrop filter
 * through the hole of a clip-path. The strips meet under the ring, at the depth its corners curve in to.
 */
function strips({ left, top, width, height, radius, worldWidth, worldHeight }: Mark) {
  const inset = Math.min(radius, width / 2, height / 2) * 0.3;
  const x1 = Math.round(left + inset);
  const x2 = Math.round(left + width - inset);
  const y1 = Math.round(top + inset);
  const y2 = Math.round(top + height - inset);
  return [
    { left: 0, top: 0, width: worldWidth, height: y1 },
    { left: 0, top: y2, width: worldWidth, height: worldHeight - y2 },
    { left: 0, top: y1, width: x1, height: y2 - y1 },
    { left: x2, top: y1, width: worldWidth - x2, height: y2 - y1 },
  ];
}

/** Which of the tag's classes place it: beside the control where there is room, as it covers nothing there. */
function tagPlace(mark: Mark, tag: string, side: SpotlightProps['side'], align: SpotlightProps['align']) {
  if (side === 'beside' && mark.worldWidth - mark.left - mark.width >= besideRoom(tag)) return 'gt-spotlight__tag--beside';
  const above = side === 'top' || (side !== 'bottom' && mark.top >= TAG_ROOM);
  return `gt-spotlight__tag--${above ? 'top' : 'bottom'} gt-spotlight__tag--${align}`;
}

/**
 * The mark on the one control a scene is about. It takes the colour out of everything else (the veil), and puts an ink
 * ring with a one- or two-word tag round the control, which keeps its colour.
 *
 * It measures the control, so it goes on anything the kit draws: a button, a row, a slider's thumb. It sits in the same
 * box as the scene's contents and is drawn over them. Scene renders it; use it alone only in another picture of the
 * interface.
 */
export function Spotlight({ target, tag, side = 'auto', align = 'start', still = false }: SpotlightProps) {
  const root = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<Mark | null>(null);

  const measure = useEffectEvent(() => {
    const world = root.current?.parentElement;
    if (!world) return;
    const next = markFor(target, world);
    setMark((old) => (same(old, next) ? old : next));
  });

  // After every render, which Scene's own render brings: the target, or the contents, can have changed. The same box
  // sets nothing.
  useLayoutEffect(() => {
    measure();
  });

  // And when the size changes, or the fonts arrive, without one.
  useLayoutEffect(() => {
    const world = root.current?.parentElement;
    if (!world) return undefined;
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) measure();
    });
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure());
    for (const el of [world, ...world.children]) watch?.observe(el);
    return () => {
      live = false;
      watch?.disconnect();
    };
  }, []);

  return (
    <div ref={root} className={`gt-spotlight${still ? ' gt-spotlight--still' : ''}`} aria-hidden="true">
      {mark && (
        <>
          {strips(mark).map((strip, i) => <div key={i} className="gt-spotlight__veil" style={strip} />)}
          <div
            className="gt-spotlight__ring"
            style={{ left: mark.left, top: mark.top, width: mark.width, height: mark.height, borderRadius: mark.radius }}
          >
            {tag && <span className={`gt-spotlight__tag ${tagPlace(mark, tag, side, align)}`}>{tag}</span>}
          </div>
        </>
      )}
    </div>
  );
}
