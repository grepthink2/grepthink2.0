import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { stubMotion } from '@/test/motion';
import { useGlideHeight } from '../useGlideHeight';

// jsdom lays nothing out, so the sheet's height is given.
let height = 0;
function Sheet({ tab, shown = true }: { tab?: string; shown?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useGlideHeight(ref, tab);
  return shown ? <div ref={ref} data-testid="sheet" /> : null;
}

let motion: ReturnType<typeof stubMotion>;
let resized: (() => void)[];
beforeEach(() => {
  motion = stubMotion();
  resized = [];
  height = 200;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ height }) as DOMRect);
  vi.stubGlobal('ResizeObserver', class {
    observe = vi.fn();
    disconnect = vi.fn();
    constructor(callback: () => void) {
      resized.push(callback);
    }
  });
});
afterEach(() => {
  motion.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const heights = () => motion.played.map(({ frames }) => frames.map((frame) => frame.height));

describe('useGlideHeight', () => {
  it('plays once from the last height to the new one, and marks the sheet meanwhile', async () => {
    const { rerender } = render(<Sheet tab="a" />);
    height = 320;
    rerender(<Sheet tab="b" />);
    rerender(<Sheet tab="b" />);
    expect(heights()).toEqual([['200px', '320px']]);
    expect(motion.played[0].timing).toEqual({ duration: 240, easing: 'cubic-bezier(.4, 0, .2, 1)' });
    expect(screen.getByTestId('sheet')).toHaveAttribute('data-gliding');
    await motion.finish();
    expect(screen.getByTestId('sheet')).not.toHaveAttribute('data-gliding');
  });

  it('starts from the height on screen: content that grew, or a glide under way', () => {
    const { rerender } = render(<Sheet tab="a" />);
    height = 260;
    resized[0]();
    height = 320;
    rerender(<Sheet tab="b" />);
    height = 290;
    resized[0]();
    height = 200;
    rerender(<Sheet tab="a" />);
    expect(heights()).toEqual([['260px', '320px'], ['290px', '200px']]);
  });

  it('keeps the mark when a second glide replaces the first', async () => {
    const { rerender } = render(<Sheet tab="a" />);
    height = 320;
    rerender(<Sheet tab="b" />);
    height = 400;
    rerender(<Sheet tab="c" />);
    await Promise.resolve();
    expect(screen.getByTestId('sheet')).toHaveAttribute('data-gliding');
    await motion.finish();
    expect(screen.getByTestId('sheet')).not.toHaveAttribute('data-gliding');
  });

  it.each([
    ['a height that changes without a new key', 'a', 320],
    ['a new key with the same height', 'b', 200],
    ['no key', undefined, 320],
  ])('plays nothing for %s', (_, tab, next) => {
    const { rerender } = render(<Sheet tab="a" />);
    height = next;
    rerender(<Sheet tab={tab} />);
    expect(motion.played).toEqual([]);
  });

  it('starts afresh for a sheet that closed and opened again', () => {
    const { rerender } = render(<Sheet tab="a" />);
    rerender(<Sheet tab="a" shown={false} />);
    height = 320;
    rerender(<Sheet tab="b" />);
    expect(motion.played).toEqual([]);
  });

  it('plays nothing under reduced motion', () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    const { rerender } = render(<Sheet tab="a" />);
    height = 320;
    rerender(<Sheet tab="b" />);
    expect(motion.played).toEqual([]);
    expect(screen.getByTestId('sheet')).not.toHaveAttribute('data-gliding');
  });

  it('works where the browser has no ResizeObserver', () => {
    vi.unstubAllGlobals();
    const { rerender } = render(<Sheet tab="a" />);
    height = 320;
    rerender(<Sheet tab="b" />);
    expect(heights()).toEqual([['200px', '320px']]);
  });
});
