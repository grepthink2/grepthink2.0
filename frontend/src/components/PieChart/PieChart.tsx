import { useId, useLayoutEffect, useRef, useState } from 'react';
import { canAnimate, settled } from '@/components/hooks/motion';
import { whenOnScreen } from '@/components/hooks/whenOnScreen';
import { usePresence } from '@/components/hooks/usePresence';
import './PieChart.scss';

export interface PieSlice {
  key: string;
  label: string;
  value: number;
  /** A token string, such as `var(--gt-chart-1)`, so the slice follows the theme. */
  color: string;
}

export interface PieChartProps {
  /** In order, clockwise from 12 o'clock. A slice of 0 is not drawn. */
  slices: PieSlice[];
  /** The square's side in px. The radius is `size / 2 - 10`. */
  size: number;
  /** The chart's name, e.g. "Class Roster Status". The slices' names and values follow it for a screen reader. */
  label: string;
  /** The data is there. The pie draws the first time this is true and the chart is on screen. @default true */
  ready?: boolean;
  /** Whole from the first frame, for a pie that mounts again where it has already drawn. @default false */
  still?: boolean;
  /** Shows a slice's dot, name and value while the pointer is on it. @default false */
  tooltip?: boolean;
  className?: string;
}

/** The air around the pie, in px. */
const MARGIN = 10;

interface Arc {
  slice: PieSlice;
  /** Where it starts and ends, as shares of the whole turn. */
  from: number;
  to: number;
}

/** The slices that are drawn, each starting where the last one ended. */
function arcsOf(slices: PieSlice[]): Arc[] {
  const drawn = slices.filter((slice) => slice.value > 0);
  const total = drawn.reduce((sum, slice) => sum + slice.value, 0);
  let sum = 0;
  return drawn.map((slice) => {
    const from = sum / total;
    sum += slice.value;
    return { slice, from, to: sum / total };
  });
}

/** The point at `share` of a clockwise turn from 12 o'clock. */
function pointAt(share: number, centre: number, radius: number): [number, number] {
  const angle = share * 2 * Math.PI;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return [round(centre + radius * Math.sin(angle)), round(centre - radius * Math.cos(angle))];
}

/**
 * Draws the pie once: `waiting` until it has something to draw and is on screen, `drawing` while the mask uncovers it,
 * then `whole` for good. Where there are no animations (the unit tests) it is whole from the start.
 */
function useDrawnOnce(drawable: boolean, still: boolean) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sweepRef = useRef<SVGCircleElement>(null);
  const [phase, setPhase] = useState<'waiting' | 'drawing' | 'whole'>(() => (still || !canAnimate() ? 'whole' : 'waiting'));

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (phase !== 'waiting' || !drawable || !root) return undefined;
    return whenOnScreen(root, () => {
      // Reading a style makes the covered pie the state the transition starts from.
      if (sweepRef.current) void getComputedStyle(sweepRef.current).strokeDashoffset;
      setPhase('drawing');
    });
  }, [phase, drawable]);

  useLayoutEffect(() => {
    const sweep = sweepRef.current;
    if (phase !== 'drawing' || !sweep) return undefined;
    let current = true;
    void settled(sweep).then(() => {
      if (current) setPhase('whole');
    });
    return () => {
      current = false;
    };
  }, [phase]);

  return { phase, rootRef, sweepRef };
}

/**
 * Shares of one whole, as slices from 12 o'clock, clockwise, in the order given and the colours given. The first time
 * it has data and is on screen, a mask uncovers it along the same way; after that new values take their places at once.
 * Until `ready`, and while every value is 0, it is an empty ring, which spends no drawing.
 *
 * The chart is one image to a screen reader, named by `label` and every slice. The tip is for the pointer only, so a
 * caller prints the same names and values in a legend beside it.
 */
export function PieChart({
  slices, size, label, ready = true, still = false, tooltip = false, className = '',
}: PieChartProps) {
  const maskId = useId();
  const [hovered, setHovered] = useState<string | null>(null);
  // Data that goes away for a moment (another class loads) leaves the pie as it is.
  const [known, setKnown] = useState(ready);
  if (ready && !known) setKnown(true);

  const arcs = known ? arcsOf(slices) : [];
  // A slice that goes from under the pointer sends no leave: it must not bring its tip along when it comes back.
  if (hovered !== null && !arcs.some(({ slice }) => slice.key === hovered)) setHovered(null);
  const { phase, rootRef, sweepRef } = useDrawnOnce(ready && arcs.length > 0, still);

  const centre = size / 2;
  const radius = centre - MARGIN;
  const over = tooltip ? hovered : null;
  const pointer = (key: string) => (tooltip ? {
    onPointerEnter: () => setHovered(key),
    onPointerLeave: () => setHovered((now) => (now === key ? null : now)),
  } : {});
  // Half as wide as the stroke that covers the pie from the centre to just past the slices' own stroke.
  const sweep = (radius + 1) / 2;
  const name = known && slices.length > 0
    ? `${label}: ${slices.map((slice) => `${slice.label} ${slice.value}`).join(', ')}`
    : label;

  return (
    <div ref={rootRef} className={['gt-pie', className].filter(Boolean).join(' ')} style={{ width: size }}>
      <svg className="gt-pie__svg" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={name}>
        {phase !== 'whole' && (
          <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
            <circle
              ref={sweepRef}
              className={`gt-pie__sweep${phase === 'drawing' ? ' gt-pie__sweep--drawn' : ''}`}
              cx={centre}
              cy={centre}
              r={sweep}
              pathLength={100}
              strokeWidth={sweep * 2}
              transform={`rotate(-90 ${centre} ${centre})`}
            />
          </mask>
        )}
        {arcs.length === 0 && <circle className="gt-pie__empty" cx={centre} cy={centre} r={radius - 0.5} />}
        <g mask={phase === 'whole' ? undefined : `url(#${maskId})`}>
          {arcs.map(({ slice, from, to }) => {
            const paint = { className: 'gt-pie__slice', fill: slice.color, stroke: 'var(--gt-surface)', ...pointer(slice.key) };
            // An arc that ends where it starts paints nothing, so the whole is a circle.
            if (arcs.length === 1) return <circle key={slice.key} {...paint} cx={centre} cy={centre} r={radius} />;
            const [x1, y1] = pointAt(from, centre, radius);
            const [x2, y2] = pointAt(to, centre, radius);
            return (
              <path
                key={slice.key}
                {...paint}
                d={`M${centre} ${centre}L${x1} ${y1}A${radius} ${radius} 0 ${to - from > 0.5 ? 1 : 0} 1 ${x2} ${y2}Z`}
              />
            );
          })}
        </g>
      </svg>
      {/* One tip a slice: the last one fades where it is while the next one fades in. */}
      {tooltip && arcs.map(({ slice, from, to }) => {
        const [x, y] = arcs.length === 1 ? [centre, centre] : pointAt((from + to) / 2, centre, radius);
        return <SliceTip key={slice.key} slice={slice} open={over === slice.key} x={(x / size) * 100} y={(y / size) * 100} />;
      })}
    </div>
  );
}

/**
 * Its place is a point of the chart, in percent. The tip moves back by the same share of its own size, so wherever the
 * point is, the tip ends inside the chart.
 */
function SliceTip({ slice, open, x, y }: { slice: PieSlice; open: boolean; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(open, ref);
  if (!mounted) return null;
  return (
    <div
      ref={ref}
      className={`gt-pie__tip${leaving ? ' gt-pie__tip--leaving' : ''}`}
      style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-${x}%, -${y}%)` }}
      aria-hidden="true"
    >
      <span className="gt-pie__tip-dot" style={{ backgroundColor: slice.color }} />
      <span className="gt-pie__tip-label">{slice.label}</span>
      <span className="gt-pie__tip-value">{slice.value}</span>
    </div>
  );
}
