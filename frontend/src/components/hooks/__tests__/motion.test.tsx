import { afterEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import '@/index.css';
import '@/components/Popover/Popover.scss';
import { canAnimate, motionTokens, play, settled } from '../motion';
import { whenOnScreen } from '../whenOnScreen';

let stub: ReturnType<typeof stubMotion> | undefined;
afterEach(() => {
  stub?.restore();
  stub = undefined;
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('style');
});

/** An animation as getAnimations() gives one, for an element that has only those. */
const animation = (endTime: number, finished: Promise<unknown>) =>
  ({ effect: { getComputedTiming: () => ({ endTime }) }, finished }) as unknown as Animation;
const elementWith = (...animations: Animation[]) => {
  const el = document.createElement('div');
  el.getAnimations = () => animations;
  return el;
};

describe('motionTokens', () => {
  it('reads the tokens of the document', () => {
    stub = stubMotion();
    expect(motionTokens()).toEqual({
      on: 1,
      ms: { instant: 80, fast: 160, base: 240, steady: 320, slow: 400 },
      ease: { settle: 'cubic-bezier(.2, .8, .2, 1)', leave: 'cubic-bezier(.4, 0, 1, 1)', glide: 'cubic-bezier(.4, 0, .2, 1)' },
      travel: 8,
      travelSm: 6,
      stagger: 60,
    });
  });

  it('is off where --gt-motion is 0', () => {
    stub = stubMotion({ reduced: true });
    expect(motionTokens().on).toBe(0);
    expect(motionTokens().ms.base).toBe(240);
  });

  it('reads a duration a build wrote in seconds', () => {
    document.documentElement.style.setProperty('--gt-dur-base', '.24s');
    expect(motionTokens().ms.base).toBe(240);
  });

  it('reads 0 for every token that is missing', () => {
    const { on, ms, travel, travelSm, stagger } = motionTokens();
    expect([on, ...Object.values(ms), travel, travelSm, stagger]).toEqual(Array.from({ length: 9 }, () => 0));
  });
});

describe('play', () => {
  it('animates the element', () => {
    stub = stubMotion();
    const el = document.createElement('div');
    expect(play(el, [{ opacity: 0 }], { duration: 10 })).not.toBeNull();
    expect(stub.played).toEqual([{ el, frames: [{ opacity: 0 }], timing: { duration: 10 } }]);
  });

  it('is null for a duration of 0, and where the browser has no animate', () => {
    const el = document.createElement('div');
    expect(play(el, [], { duration: 10 })).toBeNull();
    stub = stubMotion();
    expect(play(el, [], { duration: 0 })).toBeNull();
    expect(stub.played).toEqual([]);
  });
});

describe('settled', () => {
  it('is over at once with no animations, and where the browser cannot say', async () => {
    expect(canAnimate()).toBe(false);
    await settled(document.createElement('div'));
    await settled(elementWith());
  });

  it('waits for every finite animation, one that is cancelled too', async () => {
    let end = () => {};
    const over = vi.fn();
    const done = settled(elementWith(
      animation(160, new Promise<void>((resolve) => { end = resolve; })),
      animation(80, Promise.reject(new Error('cancelled'))),
    )).then(over);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(over).not.toHaveBeenCalled();
    end();
    await done;
    expect(over).toHaveBeenCalled();
  });

  it('ignores an animation that repeats for ever', async () => {
    await settled(elementWith(animation(Infinity, new Promise(() => {}))));
  });
});

describe('whenOnScreen', () => {
  const observers: { tell: (isIntersecting: boolean) => void; disconnect: ReturnType<typeof vi.fn> }[] = [];
  const stubObserver = () => {
    observers.length = 0;
    vi.stubGlobal('IntersectionObserver', class {
      disconnect = vi.fn();
      observe = vi.fn();
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        observers.push({ tell: (isIntersecting) => callback([{ isIntersecting }]), disconnect: this.disconnect });
      }
    });
  };
  /** An element with a box, which jsdom gives none. */
  const boxAt = (top: number) => {
    const el = document.createElement('div');
    const box = { top, bottom: top + 10, left: 0, right: 10 } as DOMRect;
    el.getClientRects = () => [box] as unknown as DOMRectList;
    el.getBoundingClientRect = () => box;
    return el;
  };

  it('runs at once where IntersectionObserver is missing', () => {
    const seen = vi.fn();
    whenOnScreen(boxAt(5000), seen)();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('runs at once for an element in the window', () => {
    stubObserver();
    const seen = vi.fn();
    whenOnScreen(boxAt(10), seen);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(observers).toHaveLength(0);
  });

  it('runs once when an element under the fold comes in', () => {
    stubObserver();
    const seen = vi.fn();
    whenOnScreen(boxAt(5000), seen);
    observers[0].tell(false);
    expect(seen).not.toHaveBeenCalled();
    observers[0].tell(true);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  it('waits for an element that is not drawn, until it is cancelled', () => {
    stubObserver();
    const seen = vi.fn();
    whenOnScreen(document.createElement('div'), seen)();
    expect(seen).not.toHaveBeenCalled();
    expect(observers[0].disconnect).toHaveBeenCalled();
  });
});

describe('under reduced motion', () => {
  it('every animation is cut, and the grammar’s own outrank the cut', () => {
    const [cut] = cssRules('*', 'prefers-reduced-motion');
    expect(cut.getPropertyValue('animation-duration')).toBe('0.01ms');
    expect(cut.getPropertyPriority('animation-duration')).toBe('important');
    const [settle] = cssRules('.gt-popover--bottom', 'prefers-reduced-motion');
    expect(settle.getPropertyValue('animation-duration')).toBe('var(--gt-dur-base)');
    expect(settle.getPropertyPriority('animation-duration')).toBe('important');
    const [leave] = cssRules('.gt-popover--leaving', 'prefers-reduced-motion');
    expect(leave.getPropertyValue('animation-duration')).toBe('var(--gt-dur-fast)');
    expect(leave.getPropertyPriority('animation-duration')).toBe('important');
  });
});
