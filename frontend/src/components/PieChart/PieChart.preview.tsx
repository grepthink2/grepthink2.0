import type { PreviewMeta } from '@components/previewMeta';
import { PieChart } from './PieChart';

export const meta: PreviewMeta = { group: 'Display', height: 640, expects: '[role="img"]' };

const roster = [
  { key: 'joined', label: 'Joined', value: 12, color: 'var(--gt-chart-1)' },
  { key: 'invited', label: 'Invited', value: 3, color: 'var(--gt-chart-4)' },
  { key: 'dropped', label: 'Dropped', value: 1, color: 'var(--gt-status-missing)' },
];

const shares = [
  { key: 'ana', label: 'Ana', value: 40, color: 'var(--gt-chart-1)' },
  { key: 'ben', label: 'Ben', value: 35, color: 'var(--gt-chart-2)' },
  { key: 'cai', label: 'Cai', value: 25, color: 'var(--gt-chart-4)' },
];

export default function PieChartPreview() {
  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">With the pointer&apos;s tip, 200px</p>
        <PieChart label="Class Roster Status" slices={roster} size={200} tooltip />
      </section>
      <section className="ds-section">
        <p className="ds-caption">One slice of the whole, and no data yet</p>
        <div className="ds-row">
          <PieChart label="Registration" slices={[{ key: 'registered', label: 'Registered', value: 16, color: 'var(--gt-chart-1)' }]} size={140} />
          <PieChart label="Project Assignment" slices={[]} size={140} />
        </div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">Still: it has drawn before</p>
        <PieChart still label="Contributions" slices={shares} size={140} />
      </section>
    </div>
  );
}
