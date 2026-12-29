import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { Spotlight, type SpotlightProps } from '../Spotlight';

type Box = [left: number, top: number, width: number, height: number];

// jsdom lays nothing out: the world and the control answer with these, in the window's coordinates.
let worldBox: Box;
let spotBox: Box;
let resized: (() => void)[];
let watched: Element[];

const WORLD: Box = [100, 50, 480, 304];
const SPOT: Box = [200, 150, 90, 40];

function World({ children, ...spotlight }: Partial<SpotlightProps> & { children?: React.ReactNode }) {
  return (
    <div data-testid="world">
      <div>{children ?? <button type="button" data-spot="" style={{ borderTopLeftRadius: 7 }}>Start</button>}</div>
      <Spotlight target="[data-spot]" {...spotlight} />
    </div>
  );
}

const ring = () => document.querySelector<HTMLElement>('.gt-spotlight__ring');
const tag = () => document.querySelector<HTMLElement>('.gt-spotlight__tag');
const veil = () => Array.from(document.querySelectorAll<HTMLElement>('.gt-spotlight__veil'));
const boxOf = (el: HTMLElement) => (['left', 'top', 'width', 'height'] as const).map((side) => parseFloat(el.style[side]));

describe('Spotlight', () => {
  beforeEach(() => {
    worldBox = WORLD;
    spotBox = SPOT;
    resized = [];
    watched = [];
    const boxFor = (el: Element) => (el.hasAttribute('data-spot') ? spotBox : worldBox);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const [left, top, width, height] = boxFor(this);
      return { left, top, width, height } as DOMRect;
    });
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => worldBox[2]);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => worldBox[3]);
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized.push(callback); }
      observe(el: Element) { watched.push(el); }
      disconnect() { watched = []; }
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'fonts');
  });

  it('puts one ring 4px out from the control, with its corner', () => {
    render(<World tag="Press" />);
    expect(document.querySelectorAll('.gt-spotlight__ring')).toHaveLength(1);
    expect(boxOf(ring()!)).toEqual([96, 96, 98, 48]);
    expect(ring()!.style.borderRadius).toBe('11px');
    expect(tag()).toHaveTextContent('Press');
    expect(document.querySelector('.gt-spotlight')).toHaveAttribute('aria-hidden', 'true');
  });

  it('veils everything but the control, with no gap and no overlap', () => {
    render(<World />);
    const boxes = veil().map(boxOf);
    expect(boxes).toHaveLength(4);
    const [left, top, width, height] = boxOf(ring()!);
    const area = boxes.reduce((sum, [, , w, h]) => sum + w * h, 0);
    const [above, , before, after] = boxes;
    const hole = [before[2], above[3], after[0] - before[2], before[3]];
    expect(area + hole[2] * hole[3]).toBe(480 * 304);
    // The strips end under the ring: past its outer edge, and short of the control's own box.
    expect(hole[0]).toBeGreaterThan(left);
    expect(hole[0]).toBeLessThanOrEqual(left + 4);
    expect(hole[1]).toBeGreaterThan(top);
    expect(hole[0] + hole[2]).toBeLessThan(left + width);
    expect(hole[1] + hole[3]).toBeLessThan(top + height);
  });

  it('shows the ring alone without a tag', () => {
    render(<World />);
    expect(ring()).not.toBeNull();
    expect(tag()).toBeNull();
  });

  it('keeps the ring inside the frame', () => {
    spotBox = [90, 40, 600, 400];
    render(<World />);
    expect(boxOf(ring()!)).toEqual([4, 4, 472, 296]);
  });

  it('marks nothing where the control is missing or out of the frame', () => {
    const { rerender } = render(<World target=".nowhere" />);
    expect(ring()).toBeNull();
    expect(veil()).toHaveLength(0);
    spotBox = [200, 900, 90, 40];
    rerender(<World />);
    expect(ring()).toBeNull();
    rerender(<World target={() => null} />);
    expect(ring()).toBeNull();
    // A share worked out as 0 / 0.
    rerender(<World target={() => ({ left: NaN, top: 200, width: 20, height: 20 })} />);
    expect(ring()).toBeNull();
  });

  it('takes a box from a function, with the kit’s corner unless it names one', () => {
    const target = vi.fn(() => ({ left: 300, top: 200, width: 20, height: 20, radius: 10 }));
    const { rerender, getByTestId } = render(<World target={target} />);
    expect(target).toHaveBeenCalledWith(getByTestId('world'));
    expect(boxOf(ring()!)).toEqual([196, 146, 28, 28]);
    expect(ring()!.style.borderRadius).toBe('14px');
    rerender(<World target={() => ({ left: 300, top: 200, width: 20, height: 20 })} />);
    expect(ring()!.style.borderRadius).toBe('11px');
  });

  it('rounds the ring of a control with square corners', () => {
    render(<World><input data-spot="" /></World>);
    expect(ring()!.style.borderRadius).toBe('8px');
  });

  describe('the tag', () => {
    const place = (props: Partial<SpotlightProps>) => {
      const { unmount } = render(<World tag="Press" {...props} />);
      const { className } = tag()!;
      unmount();
      return className.replace('gt-spotlight__tag ', '').replaceAll('gt-spotlight__tag--', '');
    };

    it('stands above, or below when there is no room above', () => {
      expect(place({})).toBe('top start');
      expect(place({ align: 'end' })).toBe('top end');
      spotBox = [200, 60, 90, 40];
      expect(place({})).toBe('bottom start');
    });

    it('stands beside the control, or above or below in a picture too narrow for it', () => {
      expect(place({ side: 'beside', align: 'end' })).toBe('beside');
      spotBox = [200, 150, 340, 40];
      expect(place({ side: 'beside', align: 'end' })).toBe('top end');
      // 60px to its right: room for the word alone, not for its gap and padding too.
      spotBox = [200, 150, 316, 40];
      expect(place({ side: 'beside' })).toBe('top start');
      spotBox = [200, 60, 340, 40];
      expect(place({ side: 'beside' })).toBe('bottom start');
    });

    it('is held to the side it is told', () => {
      expect(place({ side: 'bottom' })).toBe('bottom start');
      spotBox = [200, 60, 90, 40];
      expect(place({ side: 'top' })).toBe('top start');
    });
  });

  describe('measures again', () => {
    it('when the picture or its contents change size', () => {
      const { getByTestId, unmount } = render(<World />);
      const world = getByTestId('world');
      expect(watched).toEqual([world, ...world.children]);
      const before = ring();
      spotBox = [220, 150, 90, 40];
      act(() => resized.forEach((callback) => callback()));
      expect(boxOf(ring()!)[0]).toBe(116);
      // The same element: it moved, and did not arrive again.
      expect(ring()).toBe(before);
      unmount();
      expect(watched).toEqual([]);
    });

    it('when the contents change in place', () => {
      const { rerender } = render(<World />);
      spotBox = [240, 150, 90, 40];
      rerender(<World />);
      expect(boxOf(ring()!)[0]).toBe(136);
    });

    it('when the fonts arrive', async () => {
      let arrive!: () => void;
      const ready = new Promise<void>((resolve) => { arrive = resolve; });
      Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } });
      render(<World />);
      spotBox = [200, 150, 110, 40];
      await act(async () => arrive());
      expect(boxOf(ring()!)[2]).toBe(118);
    });
  });

  it('works where there is no ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(<World />);
    expect(ring()).not.toBeNull();
  });

  it('arrives once, and not when still or under reduced motion', () => {
    const { rerender } = render(<World />);
    const root = document.querySelector('.gt-spotlight')!;
    expect(root).not.toHaveClass('gt-spotlight--still');
    rerender(<World still />);
    expect(root).toHaveClass('gt-spotlight--still');
    for (const part of ['veil', 'ring']) {
      const arriving = `.gt-spotlight:not(.gt-spotlight--still) .gt-spotlight__${part}`;
      const [rule] = cssRules(arriving, 'prefers-reduced-motion: no-preference');
      expect(rule.getPropertyValue('animation')).not.toContain('infinite');
      expect(cssRules(arriving)).toHaveLength(0);
      expect(cssRules(`.gt-spotlight__${part}`)[0].getPropertyValue('animation')).toBe('');
    }
  });
});
