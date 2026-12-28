import { ClipboardList, FileCheck2, UserX } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Card } from '@components/Card/Card';
import { StatCard } from '@components/StatCard/StatCard';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'read-dashboard',
  title: 'Read your Dashboard',
  outcome: 'You know who is turning work in and which teams need you.',
  icon: 'LayoutDashboard',
  open: { to: '/app/dashboard', label: 'Dashboard' },
  steps: [
    { text: 'Open **Dashboard** and read **Turn-In Rate** for the current TSR.', scene: 'read-dashboard-1' },
    { text: 'Check **Not On Roster** for students your roster does not list.', scene: 'read-dashboard-2' },
    { text: 'Press a TSR under **Assignments** to see who is missing, team by team.', scene: 'read-dashboard-3' },
  ],
};

const PAGE = 'features/app/pages/Dashboard.tsx';
const TSRS = [
  { title: 'TSR 1', due: 'Jan 13, 2027', teams: '8/8', closed: true },
  { title: 'TSR 2', due: 'Jan 20, 2027', teams: '7/8', closed: true },
  { title: 'TSR 3', due: 'Jan 27, 2027', teams: '6/8', closed: false },
];

/** Two of the page's four numbers, one of them marked. A narrow picture has room for that one. */
function metrics(marked: 'rate' | 'roster') {
  const place = (metric: typeof marked) => ({
    className: metric === marked ? 'gt-scene-grow' : 'gt-scene-grow gt-scene-wide',
    'data-spot': metric === marked ? '' : undefined,
  });
  return (
    <Page>
      <div className="gt-scene-row" style={{ alignItems: 'stretch' }}>
        <StatCard {...place('rate')} label="Turn-In Rate" value="75%" icon={<FileCheck2 size={16} />} />
        <StatCard {...place('roster')} label="Not On Roster" value={2} accent="amber" icon={<UserX size={16} />} hint="Registered but unmatched" />
      </div>
    </Page>
  );
}

export const scenes: Record<string, DrawnScene> = {
  'read-dashboard-1': {
    place: 'Dashboard',
    from: PAGE,
    says: ['label="Turn-In Rate"', 'label="Not On Roster"', 'Registered but unmatched'],
    spotlight: { target: SPOT, tag: 'Read this', side: 'top' },
    draw: () => metrics('rate'),
  },
  'read-dashboard-2': {
    place: 'Dashboard',
    from: PAGE,
    says: ['label="Turn-In Rate"', 'label="Not On Roster"', 'Registered but unmatched'],
    spotlight: { target: SPOT, tag: 'Read this', side: 'top' },
    draw: () => metrics('roster'),
  },
  'read-dashboard-3': {
    place: 'Dashboard',
    from: PAGE,
    says: ['/> Assignments', "active: 'Active'", "closed: 'Closed'", 'Due {a.dueLabel}'],
    spotlight: { target: SPOT, tag: 'Open one', side: 'beside' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row"><ClipboardList size={18} /><span className="gt-scene-heading">Assignments</span></div>
            {TSRS.map(({ title, due, teams, closed }, i) => (
              <div key={title} className="gt-scene-row">
                <div className="gt-scene-grow">
                  <div className="gt-scene-row" style={{ marginBottom: 4 }}>
                    <span className="gt-scene-name" style={{ textDecoration: 'underline' }} data-spot={i === 0 ? '' : undefined}>{title}</span>
                  </div>
                  <div className="gt-scene-muted">Due {due}</div>
                </div>
                <span className="gt-scene-muted gt-scene-wide">{teams}</span>
                <Badge status={closed ? 'assignment.closed' : 'assignment.active'} size="sm" />
              </div>
            ))}
          </div>
        </Card>
      </Page>
    ),
  },
};
