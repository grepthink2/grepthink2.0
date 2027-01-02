import React from 'react';
import { PieChart, type PieSlice } from '@/components/PieChart/PieChart';
import type { UiStudent, ClassStatus, GrepthinkStatus } from './rosterTypes';
import { countableStudents } from './rosterTypes';
import './PieCharts.scss';

interface PieChartsProps {
  students: UiStudent[];
  /** Whom they are when they aren't the whole class ("Section 01"). The charts' titles start with it. */
  scope?: string;
}

// Chart palette: each colour is a token string, so the slices and the legend and tip
// dots follow the theme. Nothing here parses the colour in script.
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

const PieCharts: React.FC<PieChartsProps> = ({ students, scope }) => {
  // TAs are overseers, not part of the student population, so they're excluded
  // from these charts.
  const countable = countableStudents(students);

  const classStatusData: PieSlice[] = (Object.keys(CLASS_STATUS_COLORS) as ClassStatus[])
    .map((status) => ({
      key: status,
      label: CLASS_STATUS_LABELS[status],
      value: countable.filter((s) => s.classStatus === status).length,
      color: CLASS_STATUS_COLORS[status],
    }))
    .filter((d) => d.value > 0);

  const nonDropped = countable.filter((s) => s.classStatus !== 'dropped');

  const gtStatusData: PieSlice[] = (Object.keys(GT_STATUS_COLORS) as GrepthinkStatus[])
    .map((status) => ({
      key: status,
      label: GT_STATUS_LABELS[status],
      value: nonDropped.filter((s) => s.grepthinkStatus === status).length,
      color: GT_STATUS_COLORS[status],
    }))
    .filter((d) => d.value > 0);

  const renderChart = (title: string, data: PieSlice[], total: number) => (
    <div className="pie-charts__card">
      <h3 className="pie-charts__card-title">{title}</h3>

      <div className="pie-charts__chart-wrapper">
        {/* An empty roster, or one that has not loaded, is an empty ring: the drawing waits for the first students. */}
        <PieChart label={title} slices={data} size={200} ready={students.length > 0} tooltip />
      </div>

      <div className="pie-charts__legend">
        {data.map((entry) => (
          <div key={entry.key} className="pie-charts__legend-item">
            <div className="pie-charts__legend-left">
              <span
                className="pie-charts__legend-dot"
                style={{ backgroundColor: entry.color }}
              />
              <span className="pie-charts__legend-name">{entry.label}</span>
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
      {renderChart(`${scope ?? 'Class'} Roster Status`, classStatusData, countable.length)}
      {renderChart(`${scope ?? 'GrepThink'} Registration`, gtStatusData, nonDropped.length)}
    </div>
  );
};

export default PieCharts;
