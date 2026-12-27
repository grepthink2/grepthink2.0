import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSectionScroll } from '../useSectionScroll';

const IDS = ['one', 'two', 'three'];

// The page the hook reads: three sections, a window 800px tall and 2000px of scrolling.
const layout = { tops: {} as Record<string, number>, scrollHeight: 0, scrollY: 0 };
let resized: Array<() => void> = [];
const scrolledTo = vi.fn();

function scrollTo(y: number) {
  layout.scrollY = y;
  act(() => void window.dispatchEvent(new Event('scroll')));
}

function Page({ enabled = true, ids = IDS }: { enabled?: boolean; ids?: string[] }) {
  const { current } = useSectionScroll(ids, { enabled });
  return (
    <>
      {IDS.map((id) => (
        <section key={id} id={id} />
      ))}
      <output>{current}</output>
    </>
  );
}

const current = () => Number(screen.getByRole('status').textContent);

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
  });

  it('leaves the reader where they are when the page grows below them', () => {
    render(<Page />);
    scrollTo(1300);
    layout.scrollHeight = 4800;
    act(() => resized.forEach((callback) => callback()));
    expect(current()).toBe(2);
    expect(scrolledTo).not.toHaveBeenCalled();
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
  });

  // One resize can change the layout and make the window a phone's.
  it('keeps that place when it is disabled in the same step', () => {
    const { rerender } = render(<Page />);
    scrollTo(1500);
    vi.stubGlobal('requestAnimationFrame', () => 7); // the resize's frame has not come yet
    layout.tops = { one: 0, two: 1200, three: 2400 };
    layout.scrollHeight = 4400;
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(scrolledTo).not.toHaveBeenCalled();
    rerender(<Page enabled={false} />);
    expect(scrolledTo).toHaveBeenCalledExactlyOnceWith(0, 2300);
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
    scrollTo(400);
    expect(current()).toBe(0); // the second section starts at 440
    vi.stubGlobal('innerHeight', 1000);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(current()).toBe(1); // and now at 350
  });

  it('gives a missing section the place of the one above it', () => {
    render(<Page ids={['one', 'two', 'gone', 'three']} />);
    scrollTo(439);
    expect(current()).toBe(0);
    scrollTo(440);
    expect(current()).toBe(2);
    scrollTo(1240);
    expect(current()).toBe(3);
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

    rerender(<Page />);
    expect(current()).toBe(2);
    rerender(<Page enabled={false} />);
    expect(current()).toBe(0);
  });

  it('listens to scrolling once, passively, and asks for one frame per turn', () => {
    const listen = vi.spyOn(window, 'addEventListener');
    const frames = vi.fn(() => 7);
    render(<Page />);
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
