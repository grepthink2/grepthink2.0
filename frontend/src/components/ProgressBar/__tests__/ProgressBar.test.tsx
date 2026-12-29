import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import { ProgressBar } from '../ProgressBar';

const fill = (container: HTMLElement) => container.querySelector<HTMLElement>('.gt-progress__fill')!;

describe('ProgressBar', () => {
  it('is a progressbar with value attributes and a name', () => {
    const { container } = render(<ProgressBar value={62} label="Points done" />);
    const bar = screen.getByRole('progressbar', { name: 'Points done' });
    expect(bar).toHaveClass('gt-progress__track');
    expect(bar).toHaveAttribute('aria-valuenow', '62');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
    expect(bar).not.toHaveAttribute('aria-valuetext');
    expect(bar).not.toHaveAttribute('aria-hidden');
    expect(fill(container)).toHaveStyle({ width: '62%' });
    expect(fill(container).parentElement).toBe(bar);
    // The label shows above the bar, with no readout unless asked.
    expect(screen.getByText('Points done')).toHaveClass('gt-progress__label');
    expect(container.querySelector('.gt-progress__pct')).toBeNull();
  });

  it('measures against max, and says the reading in valueText', () => {
    const { container } = render(<ProgressBar value={5} max={8} label="Tasks done" valueText="5 of 8 tasks" />);
    const bar = screen.getByRole('progressbar', { name: 'Tasks done' });
    expect(bar).toHaveAttribute('aria-valuenow', '5');
    expect(bar).toHaveAttribute('aria-valuemax', '8');
    expect(bar).toHaveAttribute('aria-valuetext', '5 of 8 tasks');
    expect(fill(container)).toHaveStyle({ width: '62.5%' });
  });

  it('clamps to 0–100%, and keeps the value it reports between the ends', () => {
    const { container, rerender } = render(<ProgressBar value={140} label="Over" />);
    expect(fill(container)).toHaveStyle({ width: '100%' });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    rerender(<ProgressBar value={-10} label="Under" />);
    expect(fill(container)).toHaveStyle({ width: '0%' });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    rerender(<ProgressBar value={9} max={8} label="Over" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '8');
    // A max of 0 measures against 1, so nothing divides by zero.
    rerender(<ProgressBar value={0} max={0} label="Empty" />);
    expect(fill(container)).toHaveStyle({ width: '0%' });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  it('reports its value as it is, decimals and all, without rounding', () => {
    const { container, rerender } = render(<ProgressBar value={0.62} max={1} label="Share" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0.62');
    expect(fill(container)).toHaveStyle({ width: '62%' });
    rerender(<ProgressBar value={2.5} max={5} label="Points" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2.5');
    expect(fill(container)).toHaveStyle({ width: '50%' });
  });

  it('draws and reports a value that is not a finite number (a 0/0 rate) as 0', () => {
    const { container, rerender } = render(<ProgressBar value={NaN} label="On time" showLabel />);
    expect(fill(container)).toHaveStyle({ width: '0%' });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('0%')).toHaveClass('gt-progress__pct');
    rerender(<ProgressBar value={Infinity} label="On time" />);
    expect(fill(container)).toHaveStyle({ width: '0%' });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  it('is named Progress without a label, and shows no head', () => {
    const { container } = render(<ProgressBar value={30} />);
    expect(screen.getByRole('progressbar', { name: 'Progress' })).toBeInTheDocument();
    expect(container.querySelector('.gt-progress__head')).toBeNull();
  });

  it('shows the label and the % readout in a head the bar speaks for', () => {
    const { container } = render(<ProgressBar value={68} label="Sprint 3" showLabel valueText="17 of 25 points" />);
    const head = container.querySelector('.gt-progress__head')!;
    expect(head).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Sprint 3')).toHaveClass('gt-progress__label');
    expect(screen.getByText('68%')).toHaveClass('gt-progress__pct');
    expect(head.nextElementSibling).toBe(screen.getByRole('progressbar', { name: 'Sprint 3' }));
  });

  it('shows the readout alone, rounded, with showLabel and no label', () => {
    const { container } = render(<ProgressBar value={2} max={3} showLabel />);
    expect(screen.getByText('67%')).toHaveClass('gt-progress__pct');
    expect(container.querySelector('.gt-progress__label')).toBeNull();
  });

  it('is a meter for a measurement', () => {
    render(<ProgressBar value={25} label="Contribution" meter showLabel tone="blue" />);
    const meter = screen.getByRole('meter', { name: 'Contribution' });
    expect(meter).toHaveAttribute('aria-valuenow', '25');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('a decorative meter is hidden', () => {
    const { container } = render(<ProgressBar inline decorative value={5} max={8} label="Tasks" />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar', { hidden: true })).not.toBeInTheDocument();
    const track = container.querySelector('.gt-progress__track')!;
    expect(track).toHaveAttribute('aria-hidden', 'true');
    for (const attribute of ['role', 'aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'aria-label']) {
      expect(track).not.toHaveAttribute(attribute);
    }
    expect(fill(container)).toHaveStyle({ width: '62.5%' });
    // A decorative full bar hides its head too, as always.
    const { container: full } = render(<ProgressBar decorative value={5} label="Sprint 3" showLabel />);
    expect(full.querySelector('.gt-progress__head')).toHaveAttribute('aria-hidden', 'true');
    expect(full.querySelector('.gt-progress__track')).toHaveAttribute('aria-hidden', 'true');
  });

  it('the inline bar has no head and no size, and keeps a least width beside its text', () => {
    const { container } = render(<ProgressBar inline value={50} label="Sprint" showLabel size="lg" />);
    const root = container.firstChild as HTMLElement;
    expect(root).toHaveClass('gt-progress', 'gt-progress--inline');
    expect(root).not.toHaveClass('gt-progress--lg');
    expect(container.querySelector('.gt-progress__head')).toBeNull();
    // Not decorative, it is still a named progressbar.
    expect(screen.getByRole('progressbar', { name: 'Sprint' })).toBeInTheDocument();
    expect(cssRules('.gt-progress--inline')[0].getPropertyValue('min-width')).toBe('40px');
  });

  it('takes its size and tone', () => {
    const { container, rerender } = render(<ProgressBar value={10} />);
    const root = container.firstChild as HTMLElement;
    expect(root).toHaveClass('gt-progress--md');
    expect(fill(container)).toHaveClass('gt-progress__fill--primary');
    for (const size of ['sm', 'lg'] as const) {
      rerender(<ProgressBar value={10} size={size} />);
      expect(root).toHaveClass(`gt-progress--${size}`);
    }
    for (const tone of ['blue', 'warning', 'error'] as const) {
      rerender(<ProgressBar value={10} tone={tone} />);
      expect(fill(container)).toHaveClass(`gt-progress__fill--${tone}`);
    }
  });

  it('passes className, native props and ref to its root, and keeps the bar’s role and values to itself', () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(<ProgressBar value={10} className="x" data-key="p" ref={ref} />);
    expect(ref.current).toBe(container.firstChild);
    expect(ref.current).toHaveClass('gt-progress', 'x');
    expect(ref.current).toHaveAttribute('data-key', 'p');

    // @ts-expect-error: meter and decorative decide the role
    const roled = <ProgressBar value={1} role="img" />;
    // @ts-expect-error: value decides aria-valuenow
    const now = <ProgressBar value={1} aria-valuenow={5} />;
    // @ts-expect-error: label names the bar
    const named = <ProgressBar value={1} aria-label="Other" />;
    // @ts-expect-error: decorative hides the bar
    const hidden = <ProgressBar value={1} aria-hidden />;
    expect([roled, now, named, hidden]).toHaveLength(4);
  });
});

describe('ProgressBar, drawing', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => {
    motion.restore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const widths = () => motion.played.map(({ frames }) => frames.map((frame) => frame.width));

  it('draws from 0, then from the old value to the new, which it reports at once', () => {
    const { rerender } = render(<ProgressBar value={40} />);
    rerender(<ProgressBar value={60} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '60');
    expect(widths()).toEqual([['0%', '40%'], ['40%', '60%']]);
    expect(motion.played[1].timing).toEqual({ duration: 400, easing: 'cubic-bezier(.4, 0, .2, 1)' });
  });

  it('still, mounts at its value, and draws a later change', () => {
    const { container, rerender } = render(<ProgressBar value={40} still />);
    expect(motion.played).toEqual([]);
    expect(fill(container).style.width).toBe('40%');
    rerender(<ProgressBar value={60} still />);
    expect(widths()).toEqual([['40%', '60%']]);
  });

  it('plays nothing for the same value, or for an empty bar', () => {
    const { rerender } = render(<ProgressBar value={40} />);
    rerender(<ProgressBar value={40} tone="blue" />);
    rerender(<ProgressBar value={80} max={200} />);
    expect(motion.played).toHaveLength(1);
    render(<ProgressBar value={0} />);
    expect(motion.played).toHaveLength(1);
  });

  it('changed in the middle of a draw, goes on from the width on screen', () => {
    const { container, rerender } = render(<ProgressBar value={40} />);
    const draw = { playState: 'running', cancel: vi.fn() };
    vi.spyOn(Element.prototype, 'animate').mockReturnValueOnce(draw as unknown as Animation);
    rerender(<ProgressBar value={60} />);
    fill(container).getBoundingClientRect = () => ({ width: 100 }) as DOMRect;
    fill(container).parentElement!.getBoundingClientRect = () => ({ width: 200 }) as DOMRect;
    rerender(<ProgressBar value={90} />);
    expect(draw.cancel).toHaveBeenCalled();
    expect(widths().at(-1)).toEqual(['50%', '90%']);
  });

  it('under the window, waits, and draws the value it has when it is reached', () => {
    let reach = () => {};
    vi.stubGlobal('IntersectionObserver', class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        reach = () => callback([{ isIntersecting: true }]);
      }
    });
    const { container, rerender } = render(<ProgressBar value={40} />);
    rerender(<ProgressBar value={60} />);
    expect(motion.played).toEqual([]);
    expect(fill(container).style.visibility).toBe('hidden');
    reach();
    expect(fill(container).style.visibility).toBe('');
    expect(widths()).toEqual([['0%', '60%']]);
  });

  it('is there at once under reduced motion', () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    const { rerender } = render(<ProgressBar value={40} />);
    rerender(<ProgressBar value={60} />);
    expect(motion.played).toEqual([]);
  });
});
