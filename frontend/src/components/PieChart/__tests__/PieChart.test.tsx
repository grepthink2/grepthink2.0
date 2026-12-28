import { StrictMode, type ComponentProps } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import { PieChart, type PieSlice } from '../PieChart';

const slice = (key: string, value: number, color = 'var(--gt-chart-1)'): PieSlice => ({ key, label: key, value, color });
const HALVES = [slice('Joined', 2), slice('Invited', 1, 'var(--gt-chart-4)'), slice('Dropped', 1, 'var(--gt-status-missing)')];

const pie = (props: Partial<ComponentProps<typeof PieChart>> = {}) => (
  <PieChart label="Status" slices={HALVES} size={200} {...props} />
);
const drawn = (container: HTMLElement) => Array.from(container.querySelectorAll('.gt-pie__slice'));
const sweep = (container: HTMLElement) => container.querySelector('.gt-pie__sweep');
const drawing = (container: HTMLElement) => container.querySelector('.gt-pie__sweep--drawn') !== null;

describe('PieChart', () => {
  it('draws the slices clockwise from 12 o’clock, in order, in their colours', () => {
    const { container } = render(pie());
    const paths = drawn(container);
    // Half the turn ends at 6 o'clock, the next quarter at 9, the last back at 12.
    expect(paths.map((path) => path.getAttribute('d'))).toEqual([
      'M100 100L100 10A90 90 0 0 1 100 190Z',
      'M100 100L100 190A90 90 0 0 1 10 100Z',
      'M100 100L10 100A90 90 0 0 1 100 10Z',
    ]);
    expect(paths.map((path) => path.getAttribute('fill'))).toEqual(HALVES.map(({ color }) => color));
    expect(paths.every((path) => path.getAttribute('stroke') === 'var(--gt-surface)')).toBe(true);
  });

  it('goes the long way round for more than half', () => {
    const { container } = render(pie({ slices: [slice('a', 3), slice('b', 1)] }));
    expect(drawn(container)[0]).toHaveAttribute('d', 'M100 100L100 10A90 90 0 1 1 10 100Z');
  });

  it('is a full circle for one slice of the whole, beside slices of 0', () => {
    const { container } = render(pie({ slices: [slice('a', 0), slice('b', 100), slice('c', 0)] }));
    expect(drawn(container)).toHaveLength(1);
    expect(drawn(container)[0].tagName).toBe('circle');
    expect(drawn(container)[0]).toHaveAttribute('r', '90');
    expect(container.querySelector('.gt-pie__empty')).toBeNull();
  });

  it.each([[[]], [[slice('a', 0), slice('b', 0)]]])('is an empty ring for a total of 0', (slices) => {
    const { container } = render(pie({ slices }));
    expect(drawn(container)).toHaveLength(0);
    expect(container.querySelector('.gt-pie__empty')).toBeInTheDocument();
    expect(cssRules('.gt-pie__empty')[0].getPropertyValue('stroke')).toBe('var(--gt-border-subtle)');
  });

  it('is one image, named by its label and every slice', () => {
    const { rerender } = render(pie({ slices: [slice('Joined', 12), slice('Invited', 0)] }));
    expect(screen.getByRole('img', { name: 'Status: Joined 12, Invited 0' })).toBeInTheDocument();
    rerender(pie({ slices: [] }));
    expect(screen.getByRole('img', { name: 'Status' })).toBeInTheDocument();
  });

  it('says nothing about its values until they are ready, and keeps them when ready goes away', () => {
    const { container, rerender } = render(pie({ ready: false }));
    expect(screen.getByRole('img', { name: 'Status' })).toBeInTheDocument();
    expect(drawn(container)).toHaveLength(0);
    rerender(pie());
    expect(drawn(container)).toHaveLength(3);
    rerender(pie({ ready: false }));
    expect(drawn(container)).toHaveLength(3);
  });

  it('is whole where there are no animations, and takes a class', () => {
    const { container } = render(pie({ className: 'mine' }));
    expect(sweep(container)).toBeNull();
    expect(container.firstElementChild).toHaveClass('gt-pie', 'mine');
  });
});

describe('PieChart drawing', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => {
    motion.restore();
    vi.unstubAllGlobals();
  });

  it('is uncovered by one transition at the tokens’ values, then has no mask', async () => {
    const { container } = render(pie());
    expect(drawing(container)).toBe(true);
    const mask = container.querySelector('mask')!;
    expect(container.querySelector('g')).toHaveAttribute('mask', `url(#${mask.id})`);
    // The stroke starts at 12 o'clock and reaches from the centre past the slices' edge.
    expect(sweep(container)).toHaveAttribute('transform', 'rotate(-90 100 100)');
    expect(sweep(container)).toHaveAttribute('stroke-width', '91');
    expect(sweep(container)).toHaveAttribute('r', '45.5');
    expect(cssRules('.gt-pie__sweep--drawn')[0].getPropertyValue('transition'))
      .toBe('stroke-dashoffset calc(var(--gt-dur-slow) * var(--gt-motion)) var(--gt-ease-glide)');
    await motion.finish();
    expect(container.querySelector('mask')).toBeNull();
    expect(container.querySelector('g')).not.toHaveAttribute('mask');
  });

  it('draws in StrictMode too', () => {
    const { container } = render(<StrictMode>{pie()}</StrictMode>);
    expect(drawing(container)).toBe(true);
  });

  it('starts covered, and uncovered where --gt-motion is 0', () => {
    render(pie({ ready: false }));
    expect(cssRules('.gt-pie__sweep')[0].getPropertyValue('stroke-dashoffset')).toBe('calc(100px * var(--gt-motion))');
  });

  it('waits for ready, and for a total: zeros spend no drawing', () => {
    const { container, rerender } = render(pie({ ready: false }));
    expect(drawing(container)).toBe(false);
    rerender(pie({ slices: [slice('a', 0)] }));
    expect(drawing(container)).toBe(false);
    rerender(pie());
    expect(drawing(container)).toBe(true);
  });

  it('draws once: new values, a resize, a second ready and an empty spell draw nothing', async () => {
    const { container, rerender } = render(pie());
    await motion.finish();
    for (const props of [{ slices: [slice('a', 1), slice('b', 5)] }, { size: 260 }, { ready: false }, {}, { slices: [] }, {}]) {
      rerender(pie(props));
      expect(sweep(container)).toBeNull();
    }
    expect(drawn(container)).toHaveLength(3);
  });

  it('takes new values at once while it draws', () => {
    const { container, rerender } = render(pie());
    const circle = sweep(container);
    rerender(pie({ slices: [slice('a', 1), slice('b', 1)] }));
    expect(drawn(container)).toHaveLength(2);
    expect(sweep(container)).toBe(circle);
    expect(drawing(container)).toBe(true);
  });

  it('is whole from the first frame when still', () => {
    const { container } = render(pie({ still: true }));
    expect(sweep(container)).toBeNull();
    expect(drawn(container)).toHaveLength(3);
  });

  it('under the window, waits until it is reached', () => {
    let reach = () => {};
    vi.stubGlobal('IntersectionObserver', class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        reach = () => callback([{ isIntersecting: true }]);
      }
    });
    const { container } = render(pie());
    expect(sweep(container)).toBeInTheDocument();
    expect(drawing(container)).toBe(false);
    act(() => reach());
    expect(drawing(container)).toBe(true);
  });

  it('can be taken away while it draws', async () => {
    const { unmount } = render(pie());
    unmount();
    await motion.finish();
  });
});

describe('PieChart tip', () => {
  const tips = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>('.gt-pie__tip'));

  it('stays away when a slice that went from under the pointer comes back', () => {
    const { container, rerender } = render(pie({ tooltip: true, slices: [slice('a', 4)] }));
    fireEvent.pointerEnter(drawn(container)[0]);
    expect(tips(container)).toHaveLength(1);
    rerender(pie({ tooltip: true, slices: [] }));
    rerender(pie({ tooltip: true, slices: [slice('a', 4)] }));
    expect(tips(container)).toHaveLength(0);
  });

  it('names the slice under the pointer, for the pointer only, inside the chart', () => {
    const { container } = render(pie({ tooltip: true }));
    expect(tips(container)).toHaveLength(0);
    fireEvent.pointerEnter(drawn(container)[1]);
    const [tip] = tips(container);
    expect(tip).toHaveTextContent('Invited1');
    expect(tip).toHaveAttribute('aria-hidden', 'true');
    expect(tip.querySelector<HTMLElement>('.gt-pie__tip-dot')!.style.backgroundColor).toBe('var(--gt-chart-4)');
    // As far back over itself as its point is along the chart.
    expect(tip.style.transform).toBe(`translate(-${tip.style.left}, -${tip.style.top})`);
    fireEvent.pointerLeave(drawn(container)[1]);
    expect(tips(container)).toHaveLength(0);
  });

  it('sits in the middle of a full circle', () => {
    const { container } = render(pie({ tooltip: true, slices: [slice('a', 4)] }));
    fireEvent.pointerEnter(drawn(container)[0]);
    expect(tips(container)[0]).toHaveStyle({ left: '50%', top: '50%' });
  });

  it('is not there without the prop', () => {
    const { container } = render(pie());
    fireEvent.pointerEnter(drawn(container)[0]);
    expect(tips(container)).toHaveLength(0);
  });

  it('fades where it is, as the next slice’s fades in', async () => {
    const motion = stubMotion();
    try {
      const { container } = render(pie({ tooltip: true, still: true }));
      fireEvent.pointerEnter(drawn(container)[0]);
      const first = tips(container)[0];
      const place = first.style.left;
      fireEvent.pointerLeave(drawn(container)[0]);
      fireEvent.pointerEnter(drawn(container)[1]);
      expect(tips(container)).toHaveLength(2);
      expect(first).toHaveClass('gt-pie__tip--leaving');
      expect(first).toHaveAttribute('inert');
      expect(first).toHaveTextContent('Joined2');
      expect(first.style.left).toBe(place);
      await motion.finish();
      expect(tips(container)).toHaveLength(1);
      expect(tips(container)[0]).toHaveTextContent('Invited1');
    } finally {
      motion.restore();
    }
    expect(cssRules('.gt-pie__tip')[0].getPropertyValue('animation')).toContain('gt-fade-in');
    expect(cssRules('.gt-pie__tip--leaving')[0].getPropertyValue('animation')).toContain('gt-fade-out');
  });
});
