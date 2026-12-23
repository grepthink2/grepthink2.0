// One colour per teammate, by their place in the list: the TSR form's pie, sliders and legend, and the
// staff graph's receivers (its first five). Chart and status tokens, so each theme brings its own step
// and no colour is computed in script. The sixth member, beside the first in the pie, takes the
// context grey, which stands apart from green where a lighter green would not; it is the line's grey,
// the one that keeps 3:1 on a dark card.
export const CHART_COLORS: readonly string[] = [
  'var(--gt-chart-1)',
  'var(--gt-chart-2)',
  'var(--gt-chart-4)',
  'var(--gt-status-missing)',
  'var(--gt-chart-3)',
  'var(--gt-chart-context-line)',
];
