import { useRef } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import '../../analytics.scss';
import { useDrawIn, type DrawnCharts } from '../useDrawIn';

function Chart({ marks = 3, ready, drawn, from = 'left' }: { marks?: number; ready?: boolean; drawn?: DrawnCharts; from?: 'left' | 'bottom' }) {
  const ref = useRef<HTMLDivElement>(null);
  useDrawIn(ref, { from, ready, id: 'chart', drawn });
  return (
    <div ref={ref} className="root">
      <i className="axis" />
      {Array.from({ length: marks }, (_, i) => <b key={i} className="gt-draw" />)}
    </div>
  );
}

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  motion = stubMotion();
});
afterEach(() => {
  motion.restore();
  vi.unstubAllGlobals();
});

describe('useDrawIn', () => {
  it('uncovers each mark, and nothing else, in the stagger’s order at the tokens’ values', () => {
    render(<Chart />);
    expect(motion.played.map(({ el }) => el.className)).toEqual(['gt-draw', 'gt-draw', 'gt-draw']);
    expect(motion.played.map(({ timing }) => timing.delay)).toEqual([0, 60, 90]);
    expect(motion.played[0].timing).toMatchObject({ duration: 400, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'backwards' });
    expect(motion.played[0].frames).toEqual([
      { clipPath: 'inset(-10px calc(100% + 10px) -10px -10px)' }, { clipPath: 'inset(-10px)' },
    ]);
  });

  it('goes up from the baseline', () => {
    render(<Chart from="bottom" />);
    expect(motion.played[0].frames[0]).toEqual({ clipPath: 'inset(calc(100% + 10px) -10px -10px -10px)' });
  });

  it('waits for its first data, then draws once: a new mark and another render draw nothing', () => {
    const { rerender } = render(<Chart ready={false} />);
    expect(motion.played).toHaveLength(0);
    rerender(<Chart ready />);
    expect(motion.played).toHaveLength(3);
    rerender(<Chart ready={false} />);
    rerender(<Chart ready marks={5} />);
    expect(motion.played).toHaveLength(3);
  });

  it('does not draw again where the page remembers it', () => {
    const drawn: DrawnCharts = new Set();
    render(<Chart drawn={drawn} />).unmount();
    render(<Chart drawn={drawn} />);
    expect(motion.played).toHaveLength(3);
  });

  it('under the window, keeps its marks out of sight until it is reached, a later one too', () => {
    let reach = () => {};
    vi.stubGlobal('IntersectionObserver', class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        reach = () => callback([{ isIntersecting: true }]);
      }
    });
    const { container, rerender } = render(<Chart />);
    const root = container.querySelector('.root');
    expect(root).toHaveAttribute('data-undrawn');
    expect(cssRules('[data-undrawn] .gt-draw')[0].opacity).toBe('0');
    expect(cssRules('[data-undrawn] .gt-draw')[0].visibility).toBe('');
    rerender(<Chart marks={4} />);
    act(() => reach());
    expect(root).not.toHaveAttribute('data-undrawn');
    expect(motion.played).toHaveLength(4);
  });

  it('is there at once under reduced motion', () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    const { container } = render(<Chart />);
    expect(motion.played).toHaveLength(0);
    expect(container.querySelector('.root')).not.toHaveAttribute('data-undrawn');
  });
});
