import React from 'react';
import { Tooltip } from '@gt/kit';

/**
 * StagePip — the mark before a column's label. Its colour follows what the column means (neutral
 * where tasks start, accent while in progress, the primary green for done) and its fill follows the
 * column's place: an empty ring first, a pie that grows across the in-progress columns, a full disc
 * last. Two in-progress columns share a colour and differ by fill, so no column needs its own colour.
 * Decorative: the label beside it carries the name.
 */
export function StagePip({ stage = 'todo', fraction }) {
  const f = stage === 'done' ? 1 : stage === 'todo' ? 0 : Math.min(Math.max(fraction ?? 0.5, 0.08), 0.92);
  const a = f * 2 * Math.PI;
  const r = 3;
  const pie = f >= 1 ? null : `M5 5 L5 ${5 - r} A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${(5 + r * Math.sin(a)).toFixed(2)} ${(5 - r * Math.cos(a)).toFixed(2)} Z`;
  return (
    <svg className={`gt-stage-pip gt-stage-pip--${stage}`} viewBox="0 0 10 10" aria-hidden="true">
      <circle className="gt-stage-pip__ring" cx="5" cy="5" r="4.25" stroke="currentColor" />
      {f >= 1 ? <circle cx="5" cy="5" r="3" fill="currentColor" /> : f > 0 ? <path d={pie} fill="currentColor" /> : null}
    </svg>
  );
}

/** The stage a column's place gives it, and its pip's fill. */
export function columnStage(index, total) {
  if (index === 0) return { stage: 'todo', fraction: 0 };
  if (index === total - 1) return { stage: 'done', fraction: 1 };
  return { stage: 'in_progress', fraction: index / (total - 1) };
}

/**
 * ColumnHeader — a board column's head: pip, label, task count, hours. The label stays on one line;
 * when it is cut, the kit's Tooltip (focusable) shows it whole.
 */
export function ColumnHeader({ label, index = 0, total = 3, count, hours, className = '' }) {
  const { stage, fraction } = columnStage(index, total);
  const ref = React.useRef(null);
  // Cut is measured after layout and only ever turns on for a label (the Tooltip's wrapper must not
  // un-cut it and start a loop); a new label, or a new column count, measures again.
  const [cutFor, setCutFor] = React.useState(null);
  const sig = `${label}|${total}`;
  const cut = cutFor === sig;
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el && !cut && el.scrollWidth > el.clientWidth + 1) setCutFor(sig);
  });
  const text = <span className="gt-column-header__label" ref={ref}>{label}</span>;
  return (
    <header className={['gt-column-header', className].filter(Boolean).join(' ')}>
      <StagePip stage={stage} fraction={fraction} />
      {cut ? <Tooltip content={label} side="bottom" focusable className="gt-column-header__label-wrap">{text}</Tooltip> : <span className="gt-column-header__label-wrap">{text}</span>}
      {count != null ? <span className="gt-column-header__count"><span className="gt-visually-hidden">Tasks: </span>{count}</span> : null}
      {hours != null ? <span className="gt-column-header__hours">{hours}h</span> : null}
    </header>
  );
}
