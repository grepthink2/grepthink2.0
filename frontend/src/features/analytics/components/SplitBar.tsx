import { useRef } from 'react';
import { compactNumber } from '@/lib/numberFormat';
import { useDrawIn, type DrawnCharts } from '../utils/useDrawIn';
import { ChartLegend } from './ChartLegend';

export interface SplitSegment { key: string; label: string; value: number; note?: string; colorClass: string }

/** Team channels vs direct messages as one horizontal bar with 2px gaps — never a pie (brief §4 #6). */
export function SplitBar({ segments, drawn }: { segments: SplitSegment[]; drawn?: DrawnCharts }) {
  const ref = useRef<HTMLDivElement>(null);
  const total = segments.reduce((s, x) => s + x.value, 0);
  const label = segments.map((s) => `${s.label} ${compactNumber(s.value)}`).join(', ');
  // A zero share draws nothing: an empty segment would still leave a 2px gap at the bar's end.
  const shown = total === 0 ? segments : segments.filter((s) => s.value > 0);
  useDrawIn(ref, { from: 'left', ready: total > 0, id: 'split', drawn });
  return (
    <div ref={ref} className="gt-split">
      <div className={`gt-split__bar gt-draw${total === 0 ? ' gt-split--empty' : ''}`} role="img" aria-label={label}>
        {shown.map((s) => (
          <div key={s.key} className={`gt-split__segment ${s.colorClass}`} style={{ flexGrow: total === 0 ? 1 : s.value }} />
        ))}
      </div>
      <ChartLegend items={segments.map((s) => ({ key: s.key, label: s.note ? `${s.label} (${s.note})` : s.label, swatch: 'rect', colorClass: s.colorClass, value: compactNumber(s.value) }))} />
    </div>
  );
}
