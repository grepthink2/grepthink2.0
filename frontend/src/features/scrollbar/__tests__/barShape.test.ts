import { describe, expect, it } from 'vitest';
import {
  AT_REST,
  barAt,
  isAtRest,
  pageStep,
  pullOf,
  restLength,
  scrollForDrag,
  scrollMaxOf,
  stepSpring,
  type Spring,
} from '../barShape';

// A document eight windows tall: it scrolls 5600px, and the bar is 100px of an 800px track.
const page = { viewport: 800, content: 6400, track: 800 };

describe('the bar at rest', () => {
  it("is the window's share of the document", () => {
    expect(scrollMaxOf(page)).toBe(5600);
    expect(restLength(page)).toBe(100);
    expect(barAt(page, 0, 0)).toEqual({ y: 0, length: 100, thickness: 6 });
  });

  it('is never shorter than 48px, nor longer than its track', () => {
    expect(restLength({ viewport: 800, content: 80000, track: 800 })).toBe(48);
    expect(restLength({ viewport: 30, content: 80000, track: 30 })).toBe(30);
    expect(restLength({ viewport: 800, content: 500, track: 800 })).toBe(800);
  });

  it('goes from one end of its track to the other with the scroll', () => {
    expect([0, 1400, 2800, 5600].map((y) => barAt(page, y, 0).y)).toEqual([0, 175, 350, 700]);
    const long = { viewport: 800, content: 80000, track: 800 };
    expect(barAt(long, scrollMaxOf(long), 0)).toEqual({ y: 752, length: 48, thickness: 6 });
  });

  it('stays on its track when the page is pulled past an end', () => {
    expect(barAt(page, -120, 0).y).toBe(0);
    expect(barAt(page, 5800, 0).y).toBe(700);
  });

  it('fills the track of a page that does not scroll', () => {
    const short = { viewport: 800, content: 800, track: 800 };
    expect(barAt(short, 0, 0)).toEqual({ y: 0, length: 800, thickness: 6 });
    expect(scrollForDrag(short, 50)).toBe(0);
  });
});

describe('a track shorter than the window', () => {
  const under = { viewport: 800, content: 6400, track: 756 };

  it('holds the whole bar, and moves the whole page', () => {
    expect(restLength(under)).toBe(94.5);
    const { y, length } = barAt(under, 5600, 0);
    expect(y + length).toBe(756);
    expect(scrollForDrag(under, 756 - 94.5)).toBe(5600);
    const up = barAt(under, 5500, -1);
    expect(up.y + up.length).toBe(756);
  });
});

describe('the bar at speed', () => {
  it('pulls fully at 3,000px a second, either way, and no further', () => {
    expect([0, 750, 1500, 3000, 9000].map(pullOf)).toEqual([0, 0.25, 0.5, 1, 1]);
    expect([-1500, -3000, -9000].map(pullOf)).toEqual([-0.5, -1, -1]);
  });

  it('grows to 1.6 times its length and 10px thick', () => {
    expect(barAt(page, 2800, 0.5)).toEqual({ y: 320, length: 130, thickness: 8 });
    expect(barAt(page, 2800, 1)).toEqual({ y: 290, length: 160, thickness: 10 });
    expect(barAt(page, 2800, 1.2)).toEqual(barAt(page, 2800, 1));
  });

  it('keeps the end that leads where the scroll puts it, and trails behind', () => {
    const rest = barAt(page, 2800, 0);
    const down = barAt(page, 2800, 1);
    expect(down.y + down.length).toBe(rest.y + rest.length);
    const up = barAt(page, 2800, -1);
    expect(up.y).toBe(rest.y);
    expect(up.length).toBe(160);
  });

  it('has only the room behind it to grow into', () => {
    expect(barAt(page, 0, 1)).toEqual({ y: 0, length: 100, thickness: 10 });
    expect(barAt(page, 5600, -1)).toEqual({ y: 700, length: 100, thickness: 10 });
    expect(barAt(page, 160, 1)).toEqual({ y: 0, length: 120, thickness: 10 });
  });
});

describe('moving the page from the bar', () => {
  it('scrolls the whole page over the whole track', () => {
    expect(scrollForDrag(page, 700)).toBe(5600);
    expect(scrollForDrag(page, -70)).toBe(-560);
  });

  it('pages a little less than a screen, so the last lines stay in sight', () => {
    expect(pageStep(page)).toBe(700);
  });
});

describe('the spring', () => {
  const after = (from: Spring, target: number, seconds: number, steps = 1) => {
    let spring = from;
    for (let i = 0; i < steps; i++) spring = stepSpring(spring, target, seconds / steps);
    return spring;
  };

  it('is back within 1% of rest after 400ms, and at rest soon after', () => {
    const full: Spring = { value: 1, velocity: 0 };
    expect(after(full, 0, 0.2).value).toBeGreaterThan(0.1);
    expect(after(full, 0, 0.4).value).toBeLessThan(0.0101);
    expect(isAtRest(after(full, 0, 0.4))).toBe(false);
    expect(isAtRest(after(full, 0, 0.7))).toBe(true);
  });

  it('does not pass its target', () => {
    let spring = AT_REST;
    let last = 0;
    for (let i = 0; i < 60; i++) {
      spring = stepSpring(spring, 1, 1 / 60);
      expect(spring.value).toBeGreaterThan(last);
      expect(spring.value).toBeLessThan(1);
      last = spring.value;
    }
  });

  it('arrives at the same place however many frames it takes', () => {
    const many = after({ value: 0.7, velocity: 2 }, 0, 0.3, 36);
    const one = after({ value: 0.7, velocity: 2 }, 0, 0.3);
    expect(many.value).toBeCloseTo(one.value, 10);
    expect(many.velocity).toBeCloseTo(one.velocity, 10);
  });

  it('passes through rest when the reader turns round, without a jump', () => {
    let spring: Spring = { value: 1, velocity: 0 };
    const values = Array.from({ length: 30 }, () => (spring = stepSpring(spring, -1, 1 / 60)).value);
    values.reduce((last, value) => {
      expect(value).toBeLessThan(last);
      expect(last - value).toBeLessThan(0.25);
      return value;
    }, 1);
    expect(values[29]).toBeLessThan(-0.9);
  });
});
