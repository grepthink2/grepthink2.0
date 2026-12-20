import React from 'react';
import { PieChart, Pie, Cell, Tooltip } from 'recharts';
import type { UiStudent, ClassStatus, GrepthinkStatus } from './rosterTypes';
import { countableStudents } from './rosterTypes';
import './PieCharts.scss';

interface PieChartsProps {
  students: UiStudent[];
}

// Chart palette: each colour is a token string, so the slices (Recharts `Cell`
// fills, an SVG `fill`) and the legend and tooltip dots follow the theme. Nothing
// here parses the colour in script.
const CLASS_STATUS_COLORS: Record<ClassStatus, string> = {
  enrolled: 'var(--gt-chart-1)',
  waitlisted: 'var(--gt-chart-4)',
  dropped: 'var(--gt-status-missing)',
  not_on_roster: 'var(--gt-chart-context)',
  manual: 'var(--gt-chart-2)',
};

const CLASS_STATUS_LABELS: Record<ClassStatus, string> = {
  enrolled: 'Enrolled',
  waitlisted: 'Waitlisted',
  dropped: 'Dropped',
  not_on_roster: 'Not on Roster',
  manual: 'Manual',
};

const GT_STATUS_COLORS: Record<GrepthinkStatus, string> = {
  registered: 'var(--gt-chart-1)',
  not_registered: 'var(--gt-chart-context)',
};

const GT_STATUS_LABELS: Record<GrepthinkStatus, string> = {
  registered: 'Registered',
  not_registered: 'Not Registered',
};

interface ChartEntry {
  name: string;
  value: number;
  /** color drives both the Cell fill and tooltip dot */
  color: string;
}

interface SlicePayloadItem {
  name?: string;
  value?: number;
  /** recharts v3 passes the original data object here */
  payload?: ChartEntry;
}

const SliceTooltip = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: SlicePayloadItem[];
}) => {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  const dotColor = item.payload?.color;
  return (
    <div className="pie-charts__tooltip">
      <span className="pie-charts__tooltip-dot" style={{ backgroundColor: dotColor }} />
      <span className="pie-charts__tooltip-name">{item.name}</span>
      <span className="pie-charts__tooltip-value">{item.value}</span>
    </div>
  );
};

const PieCharts: React.FC<PieChartsProps> = ({ students }) => {
  // TAs are overseers, not part of the student population, so they're excluded
  // from these charts.
  const countable = countableStudents(students);

  const classStatusData: ChartEntry[] = (Object.keys(CLASS_STATUS_COLORS) as ClassStatus[])
    .map((status) => ({
      name: CLASS_STATUS_LABELS[status],
      value: countable.filter((s) => s.classStatus === status).length,
      color: CLASS_STATUS_COLORS[status],
    }))
    .filter((d) => d.value > 0);

  const nonDropped = countable.filter((s) => s.classStatus !== 'dropped');

  const gtStatusData: ChartEntry[] = (Object.keys(GT_STATUS_COLORS) as GrepthinkStatus[])
    .map((status) => ({
      name: GT_STATUS_LABELS[status],
      value: nonDropped.filter((s) => s.grepthinkStatus === status).length,
      color: GT_STATUS_COLORS[status],
    }))
    .filter((d) => d.value > 0);

  const renderChart = (title: string, data: ChartEntry[], total: number) => (
    <div className="pie-charts__card">
      <h3 className="pie-charts__card-title">{title}</h3>

      <div className="pie-charts__chart-wrapper">
        <PieChart width={200} height={200}>
          {/* The gaps between slices are the card's own colour; Recharts draws them white otherwise. */}
          <Pie
            data={data}
            cx={100}
            cy={100}
            outerRadius={90}
            dataKey="value"
            labelLine={false}
            stroke="var(--gt-surface)"
          >
            {data.map((entry, idx) => (
              <Cell key={idx} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip content={<SliceTooltip />} />
        </PieChart>
      </div>

      <div className="pie-charts__legend">
        {data.map((entry) => (
          <div key={entry.name} className="pie-charts__legend-item">
            <div className="pie-charts__legend-left">
              <span
                className="pie-charts__legend-dot"
                style={{ backgroundColor: entry.color }}
              />
              <span className="pie-charts__legend-name">{entry.name}</span>
            </div>
            <span className="pie-charts__legend-count">
              {entry.value}
              <span className="pie-charts__legend-pct">
                {total > 0 ? ` (${Math.round((entry.value / total) * 100)}%)` : ''}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="pie-charts">
      {renderChart('Class Roster Status', classStatusData, countable.length)}
      {renderChart('GrepThink Registration', gtStatusData, nonDropped.length)}
    </div>
  );
};

export default PieCharts;
