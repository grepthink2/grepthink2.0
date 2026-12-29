import { useRef } from 'react';
import { usePresence } from '@/components/hooks/usePresence';

export interface ChartTooltipProps {
  /** It fades in and out with this, and swaps its week at once in between. @default true */
  open?: boolean;
  title: string; rows: { label: string; value: string; colorClass?: string }[]; x: number | string; y: number | string;
}

/** Text only; positioned by the chart inside its own wrapper (`left`/`top` take px numbers or percentage strings: layout, not colour). */
export function ChartTooltip({ open = true, title, rows, x, y }: ChartTooltipProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(open, ref);
  if (!mounted) return null;
  return (
    <div ref={ref} className={`gt-chart-tip${leaving ? ' gt-chart-tip--leaving' : ''}`} role="tooltip" style={{ left: x, top: y }}>
      <div className="gt-chart-tip__title">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="gt-chart-tip__row">
          {r.colorClass ? <span className={`gt-chart-tip__key ${r.colorClass}`} aria-hidden="true" /> : null}
          <span className="gt-chart-tip__label">{r.label}</span>
          <span className="gt-chart-tip__value">{r.value}</span>
        </div>
      ))}
    </div>
  );
}
