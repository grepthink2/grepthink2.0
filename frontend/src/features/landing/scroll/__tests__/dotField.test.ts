import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from '../../__tests__/stubCanvas';
import { stubMedia } from '../../__tests__/stubMedia';
import { createDotField } from '../dotField';

const FRAME = 16; // the fake clock's
const PILL = { x: 240, y: 12, width: 960, height: 61 };
const size = { width: 1440, height: 900 };
const inGrid = 'rgba(33, 43, 54, 0.18)';
// As dark as the pill's own surface, which is see-through by a little.
const inPill = 'rgba(12, 31, 24, 0.82)';

let media: ReturnType<typeof stubMedia>;
let canvas2d: ReturnType<typeof stubCanvas>;
let canvas: HTMLCanvasElement;
let hidden = false;
let fields: Array<{ destroy: () => void }> = [];

beforeEach(() => {
  Object.assign(size, { width: 1440, height: 900 });
  hidden = false;
  fields = [];
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  vi.stubGlobal('devicePixelRatio', 1);
  media = stubMedia({ '(resolution: 1dppx)': true });
  canvas2d = stubCanvas();
  canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'clientWidth', 'get').mockImplementation(() => size.width);
  vi.spyOn(canvas, 'clientHeight', 'get').mockImplementation(() => size.height);
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});

afterEach(() => {
  fields.forEach((field) => field.destroy());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A field, and what it told the header at each frame. */
function start(gathered = 0) {
  const frames: Array<{ morph: number; fill: number; settled: boolean }> = [];
  const field = createDotField(canvas, {
    pill: PILL,
    gathered,
    onFrame: (morph, fill, settled) => frames.push({ morph, fill, settled }),
  });
  fields.push(field);
  return { field, frames, last: () => frames.at(-1)! };
}
const run = (ms: number) => vi.advanceTimersByTime(ms);
const waiting = () => vi.getTimerCount();

describe('createDotField', () => {
  it('draws one even grid over the whole canvas, as the page does in CSS', () => {
    const { last } = start();
    const dots = canvas2d.painted();
    expect(dots).toHaveLength(60 * 38);
    expect(dots.slice(0, 2)).toEqual([
      { x: 12, y: 12, r: 1.4, color: inGrid },
      { x: 36, y: 12, r: 1.4, color: inGrid },
    ]);
    expect(new Set(dots.map(({ x }) => x % 24))).toEqual(new Set([12]));
    expect(new Set(dots.map(({ y }) => y % 24))).toEqual(new Set([12]));
    expect(Math.max(...dots.map(({ x }) => x))).toBe(1428);
    expect(Math.max(...dots.map(({ y }) => y))).toBe(900);
    expect(last()).toEqual({ morph: 0, fill: 0, settled: false });
    expect(waiting()).toBe(0);
  });

  it('packs every dot into the pill, round ends included, before its surface takes over', () => {
    const { field } = start();
    field.gather(1);
    run(656);
    const dots = canvas2d.painted();
    expect(dots).toHaveLength(60 * 38);
    const half = PILL.height / 2;
    for (const { x, y, color } of dots) {
      expect(color).toBe(inPill);
      const down = Math.abs(y - PILL.y - half);
      expect(down).toBeLessThan(half);
      const inset = half - Math.sqrt(half ** 2 - down ** 2);
      expect(x).toBeGreaterThan(PILL.x + inset);
      expect(x).toBeLessThan(PILL.x + PILL.width - inset);
    }
    // They touch: along any band, the next dot starts before this one ends.
    const band = dots.filter(({ y }) => Math.abs(y - dots[0].y) < 0.01).sort((a, b) => a.x - b.x);
    expect(band.length).toBeGreaterThan(60);
    band.slice(1).forEach(({ x }, i) => expect(x - band[i].x).toBeLessThan(2 * band[i].r));
  });

  it('moves the bar first, fills the pill as the dots land in it, and settles once', () => {
    const { field, frames } = start();
    frames.length = 0;
    field.gather(1);
    run(1000);
    const at = (ms: number) => frames[Math.round(ms / FRAME) - 1];
    expect(at(192).morph).toBeCloseTo(0.78, 1);
    // Nothing of the pill's surface until the first dots are in it.
    expect(at(192).fill).toBe(0);
    expect(at(224).fill).toBe(0);
    expect(at(240).fill).toBeGreaterThan(0);
    // The bar has the pill's shape while the pill is still mostly empty.
    expect(at(384).morph).toBe(1);
    expect(at(384).fill).toBeCloseTo(0.23, 1);
    expect(at(480).fill).toBeCloseTo(0.51, 1);
    expect(at(640).fill).toBeCloseTo(0.92, 1);
    const fills = frames.map(({ fill }) => fill);
    expect(fills).toEqual([...fills].sort((a, b) => a - b));
    expect(frames).toHaveLength(720 / FRAME);
    expect(frames.at(-1)).toEqual({ morph: 1, fill: 1, settled: true });
    expect(frames.filter(({ settled }) => settled)).toHaveLength(1);
    expect(canvas2d.painted()).toEqual([]); // the pill is the header's own from here
    expect(waiting()).toBe(0);
  });

  it('thins the dots out as the surface comes in over them, so that the pill keeps one shade', () => {
    const { field, last } = start();
    expect(canvas2d.ctx.globalAlpha).toBe(1);
    field.gather(1);
    for (const ms of [224, 160, 96, 96, 64, 64]) {
      run(ms);
      const { fill } = last();
      // The surface over a landed dot: what the two let through together is what the surface alone does.
      const through = (1 - 0.82 * canvas2d.ctx.globalAlpha) * (1 - 0.82 * fill);
      expect(through).toBeCloseTo(0.18);
    }
    expect(last().fill).toBeGreaterThan(0.9);
    run(64);
    expect(last().fill).toBe(1);
    expect(canvas2d.painted()).toEqual([]);
  });

  it('sends the dots nearest the top and the middle first', () => {
    const { field } = start();
    const before = canvas2d.painted();
    const moved = (dots: typeof before, x: number, y: number) => {
      const i = before.findIndex((dot) => dot.x === x && dot.y === y);
      return Math.abs(dots[i].y - y);
    };
    field.gather(1);
    run(96);
    const dots = canvas2d.painted();
    expect(moved(dots, 732, 132)).toBeGreaterThan(0);
    expect(moved(dots, 12, 900)).toBe(0);
  });

  it('turns round where it is, and gives every dot back', () => {
    const { field, frames, last } = start();
    const grid = canvas2d.painted();
    field.gather(1);
    run(256);
    const turned = last().morph;
    frames.length = 0;
    field.gather(0);
    run(FRAME);
    expect(last().morph).toBeLessThan(turned);
    expect(turned - last().morph).toBeLessThan(0.06);
    run(400);
    // As long back as it had come, and no longer.
    expect(frames).toHaveLength(256 / FRAME);
    expect(last()).toEqual({ morph: 0, fill: 0, settled: false });
    expect(canvas2d.painted()).toEqual(grid);
    expect(waiting()).toBe(0);
  });

  it('keeps one loop however often it turns', () => {
    const { field } = start();
    field.gather(1);
    run(96);
    for (let i = 0; i < 9; i++) {
      field.gather(i % 2);
      run(FRAME);
      expect(waiting()).toBe(1);
    }
  });

  it('goes as far as it is asked and waits there, and on from there when asked for more', () => {
    const shares: number[] = [];
    const field = createDotField(canvas, { pill: PILL, gathered: 0, onFrame: (...frame) => shares.push(frame[3]) });
    fields.push(field);
    field.gather(0.25);
    run(1000);
    expect(shares.at(-1)).toBe(0.25);
    expect(shares).toHaveLength(1 + Math.ceil(180 / FRAME));
    expect(canvas2d.painted()).toHaveLength(60 * 38);
    expect(waiting()).toBe(0);
    // A little more is one frame's work: the dots are where the reader's scrolling has them.
    field.gather(0.26);
    run(FRAME);
    expect(shares.at(-1)).toBe(0.26);
    expect(waiting()).toBe(0);
    field.gather(7);
    run(1000);
    expect(shares.at(-1)).toBe(1);
  });

  it('opens part-way gathered on a page that opens part-way down the gather', () => {
    const { last } = start(0.5);
    expect(last().settled).toBe(false);
    expect(last().morph).toBeGreaterThan(0.9);
    expect(waiting()).toBe(0);
  });

  it('opens on the pill when the page does, with nothing to play', () => {
    const { last } = start(1);
    expect(last()).toEqual({ morph: 1, fill: 1, settled: true });
    expect(canvas2d.painted()).toEqual([]);
    expect(waiting()).toBe(0);
  });

  it('goes straight to the end when the dots leave the screen', () => {
    const { field, last } = start();
    field.gather(1);
    run(96);
    field.setVisible(false);
    expect(last().settled).toBe(true);
    expect(waiting()).toBe(0);
    field.gather(0);
    expect(last()).toEqual({ morph: 0, fill: 0, settled: false });
    expect(waiting()).toBe(0);
  });

  it('goes straight to the end when the tab is hidden, and plays again once it is back', () => {
    const { field, last } = start();
    field.gather(1);
    run(96);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(last().settled).toBe(true);
    expect(waiting()).toBe(0);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(waiting()).toBe(0);
    field.gather(0);
    expect(waiting()).toBe(1);
  });

  it('fits a new window at once, in flight too, and leaves an unchanged one alone', () => {
    const { field, frames, last } = start();
    expect([canvas.width, canvas.height]).toEqual([1440, 900]);
    frames.length = 0;
    field.resize({ ...PILL });
    expect(frames).toEqual([]);

    field.gather(1);
    run(256);
    const { morph } = last();
    Object.assign(size, { width: 1000, height: 700 });
    field.resize({ ...PILL, x: 20 });
    expect([canvas.width, canvas.height]).toEqual([1000, 700]);
    expect(canvas2d.painted()).toHaveLength(42 * 29);
    expect(last().morph).toBe(morph);
    run(400);
    const across = canvas2d.painted().map(({ x }) => x);
    expect(Math.min(...across)).toBeGreaterThan(20);
    expect(Math.max(...across)).toBeLessThan(980);
  });

  it('keeps the dots crisp on a screen of another density', () => {
    start();
    vi.stubGlobal('devicePixelRatio', 2);
    media.set('(resolution: 1dppx)', false);
    expect([canvas.width, canvas.height]).toEqual([2880, 1800]);
    expect(canvas2d.ctx.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
    expect(canvas2d.painted()[0]).toEqual({ x: 12, y: 12, r: 1.4, color: inGrid });
    // It waits for the next change from there.
    vi.stubGlobal('devicePixelRatio', 1.5);
    media.set('(resolution: 2dppx)', false);
    expect(canvas.width).toBe(2160);
    expect(media.listeners()).toBe(1);
  });

  it('draws again when the browser gives a lost canvas back', () => {
    start();
    canvas2d.ctx.clearRect();
    canvas.dispatchEvent(new Event('contextrestored'));
    expect(canvas2d.painted()).toHaveLength(60 * 38);
  });

  it('still tells the header where to be without a canvas to draw on', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { field, last } = start();
    field.gather(1);
    expect(last()).toEqual({ morph: 1, fill: 1, settled: true });
    expect(waiting()).toBe(0);
  });

  it('leaves nothing behind', () => {
    const { field, frames } = start();
    field.gather(1);
    run(96);
    field.destroy();
    frames.length = 0;
    expect(waiting()).toBe(0);
    expect(media.listeners()).toBe(0);
    document.dispatchEvent(new Event('visibilitychange'));
    canvas.dispatchEvent(new Event('contextrestored'));
    expect(frames).toEqual([]);
  });
});
