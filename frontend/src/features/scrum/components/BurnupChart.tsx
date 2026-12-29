import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { canAnimate, motionTokens, play } from '@/components/hooks/motion';
import { whenOnScreen } from '@/components/hooks/whenOnScreen';
import type { ApiScrumBurnupUnit } from '@/lib/api';
import { H, W, seriesPoints } from '../utils/burnupGeometry';

/** How the chart names its unit: in the stat ("13/18 pts", "13/18 h") and the plot's accessible name. */
const UNIT_NAMES: Record<ApiScrumBurnupUnit, { short: string; long: string }> = {
  points: { short: 'pts', long: 'points' },
  hours: { short: 'h', long: 'hours' },
};

interface Props {
  /** X labels — days within a sprint, or S1…Sn cumulatively. */
  labels: string[];
  /** Total scope at each step (steps up when scope grows), in `unit`. */
  scope: number[];
  /** Completed at each step, in `unit`. */
  completed: number[];
  /** What the series count: the tasks' points or their whole-hour estimates. */
  unit: ApiScrumBurnupUnit;
  height?: number;
  title?: string;
  subtitle?: string | null;
  /** A line under the head, such as a note that the chart holds imported work. */
  note?: string;
  /** It drew on an earlier visit to its tab: it mounts drawn. @default false */
  still?: boolean;
  /** It has begun to draw, for a page that mounts it again to remember. */
  onDrawn?: () => void;
}

/**
 * Uncovers the marks from the left, once, when they are first on screen. A clip over all three, because their strokes do
 * not scale with the chart and so cannot draw by a dash.
 */
function useDrawnMarks(still: boolean, onDrawn?: () => void) {
  const ref = useRef<SVGSVGElement>(null);
  const isStill = useEffectEvent(() => still);
  const drawn = useEffectEvent(() => onDrawn?.());
  useLayoutEffect(() => {
    const marks = ref.current;
    if (!marks || isStill()) return undefined;
    let reached = false;
    const { on, ms, ease } = motionTokens();
    const cancel = whenOnScreen(marks, () => {
      reached = true;
      marks.style.visibility = '';
      play(marks, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: ms.slow * on, easing: ease.glide });
      drawn();
    });
    // Out of sight until it is reached, which the observer says a frame late.
    if (!reached && canAnimate() && on) marks.style.visibility = 'hidden';
    return () => {
      cancel();
      marks.style.visibility = '';
    };
  }, []);
  return ref;
}

/**
 * Burnup — completed work (green line over a soft area) climbing toward
 * scope (dashed gray). Hand-rolled SVG: token-driven, no chart lib.
 *
 * The marks draw once, left to right along the time axis, the first time the chart is on screen; the axes,
 * the gridlines and the legend are there first. New series (another sprint, another unit) are there at once.
 */
export default function BurnupChart({ labels, scope, completed, unit, height = 150, title, subtitle, note, still = false, onDrawn }: Props) {
  const marksRef = useDrawnMarks(still, onDrawn);
  const steps = Math.max(labels.length, scope.length, completed.length);
  const maxY = Math.max(...scope, ...completed, 1);
  const done = completed[completed.length - 1] ?? 0;
  const total = scope[scope.length - 1] ?? 0;
  const lastX = completed.length > 1 ? ((completed.length - 1) / (steps - 1)) * W : 0;
  const names = UNIT_NAMES[unit];

  return (
    <div className="gt-burnup">
      {(title || subtitle) && (
        <div className="gt-burnup__head">
          <div>
            {title && <span className="gt-burnup__title">{title}</span>}
            {subtitle && <span className="gt-burnup__subtitle">{subtitle}</span>}
          </div>
          <span className="gt-burnup__stat">
            <strong>{done}</strong>/{total} {names.short}
          </span>
        </div>
      )}
      {note && <p className="gt-burnup__note">{note}</p>}

      <div
        className="gt-burnup__plot"
        style={{ height }}
        role="img"
        aria-label={`Burnup: ${done} of ${total} ${names.long} complete`}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} className="gt-burnup__grid" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <svg ref={marksRef} className="gt-burnup__marks" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {completed.length > 0 && (
            <polygon
              points={`0,${H} ${seriesPoints(completed, steps, maxY)} ${lastX},${H}`}
              className="gt-burnup__area"
            />
          )}
          <polyline points={seriesPoints(scope, steps, maxY)} className="gt-burnup__scope" vectorEffect="non-scaling-stroke" />
          <polyline points={seriesPoints(completed, steps, maxY)} className="gt-burnup__line" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>

      <div className="gt-burnup__axis">
        {labels.map((l, i) => <span key={`${i}-${l}`}>{l}</span>)}
      </div>
      <div className="gt-burnup__legend">
        <span><i className="gt-burnup__swatch gt-burnup__swatch--done" /> Completed</span>
        <span><i className="gt-burnup__swatch gt-burnup__swatch--scope" /> Scope</span>
      </div>
    </div>
  );
}
