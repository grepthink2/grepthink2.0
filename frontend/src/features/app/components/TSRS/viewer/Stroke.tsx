import type { Kind } from './model';

/** How a kind of text is drawn in a graph, as a short sample: thick, dashed or thin. */
export function Stroke({ kind, color = 'currentColor' }: { kind: Kind; color?: string }) {
  return (
    <svg width="22" height="10" fill="none" aria-hidden="true">
      <path
        d="M0 5H22"
        stroke={color}
        strokeWidth={kind === 'rest' ? 1.5 : 4}
        strokeDasharray={kind === 'reworded' ? '6 3' : undefined}
      />
    </svg>
  );
}
