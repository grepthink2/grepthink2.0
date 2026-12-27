/** The pill the dots become, in px from the canvas's top left corner. */
export interface PillBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DotFieldOptions {
  pill: PillBox;
  /** How far gathered it starts, from the grid (0) to the pill (1), for a page that opens part-way down. Nothing plays. */
  gathered: number;
  /**
   * Where the header is, at each frame: `morph` from the bar (0) to the pill's shape (1), `fill` from an empty
   * pill (0) to its own surface (1), rising as the dots land in it, `settled` once the pill is done and nothing
   * moves, and `share`, how much of the whole gather is done.
   */
  onFrame: (morph: number, fill: number, settled: boolean, share: number) => void;
}

/** The whole gather, in ms: its clock runs from 0, the grid, to this, the pill, and back, as far as it is asked. */
const GATHERED = 720;
/** Within it: the bar's morph, one dot's trip, and how long the last dot waits (twice this). */
const MORPH = 380;
const TRIP = 400;
const WAIT = 120;
/** The pill's surface comes in from when the first dots land in it. */
const FILL_FROM = 230;
/** How dark that surface is, and so how dark a landed dot: rgba(12, 31, 24, .82), the page's $mkt-dark-translucent. */
const SURFACE = 0.82;

/** The grid the page draws in CSS until the canvas is there (LandingPage.scss). */
const PITCH = 24;
const DOT = 1.4;

/** How near the pill a dot starts to grow and darken, in px. */
const REACH = 68;
/** Dots are painted in this many steps from the grid's ink to the pill's, one path for each. */
const INKS = 20;
/** Numbers kept for each dot: its place, the way to the pill, its share of the lane, and its wait. */
const STRIDE = 6;

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** `--gt-ease-glide`, cubic-bezier(.4, 0, .2, 1): finds the curve's parameter for a time, then its height there. */
function glide(time: number): number {
  if (time <= 0 || time >= 1) return clamp(time);
  let low = 0;
  let high = 1;
  for (let i = 0; i < 14; i++) {
    const t = (low + high) / 2;
    if (t * (1.2 + t * (1.6 * t - 1.8)) < time) low = t;
    else high = t;
  }
  return smooth((low + high) / 2);
}

/**
 * Where each dot starts and where it goes. The grid's rows become the pill's bands, several rows to a band, and
 * each column spreads into that many lanes as it lands, so the dots are about as far apart across as down. A band
 * near an edge is shorter, for the round ends. The dots nearest the top and the middle leave first.
 */
function layOut(width: number, height: number, pill: PillBox) {
  const cols = Math.max(1, Math.floor((width + PITCH / 2) / PITCH));
  const rows = Math.max(1, Math.floor((height + PITCH / 2) / PITCH));
  const lanes = Math.max(1, Math.round(Math.sqrt((rows * pill.width) / (cols * pill.height))));
  const bands = Math.ceil(rows / lanes);
  // One band can come up short of rows. It is the middle one, so both edges stay dense.
  const middle = Math.floor(bands / 2);
  const missing = bands * lanes - rows;
  const bandHeight = pill.height / bands;
  const half = pill.height / 2;
  const dots = new Float32Array(cols * rows * STRIDE);
  let k = 0;
  for (let row = 0; row < rows; row++) {
    const y = (row + 0.5) * PITCH;
    const slot = row < (middle + 1) * lanes - missing ? row : row + missing;
    const band = Math.floor(slot / lanes);
    const across = band === middle ? lanes - missing : lanes;
    const down = (band + 0.5) * bandHeight - half;
    const inset = half - Math.sqrt(Math.max(0, half ** 2 - down ** 2));
    const length = pill.width - 2 * inset;
    for (let col = 0; col < cols; col++) {
      const x = (col + 0.5) * PITCH;
      const along = (col + 0.5) / cols;
      dots[k++] = x;
      dots[k++] = y;
      dots[k++] = pill.x + inset + along * length - x;
      dots[k++] = pill.y + half + down - y;
      dots[k++] = ((((slot % lanes) + 0.5) / across - 0.5) * length) / cols;
      dots[k++] = WAIT * ((2 * along - 1) ** 2 + row / rows);
    }
  }
  // Wide enough to cover the gap to the next dot on the slant.
  const packed = Math.max(DOT, Math.hypot(bandHeight, pill.width / (cols * lanes)) * 0.53);
  return { dots, packed };
}

/**
 * The hero's dots on a canvas as large as the window, which gather into the header's pill and go back. It owns the
 * bitmap and the clock. What starts it, and the header, are its caller's.
 *
 * One clock runs towards the share of the gather that was asked for last, at its own speed at most: a reader who
 * scrolls slowly moves the dots by hand, and one who jumps sees the gather play. Turning round part-way needs
 * nothing rebuilt. Where it was asked to be, no frame is asked for. While the tab is hidden, or
 * `setVisible(false)` holds, it goes straight there. The canvas needs a size from CSS.
 */
export function createDotField(canvas: HTMLCanvasElement, { pill, gathered, onFrame }: DotFieldOptions) {
  const ctx = canvas.getContext('2d');
  let goal = clamp(gathered) * GATHERED;
  let time = goal;
  let before = 0;
  let frame = 0;
  let visible = true;
  let size = { width: 0, height: 0 };
  let shape = '';
  let dots = new Float32Array(0);
  let packed = DOT;

  // From the grid's ink, rgba(33, 43, 54, .18), to the pill's surface.
  const inks = Array.from({ length: INKS + 1 }, (_, i) => {
    const t = i / INKS;
    return `rgba(${33 - 21 * t}, ${43 - 12 * t}, ${54 - 30 * t}, ${Number((0.18 + (SURFACE - 0.18) * t).toFixed(3))})`;
  });

  const draw = () => {
    const fill = smooth(clamp((time - FILL_FROM) / (GATHERED - FILL_FROM)));
    onFrame(glide(time / MORPH), fill, time === GATHERED, time / GATHERED);
    if (!ctx) return;
    ctx.clearRect(0, 0, size.width, size.height);
    if (time === GATHERED) return;
    const paths = inks.map(() => new Path2D());
    for (let k = 0; k < dots.length; k += STRIDE) {
      const trip = smooth(clamp((time - dots[k + 5]) / TRIP));
      // It lifts first and turns inward on the way, and leaves its column only as it lands.
      const rise = dots[k + 3];
      const near = smooth(clamp(1 - Math.abs(rise * (1 - trip)) / REACH));
      const landing = near * smooth(clamp((trip - 0.6) / 0.4));
      const x = dots[k] + dots[k + 2] * trip * (0.55 + 0.45 * trip) + dots[k + 4] * landing;
      const y = dots[k + 1] + rise * trip;
      const ink = 0.23 * smooth(clamp((trip - 0.36) / 0.64)) + 0.77 * landing;
      const r = DOT + (packed - DOT) * ink;
      const path = paths[Math.round(ink * INKS)];
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, Math.PI * 2);
    }
    // The surface is drawn over the dots. They thin out as it comes in, by as much as keeps the two together as
    // dark as the surface alone, so the pill the dots have made never gets darker or lighter as it takes over.
    ctx.globalAlpha = (1 - (1 - SURFACE) / (1 - SURFACE * fill)) / SURFACE;
    paths.forEach((path, i) => {
      ctx.fillStyle = inks[i];
      ctx.fill(path);
    });
  };

  const turn = (now: number) => {
    frame = 0;
    // A frame's time can be a little before the moment that asked for it.
    const passed = Math.max(0, now - before);
    before = now;
    time = goal > time ? Math.min(goal, time + passed) : Math.max(goal, time - passed);
    draw();
    if (time !== goal) frame = requestAnimationFrame(turn);
  };

  /** Plays towards the end asked for, or goes straight there when nobody would see it play. */
  const play = () => {
    if (time !== goal && ctx && visible && !document.hidden) {
      if (frame) return;
      before = performance.now();
      frame = requestAnimationFrame(turn);
      return;
    }
    cancelAnimationFrame(frame);
    frame = 0;
    if (time === goal) return;
    time = goal;
    draw();
  };

  /** Fits the bitmap to the canvas and the screen, and the dots to both and to the pill. */
  const resize = (next: PillBox) => {
    const { clientWidth: width, clientHeight: height } = canvas;
    const ratio = window.devicePixelRatio || 1;
    const now = [width, height, ratio, next.x, next.y, next.width, next.height].join();
    if (now === shape) return;
    shape = now;
    size = { width, height };
    pill = next;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
    ({ dots, packed } = layOut(width, height, pill));
    draw();
  };
  const redraw = () => {
    shape = '';
    resize(pill);
  };

  // A window dragged to another screen keeps its size and changes its density. Each query asks about one density.
  let density: MediaQueryList | undefined;
  const watchDensity = () => {
    density?.removeEventListener('change', onDensity);
    density = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    density.addEventListener('change', onDensity);
  };
  function onDensity() {
    resize(pill);
    watchDensity();
  }

  watchDensity();
  canvas.addEventListener('contextrestored', redraw);
  document.addEventListener('visibilitychange', play);
  resize(pill);

  return {
    /** Gathers this share of the way into the pill: 0 gives every dot back, and 1 is the pill. */
    gather(share: number) {
      goal = clamp(share) * GATHERED;
      play();
    },
    /** Call it when the canvas or the pill may have changed size or place. */
    resize,
    /** Whether the dots are on screen, which a canvas behind the page cannot tell. */
    setVisible(on: boolean) {
      visible = on;
      play();
    },
    destroy() {
      cancelAnimationFrame(frame);
      density?.removeEventListener('change', onDensity);
      canvas.removeEventListener('contextrestored', redraw);
      document.removeEventListener('visibilitychange', play);
    },
  };
}
