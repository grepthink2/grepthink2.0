import { useRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import { useStagger } from '../useStagger';

interface Props {
  ready: boolean;
  count?: number;
  items?: string;
  arrivalKey?: string;
}
function List({ ready, count = 5, items, arrivalKey }: Props) {
  const ref = useRef<HTMLUListElement>(null);
  useStagger(ref, ready, { items, arrivalKey });
  return ready ? <ul ref={ref}>{Array.from({ length: count }, (_, i) => <li key={i}><b>{i}</b></li>)}</ul> : <p>Loading</p>;
}

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  motion = stubMotion();
});
afterEach(() => {
  motion.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useStagger', () => {
  it('plays each item from a little below, each gap half the one before', () => {
    const { rerender } = render(<List ready={false} />);
    rerender(<List ready />);
    expect(motion.played.map(({ timing }) => timing.delay)).toEqual([0, 60, 90, 105, 112.5]);
    expect(motion.played.map(({ el }) => el)).toEqual(screen.getAllByRole('listitem'));
    expect(motion.played[0].frames).toEqual([{ offset: 0, opacity: 0, translate: '0px 6px' }]);
    expect(motion.played[0].timing).toEqual({ duration: 240, delay: 0, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
  });

  it('plays once: not when ready turns true again', () => {
    const { rerender } = render(<List ready={false} />);
    rerender(<List ready />);
    rerender(<List ready={false} />);
    rerender(<List ready count={6} />);
    expect(motion.played).toHaveLength(5);
  });

  it('plays again for a new arrivalKey', () => {
    const { rerender } = render(<List ready={false} arrivalKey="a" />);
    rerender(<List ready arrivalKey="a" />);
    rerender(<List ready arrivalKey="b" />);
    expect(motion.played).toHaveLength(10);
  });

  it('does not play a list that is ready on the first render', () => {
    const { rerender } = render(<List ready />);
    rerender(<List ready={false} />);
    rerender(<List ready />);
    expect(motion.played).toEqual([]);
  });

  it('takes its items from the selector', () => {
    const { rerender } = render(<List ready={false} items="b" />);
    rerender(<List ready items="b" />);
    expect(motion.played.map(({ el }) => el.tagName)).toEqual(['B', 'B', 'B', 'B', 'B']);
  });

  it('takes lists that stand side by side as one arrival, each cut at the window on its own', () => {
    function Columns({ ready }: { ready: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      useStagger(ref, ready, { lists: 'ul', items: 'li' });
      return ready ? <div ref={ref}>{['a', 'b'].map((c) => <ul key={c}>{[0, 1, 2].map((i) => <li key={i}>{c + i}</li>)}</ul>)}</div> : null;
    }
    // Two columns of 600px cards: the third of each is under the window, 768px high.
    vi.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const top = Number(this.textContent!.slice(1)) * 600;
      return { top, bottom: top + 600 } as DOMRect;
    });
    const { rerender } = render(<Columns ready={false} />);
    rerender(<Columns ready />);
    expect(motion.played.map(({ el }) => el.textContent)).toEqual(['a0', 'a1', 'b0', 'b1']);
    expect(motion.played.map(({ timing }) => timing.delay)).toEqual([0, 60, 90, 105]);
  });

  it('fades them together under reduced motion, with no delay and no travel', () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    const { rerender } = render(<List ready={false} />);
    rerender(<List ready />);
    expect(motion.played.map(({ timing }) => timing.delay)).toEqual([0, 0, 0, 0, 0]);
    expect(motion.played[4].frames).toEqual([{ offset: 0, opacity: 0, translate: '0px 0px' }]);
    expect(motion.played[4].timing.duration).toBe(240);
  });

  it('does nothing where there are no animations', () => {
    motion.restore();
    const { rerender } = render(<List ready={false} />);
    rerender(<List ready />);
    expect(motion.played).toEqual([]);
    expect(screen.getByRole('list')).not.toHaveAttribute('style', expect.stringContaining('opacity'));
    motion = stubMotion();
  });

  describe('under the window', () => {
    let reach: () => void;
    beforeEach(() => {
      vi.stubGlobal('IntersectionObserver', class {
        observe = vi.fn();
        disconnect = vi.fn();
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          reach = () => callback([{ isIntersecting: true }]);
        }
      });
    });

    it('waits unseen, and plays when it is reached', () => {
      const { rerender } = render(<List ready={false} />);
      rerender(<List ready />);
      const list = screen.getByRole('list');
      expect(motion.played).toEqual([]);
      expect(list.style.opacity).toBe('0');
      act(() => reach());
      expect(list.style.opacity).toBe('');
      expect(motion.played).toHaveLength(5);
    });

    it('is seen again if it stops waiting', () => {
      const { rerender } = render(<List ready={false} arrivalKey="a" />);
      rerender(<List ready arrivalKey="a" />);
      const list = screen.getByRole('list');
      rerender(<List ready={false} arrivalKey="a" />);
      expect(list.style.opacity).toBe('');
      rerender(<List ready arrivalKey="a" />);
      act(() => reach());
      expect(motion.played).toHaveLength(5);
    });
  });

  it('measures and moves only the items in or near the window', () => {
    const measured = vi.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const top = Number(this.textContent) * 100 - 10_000;
      return { top, bottom: top + 100 } as DOMRect;
    });
    const { rerender } = render(<List ready={false} count={300} />);
    rerender(<List ready count={300} />);
    // The window is 768px high: 100px above it to 100px below it.
    expect(motion.played.map(({ el }) => Number(el.textContent))).toEqual([98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108]);
    expect(measured.mock.calls.length).toBeLessThan(25);
  });
});
