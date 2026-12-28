import { ClipboardList, FileCheck2, FolderKanban, Frown, Smile, UserX } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Card } from '@components/Card/Card';
import { StatCard } from '@components/StatCard/StatCard';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'read-dashboard',
  title: 'Read your Dashboard',
  outcome: 'You know who is turning work in and which teams need you.',
  icon: 'LayoutDashboard',
  open: { to: '/app/dashboard', label: 'Dashboard' },
  steps: [
    { text: 'Open **Dashboard** and read **Turn-In Rate** for the current TSR.', scene: 'read-dashboard-1' },
    { text: 'Press a TSR under **Assignments** to read what the teams wrote.', scene: 'read-dashboard-2' },
    { text: 'Check **Project Health**: the teams with negative sentiment come first.', scene: 'read-dashboard-3' },
  ],
};

const PAGE = 'features/app/pages/Dashboard.tsx';
const TSRS = [
  { title: 'TSR 4', due: 'Feb 10, 2027', teams: '8/8', closed: true },
  { title: 'TSR 5', due: 'Feb 17, 2027', teams: '7/8', closed: true },
  { title: 'TSR 6', due: 'Feb 24, 2027', teams: '6/8', closed: false },
];
const HEALTH = [
  { name: sample.project.name, says: 'Team sentiment is negative', icon: <Frown size={20} color="var(--gt-error)" /> },
  { name: sample.team, says: 'Team sentiment is positive', icon: <Smile size={20} color="var(--gt-primary)" /> },
];

export const scenes: Record<string, DrawnScene> = {
  'read-dashboard-1': {
    place: 'Dashboard',
    from: PAGE,
    says: ['label="Turn-In Rate"', 'label="Not On Roster"', 'All matched'],
    spotlight: { target: SPOT, tag: 'Read this', side: 'top' },
    draw: () => (
      <Page>
        <div className="gt-scene-row" style={{ alignItems: 'stretch' }}>
          <div className="gt-scene-grow">
            <StatCard data-spot="" label="Turn-In Rate" value="75%" icon={<FileCheck2 size={16} />} style={{ height: '100%', boxSizing: 'border-box' }} />
          </div>
          <div className="gt-scene-grow gt-scene-wide">
            <StatCard label="Not On Roster" value={0} accent="amber" icon={<UserX size={16} />} hint="All matched" />
          </div>
        </div>
      </Page>
    ),
  },
  'read-dashboard-2': {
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
  'read-dashboard-3': {
    place: 'Dashboard',
    from: PAGE,
    says: ['/> Project Health', '<ProjectHealth'],
    spotlight: { target: SPOT, tag: 'Read this', side: 'top', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row"><FolderKanban size={18} /><span className="gt-scene-heading">Project Health</span></div>
            {HEALTH.map(({ name, says, icon }, i) => (
              <Card key={name} bordered data-spot={i === 0 ? '' : undefined}>
                <div className="gt-scene-row">{icon}<span className="gt-scene-name">{name}</span></div>
                <div className="gt-scene-muted">{says}</div>
              </Card>
            ))}
          </div>
        </Card>
      </Page>
    ),
  },
};
