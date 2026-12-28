import React from 'react';
import { PieChart } from '@/components/PieChart/PieChart';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import '@features/app/components/Roster/PieCharts.scss';

// Chart palette: token strings, so the slices and the legend and tip dots follow
// the theme. Nothing here parses the colour in script.
const IN_PROJECT_COLOR = 'var(--gt-chart-1)';
const REGISTERED_NO_PROJECT_COLOR = 'var(--gt-chart-4)';
const NOT_REGISTERED_COLOR = 'var(--gt-chart-context)';

export interface ProjectMembershipChartProps {
  inProject: number;
  registeredNoProject: number;
  notRegistered: number;
  /** The counts' first answer has not come: their zeros are not data. @default false */
  loading?: boolean;
}

const LEGEND_ENTRIES = [
  { key: 'inProject' as const, name: 'In a Project', color: IN_PROJECT_COLOR },
  {
    key: 'registeredNoProject' as const,
    name: 'Not in a Project, Registered',
    color: REGISTERED_NO_PROJECT_COLOR,
  },
  {
    key: 'notRegistered' as const,
    name: 'Not Registered in GrepThink',
    color: NOT_REGISTERED_COLOR,
  },
];

const ProjectMembershipChart: React.FC<ProjectMembershipChartProps> = ({
  inProject,
  registeredNoProject,
  notRegistered,
  loading = false,
}) => {
  const counts = { inProject, registeredNoProject, notRegistered };
  const total = inProject + registeredNoProject + notRegistered;
  // Once an answer is on screen it stays there while another class loads.
  const [known, setKnown] = React.useState(!loading);
  if (!loading && !known) setKnown(true);

  return (
    <div className="pie-charts__card" aria-busy={!known}>
      <h3 className="pie-charts__card-title">Project Assignment</h3>

      <div className="pie-charts__chart-wrapper">
        {known ? (
          <PieChart
            label="Project Assignment"
            slices={LEGEND_ENTRIES.map((e) => ({ key: e.key, label: e.name, value: counts[e.key], color: e.color }))}
            size={200}
            tooltip
          />
        ) : (
          <Skeleton circle height={180} style={{ margin: 10 }} />
        )}
      </div>

      <div className="pie-charts__legend">
        {LEGEND_ENTRIES.map((entry) => (
          <div key={entry.name} className="pie-charts__legend-item">
            <div className="pie-charts__legend-left">
              <span
                className="pie-charts__legend-dot"
                style={{ backgroundColor: entry.color }}
              />
              <span className="pie-charts__legend-name">{entry.name}</span>
            </div>
            <span className="pie-charts__legend-count">
              {known ? counts[entry.key] : <Skeleton width={40} height={14} />}
              <span className="pie-charts__legend-pct">
                {total > 0 ? ` (${Math.round((counts[entry.key] / total) * 100)}%)` : ''}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ProjectMembershipChart;
