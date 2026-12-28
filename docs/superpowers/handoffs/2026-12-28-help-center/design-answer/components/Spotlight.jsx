import React from 'react';

const RING = 4;            // from the control to the ring's outer edge, px
const EDGE = 4;            // the ring never comes closer than this to the stage's edge
const TAG_ROOM = 34;       // what the tag needs above or below the ring
const tagWidth = (tag) => tag.length * 7.2 + 20; // about, and never less: only to see whether it fits beside the ring

/** The control's box and corner inside `world`, from a CSS selector or a function given the world element. */
function find(target, world) {
  const base = world.getBoundingClientRect();
  if (typeof target === 'function') {
    const r = target(world);
    return r && { left: r.left - base.left, top: r.top - base.top, width: r.width, height: r.height, radius: r.radius ?? 7 };
  }
  const el = world.querySelector(target);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left - base.left, top: r.top - base.top, width: r.width, height: r.height, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 4 };
}

/**
 * The veil: four strips round the control. One sheet with a hole cut in it would do, but Chromium lets a backdrop filter
 * through the hole of a clip-path. The strips meet under the ring, at the depth its corners curve in to.
 */
function strips(w, h, b) {
  const inset = Math.min(b.radius, b.width / 2, b.height / 2) * 0.3;
  const x1 = Math.round(b.left + inset); const x2 = Math.round(b.left + b.width - inset);
  const y1 = Math.round(b.top + inset); const y2 = Math.round(b.top + b.height - inset);
  return [
    { left: 0, top: 0, width: w, height: y1 }, { left: 0, top: y2, width: w, height: h - y2 },
    { left: 0, top: y1, width: x1, height: y2 - y1 }, { left: x2, top: y1, width: w - x2, height: y2 - y1 },
  ];
}

/**
 * Spotlight — the mark on the one control a scene is about. It takes the colour out of everything else (the
 * veil), and puts an ink ring with a one- or two-word tag round the control, which keeps its colour.
 *
 * It measures the control, so it goes on anything the kit draws: a button, a row, a slider's thumb. It sits in the
 * same box as the scene's contents and is drawn over them. Scene renders it; use it alone only in another picture
 * of the interface.
 */
export function Spotlight({ target, tag, side = 'auto', align = 'start', still = false }) {
  const ref = React.useRef(null);
  const [mark, setMark] = React.useState(null);
  const latest = React.useRef(target);
  latest.current = target;

  React.useLayoutEffect(() => {
    const world = ref.current?.parentElement;
    if (!world) return undefined;
    const measure = () => {
      const at = find(latest.current, world);
      const w = world.clientWidth; const h = world.clientHeight;
      if (!at || !w || !h) return;
      const left = Math.max(EDGE, at.left - RING); const top = Math.max(EDGE, at.top - RING);
      const right = Math.min(w - EDGE, at.left + at.width + RING); const bottom = Math.min(h - EDGE, at.top + at.height + RING);
      const box = { left, top, width: right - left, height: bottom - top, radius: at.radius + RING };
      setMark((old) => {
        const next = { w, h, box };
        return old && JSON.stringify(old) === JSON.stringify(next) ? old : next;
      });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(world);
    Array.from(world.children).forEach((child) => watch.observe(child));
    let live = true;
    document.fonts?.ready.then(() => { if (live) measure(); });
    return () => { live = false; watch.disconnect(); };
  }, []);

  const b = mark?.box;
  // Beside the control where there is room for it: there it covers nothing. Otherwise above, or below.
  const beside = side === 'beside' && b && tag && mark.w - b.left - b.width >= tagWidth(tag);
  const above = side === 'top' || (side !== 'bottom' && b && b.top >= TAG_ROOM);
  const at = beside ? 'beside' : `${above ? 'top' : 'bottom'} gt-spotlight__tag--${align}`;
  return (
    <div ref={ref} className={`gt-spotlight${still ? ' gt-spotlight--still' : ''}`} aria-hidden="true">
      {b ? (
        <>
          {strips(mark.w, mark.h, b).map((s, i) => <div key={i} className="gt-spotlight__veil" style={s} />)}
          <div className="gt-spotlight__ring" style={{ left: b.left, top: b.top, width: b.width, height: b.height, borderRadius: b.radius }}>
            {tag ? <span className={`gt-spotlight__tag gt-spotlight__tag--${at}`}>{tag}</span> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
