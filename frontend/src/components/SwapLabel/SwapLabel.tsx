import type { ReactNode } from 'react';
import { Layers } from './layers';
import './SwapLabel.scss';

export interface SwapLabelProps {
  /** Names the label on show. A new value crossfades. */
  name: string;
  /** Every label it can show, so the width never changes. */
  widest?: readonly ReactNode[];
  children: ReactNode;
}

/**
 * A label that changes in place: "Copy" to "Copied", a badge the clock flips. The old one fades out over the new one,
 * in one grid cell. Assistive technology reads the new label alone, from the first frame, and never the ones that
 * only hold the width.
 */
export function SwapLabel({ name, widest = [], children }: SwapLabelProps): ReactNode {
  return (
    <span className="gt-swap">
      {widest.map((label, i) => (
        <span key={i} className="gt-swap__layer gt-swap__layer--reserve" aria-hidden="true">{label}</span>
      ))}
      <Layers name={name}>{children}</Layers>
    </span>
  );
}

/** A tick whose stroke draws once when it mounts. `still` shows it drawn. Hidden from assistive technology. */
export function DrawnCheck({ size = 16, still = false, className = '' }: { size?: number; still?: boolean; className?: string }): ReactNode {
  return (
    <svg
      className={['gt-drawn-check', still ? '' : 'gt-drawn-check--draws', className].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 12l5 5L20 6" pathLength={1} />
    </svg>
  );
}
