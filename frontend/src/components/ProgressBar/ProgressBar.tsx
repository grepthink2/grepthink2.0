import { useLayoutEffect, useRef, type HTMLAttributes, type Ref } from 'react';
import { canAnimate, motionTokens, play } from '@/components/hooks/motion';
import { whenOnScreen } from '@/components/hooks/whenOnScreen';
import './ProgressBar.scss';

export interface ProgressBarProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'role'> {
  value: number;
  /** @default 100 */
  max?: number;
  /** @default 'primary' */
  tone?: 'primary' | 'blue' | 'warning' | 'error';
  /** The track's height: 4 / 8 / 12 (an `inline` bar is always 4). @default 'md' */
  size?: 'sm' | 'md' | 'lg';
  /** Shows the % readout. @default false */
  showLabel?: boolean;
  /** The visible label, and the bar's accessible name. */
  label?: string;
  /** `aria-valuetext`, when "68%" is not the meaningful reading ("5 of 8 tasks"). */
  valueText?: string;
  /** The 4px bar with no head, for table cells, story cards and the sprint picker. @default false */
  inline?: boolean;
  /** Hidden from assistive tech: the number is printed beside it. @default false */
  decorative?: boolean;
  /** `role="meter"`, for a measurement (a contribution share) rather than progress toward done. @default false */
  meter?: boolean;
  /** It was drawn on an earlier visit to its tab: it mounts at its value. A later change still draws. @default false */
  still?: boolean;
  /**
   * Set on the bar itself from `meter`, `decorative`, `value`, `max`, `valueText` and `label`. JSX takes
   * any hyphenated prop a type leaves out, so these are declared `never` rather than only omitted.
   */
  role?: never;
  'aria-valuenow'?: never;
  'aria-valuemin'?: never;
  'aria-valuemax'?: never;
  'aria-valuetext'?: never;
  'aria-label'?: never;
  'aria-hidden'?: never;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Draws the fill from 0 the first time it is on screen, and from the old width to the new one when it changes. A change
 * in the middle of a draw goes on from the width it had.
 */
function useDrawnWidth(pct: number, still: boolean) {
  const fillRef = useRef<HTMLDivElement>(null);
  const bar = useRef<{ pct: number; drawn: boolean; draw: Animation | null }>({ pct, drawn: still, draw: null });

  const draw = useRef((from: number) => {
    const fill = fillRef.current;
    const own = bar.current;
    own.draw?.cancel();
    own.draw = null;
    if (!fill || from === own.pct) return;
    const { on, ms, ease } = motionTokens();
    own.draw = play(fill, [{ width: `${from}%` }, { width: `${own.pct}%` }], { duration: ms.slow * on, easing: ease.glide });
  });

  // Before the effect that starts the first draw, which then has nothing left to change.
  useLayoutEffect(() => {
    const own = bar.current;
    if (own.pct === pct) return;
    const fill = fillRef.current;
    const track = own.draw?.playState === 'running' ? fill?.parentElement?.getBoundingClientRect().width : 0;
    const from = fill && track ? (fill.getBoundingClientRect().width / track) * 100 : own.pct;
    own.pct = pct;
    if (own.drawn) draw.current(from);
  }, [pct]);

  useLayoutEffect(() => {
    const fill = fillRef.current;
    if (!fill) return undefined;
    const own = bar.current;
    if (own.drawn) return undefined;
    const cancel = whenOnScreen(fill, () => {
      own.drawn = true;
      fill.style.visibility = '';
      draw.current(0);
    });
    // Out of sight until it is reached, which the observer says a frame late.
    if (!own.drawn && canAnimate() && motionTokens().on) fill.style.visibility = 'hidden';
    return () => {
      cancel();
      fill.style.visibility = '';
    };
  }, []);

  return fillRef;
}

/**
 * Progress toward done, or a measurement, ported from design/components/display/ProgressBar.jsx. A
 * label and % head (hidden from assistive tech: the bar carries the name and value) over a 4, 8 or
 * 12px track, filled green, blue, amber or red; `inline` is the 4px bar with no head. The track is a
 * `progressbar`, or a `meter` with `meter`, named by `label` ("Progress" without one), with
 * `aria-valuenow` against `max` and `valueText` as its reading; `decorative` hides it, for a bar with
 * its number printed beside it. The fill's width is clamped to 0–100%. It draws from 0 the first time it is on screen, and
 * from the old value to the new when that changes; the value it reports is the new one at once.
 *
 * The value the bar reports is clamped between 0 and `max` as well, as ARIA asks, and not rounded
 * (ARIA takes decimals); a value that is not a finite number (a 0/0 rate) draws and reads as 0. Native
 * props and `ref` reach the root.
 */
export function ProgressBar({
  value, max = 100, tone = 'primary', size = 'md', showLabel = false, label, valueText, inline = false,
  decorative = false, meter = false, still = false, className = '', ref, ...rest
}: ProgressBarProps) {
  const shown = Number.isFinite(value) ? value : 0;
  const pct = Math.max(0, Math.min(100, (shown / (max || 1)) * 100));
  const fillRef = useDrawnWidth(pct, still);
  const track = (
    <div
      className="gt-progress__track"
      role={decorative ? undefined : meter ? 'meter' : 'progressbar'}
      aria-valuenow={decorative ? undefined : Math.min(Math.max(shown, 0), max)}
      aria-valuemin={decorative ? undefined : 0}
      aria-valuemax={decorative ? undefined : max}
      aria-valuetext={decorative ? undefined : valueText}
      aria-label={decorative ? undefined : label || 'Progress'}
      aria-hidden={decorative || undefined}
    >
      <div ref={fillRef} className={`gt-progress__fill gt-progress__fill--${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
  if (inline) {
    return (
      <div {...rest} ref={ref} className={['gt-progress', 'gt-progress--inline', className].filter(Boolean).join(' ')}>
        {track}
      </div>
    );
  }
  return (
    <div {...rest} ref={ref} className={['gt-progress', `gt-progress--${size}`, className].filter(Boolean).join(' ')}>
      {(label || showLabel) && (
        <div className="gt-progress__head" aria-hidden="true">
          {label && <span className="gt-progress__label">{label}</span>}
          {showLabel && <span className="gt-progress__pct">{Math.round(pct)}%</span>}
        </div>
      )}
      {track}
    </div>
  );
}
