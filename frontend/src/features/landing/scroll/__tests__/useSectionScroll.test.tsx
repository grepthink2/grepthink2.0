import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSectionScroll } from '../useSectionScroll';

const IDS = ['one', 'two', 'three'];
const RAIL_HEIGHT = 400;

// The page the hook reads: three sections, a window 800px tall and 2000px of scrolling.
const layout = { tops: {} as Record<string, number>, scrollHeight: 0, scrollY: 0 };
let resized: Array<() => void> = [];
const scrolledTo = vi.fn();

function scrollTo(y: number) {
  layout.scrollY = y;
  act(() => void window.dispatchEvent(new Event('scroll')));
}

interface PageProps {
  enabled?: boolean;
  stepped?: boolean;
  ids?: string[];
  hasRail?: boolean;
}

function Page({ enabled = true, stepped = false, ids = IDS, hasRail = true }: PageProps) {
  const [rail, setRail] = useState<HTMLElement | null>(null);
  const { current, marks } = useSectionScroll(ids, { enabled, rail, stepped });
  return (
    <>
      {IDS.map((id) => (
        <section key={id} id={id} />
      ))}
      {hasRail && <nav ref={setRail} />}
      <output data-testid="current">{current}</output>
      <output data-testid="marks">{marks.map((mark) => mark.toFixed(3)).join(' ')}</output>
    </>
  );
}

const current = () => Number(screen.getByTestId('current').textContent);
const marks = () => screen.getByTestId('marks').textContent;
const rail = (property: string) => screen.getByRole('navigation').style.getPropertyValue(property);

beforeEach(() => {
  layout.tops = { one: 0, two: 800, three: 1600 };
  layout.scrollHeight = 2800;
  layout.scrollY = 0;
  resized = [];
  scrolledTo.mockReset().mockImplementation((_x: number, y: number) => {
    layout.scrollY = y;
  });
  vi.stubGlobal('scrollTo', scrolledTo);
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => layout.scrollY);
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockImplementation(() => layout.scrollHeight);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(RAIL_HEIGHT);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
    return { top: (layout.tops[this.id] ?? 0) - layout.scrollY } as DOMRect;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useSectionScroll', () => {
  it('names the current section as the page scrolls', () => {
    render(<Page />);
    expect(current()).toBe(0);
    expect(marks()).toBe('0.000 0.220 0.620');
    scrollTo(438);
    expect(current()).toBe(0);
    scrollTo(440);
    expect(current()).toBe(1);
    scrollTo(100);
    expect(current()).toBe(0);
  });

  it('is right before any scroll event', () => {
    layout.scrollY = 1300;
    render(<Page />);
    expect(current()).toBe(2);
    expect(rail('--gt-rail-progress')).toBe('0.6500');
  });

  it('writes the trail and the slug on the rail', () => {
    render(<Page />);
    scrollTo(1000);
    expect(rail('--gt-rail-progress')).toBe('0.5000');
    expect(rail('--gt-rail-y')).toBe('200.0px');
  });

  it('writes on a rail that arrives after the page, without waiting for a scroll', () => {
    layout.scrollY = 1000;
    const { rerender } = render(<Page hasRail={false} />);
    expect(current()).toBe(1);
    rerender(<Page />);
    expect(rail('--gt-rail-progress')).toBe('0.5000');
    expect(rail('--gt-rail-y')).toBe('200.0px');
  });

  it('steps the trail from mark to mark when asked', () => {
    render(<Page stepped />);
    scrollTo(500);
    expect(rail('--gt-rail-progress')).toBe('0.2200');
    scrollTo(1200);
    expect(rail('--gt-rail-progress')).toBe('0.2200');
    scrollTo(1240);
    expect(rail('--gt-rail-progress')).toBe('0.6200');
  });

  it('steps the trail at once when asked in the middle of a page', () => {
    const { rerender } = render(<Page />);
    scrollTo(1000);
    rerender(<Page stepped />);
    expect(rail('--gt-rail-progress')).toBe('0.2200');
    expect(rail('--gt-rail-y')).toBe('88.0px');
  });

  it('measures again when the page grows', () => {
    render(<Page />);
    scrollTo(1300);
    expect(current()).toBe(2);
    layout.scrollHeight = 4800;
    act(() => resized.forEach((callback) => callback()));
    expect(marks()).toBe('0.000 0.110 0.310');
    expect(current()).toBe(2);
    expect(rail('--gt-rail-progress')).toBe('0.3250');
    expect(scrolledTo).not.toHaveBeenCalled(); // it grew below the reader, who stays where they are
  });

  it('names another section when that one comes up to a reader who stays put', () => {
    render(<Page />);
    scrollTo(1000);
    expect(current()).toBe(1);
    layout.tops.three = 1200;
    act(() => resized.forEach((callback) => callback()));
    expect(current()).toBe(2);
    expect(scrolledTo).not.toHaveBeenCalled();
  });

  it('keeps the section the reader is in where it was when the layout changes around it', () => {
    render(<Page />);
    scrollTo(1500); // the third section is 100px down the window
    layout.tops = { one: 0, two: 1200, three: 2400 };
    layout.scrollHeight = 4400;
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(scrolledTo).toHaveBeenCalledExactlyOnceWith(0, 2300);
    expect(current()).toBe(2);
    expect(rail('--gt-rail-progress')).toBe('0.6389');
  });

  // One resize can change the layout and take the rail away, and one setting can change it and step the trail.
  it.each<[string, PageProps, PageProps]>([
    ['the rail goes', {}, { hasRail: false }],
    ['the rail comes', { hasRail: false }, { hasRail: true }],
    ['the trail starts to step', {}, { stepped: true }],
    ['the rail goes and the trail starts to step', {}, { hasRail: false, stepped: true }],
    ['the window becomes a phone\'s', {}, { hasRail: false, enabled: false }],
  ])('keeps that place when %s in the same step', (_change, before, after) => {
    const { rerender } = render(<Page {...before} />);
    scrollTo(1500);
    vi.stubGlobal('requestAnimationFrame', () => 7); // the resize's frame has not come yet
    layout.tops = { one: 0, two: 1200, three: 2400 };
    layout.scrollHeight = 4400;
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(scrolledTo).not.toHaveBeenCalled();
    rerender(<Page {...before} {...after} />);
    expect(scrolledTo).toHaveBeenCalledExactlyOnceWith(0, 2300);
    if (after.enabled !== false) expect(current()).toBe(2);
  });

  it('does not go back to a place from before it was disabled', () => {
    const { rerender } = render(<Page />);
    scrollTo(1500);
    rerender(<Page enabled={false} />);
    layout.tops = { one: 0, two: 1200, three: 2400 };
    layout.scrollHeight = 4400;
    layout.scrollY = 300; // scrolled while nothing listened
    rerender(<Page />);
    expect(scrolledTo).not.toHaveBeenCalled();
    expect(current()).toBe(0);
  });

  it('leaves the page alone when the rail comes or goes and nothing else moves', () => {
    const { rerender } = render(<Page hasRail={false} />);
    scrollTo(1500);
    rerender(<Page />);
    rerender(<Page hasRail={false} />);
    expect(scrolledTo).not.toHaveBeenCalled();
  });

  it('leaves the page alone when the browser has already kept the place', () => {
    render(<Page />);
    scrollTo(1500);
    layout.tops = { one: 0, two: 1200, three: 2400 };
    layout.scrollHeight = 4400;
    layout.scrollY = 2300; // moved by the browser, before the hook hears of it
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(scrolledTo).not.toHaveBeenCalled();
    expect(current()).toBe(2);
  });

  it('never moves the page as the reader scrolls', () => {
    render(<Page />);
    for (const y of [200, 900, 2000, 40]) scrollTo(y);
    expect(scrolledTo).not.toHaveBeenCalled();
  });

  it('measures again when the window changes size', () => {
    render(<Page />);
    vi.stubGlobal('innerHeight', 1000);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(marks()).toBe('0.000 0.194 0.639');
  });

  it('gives a missing section the place of the one above it', () => {
    render(<Page ids={['one', 'two', 'gone', 'three']} />);
    expect(marks()).toBe('0.000 0.220 0.220 0.620');
  });

  it('works without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const { unmount } = render(<Page />);
    scrollTo(440);
    expect(current()).toBe(1);
    expect(unmount).not.toThrow();
  });

  it('listens to nothing while disabled', () => {
    const listen = vi.spyOn(window, 'addEventListener');
    layout.scrollY = 1300;
    const { rerender } = render(<Page enabled={false} />);
    expect(listen.mock.calls.map(([type]) => type).filter((type) => /scroll|resize/.test(type))).toEqual([]);
    expect(current()).toBe(0);
    expect(marks()).toBe('');

    rerender(<Page />);
    expect(current()).toBe(2);
    rerender(<Page enabled={false} />);
    expect(current()).toBe(0);
    expect(marks()).toBe('');
  });

  it('listens to scrolling once, passively, and asks for one frame per turn', () => {
    const listen = vi.spyOn(window, 'addEventListener');
    const frames = vi.fn(() => 7);
    render(<Page hasRail={false} />);
    const scrolling = listen.mock.calls.filter(([type]) => type === 'scroll');
    expect(scrolling).toHaveLength(1);
    expect(scrolling[0][2]).toEqual({ passive: true });

    vi.stubGlobal('requestAnimationFrame', frames);
    scrollTo(100);
    scrollTo(200);
    scrollTo(300);
    expect(frames).toHaveBeenCalledTimes(1);
  });

  it('removes its listeners on unmount', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<Page />);
    vi.stubGlobal('requestAnimationFrame', () => 7);
    scrollTo(100);
    unmount();
    expect(remove.mock.calls.map(([type]) => type)).toEqual(expect.arrayContaining(['scroll', 'resize']));
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7);
  });
});
