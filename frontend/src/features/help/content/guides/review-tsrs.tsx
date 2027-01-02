import { Card } from '@components/Card/Card';
import { Dropdown } from '@components/Dropdown/Dropdown';
import { SegmentedControl } from '@components/SegmentedControl/SegmentedControl';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SidebarScene } from '../parts/SidebarScene';
import { noop, SPOT } from '../parts/stage';
import { TsrLines } from '../parts/TsrLines';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'review-tsrs',
  title: 'Review a team\'s TSRs',
  outcome: 'You have read what a team wrote about itself this week.',
  icon: 'ClipboardCheck',
  open: { to: '/app/ta-review', label: 'TSRs' },
  steps: [
    { text: 'Open **TSRs**, under **TA Duties** in the sidebar.', scene: 'review-tsrs-1' },
    { text: 'Pick the **Team** and the **TSR** you want to read.', scene: 'review-tsrs-2' },
    { text: 'Switch **View** between **Graph** and **Raw responses**.', scene: 'review-tsrs-3' },
  ],
};

const VIEWER = 'features/app/components/TSRS/viewer/TsrViewer.tsx';

export const scenes: Record<string, DrawnScene> = {
  'review-tsrs-1': {
    place: 'Sidebar',
    from: 'features/app/config/sidebar.ts',
    says: ["title: 'TA Duties'", 'TA Meetings', 'TSRs', 'Final Reviews', "title: 'Team'", "title: 'Coursework'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => <SidebarScene role="ta" from="TA Duties" to="Coursework" mark="TSRs" />,
  },
  'review-tsrs-2': {
    place: 'TA Review',
    from: VIEWER,
    says: ['label="Team"', 'label="TSR"'],
    spotlight: { target: `${SPOT} button`, tag: 'Pick a team', side: 'bottom' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-row gt-scene-row--wrap" style={{ alignItems: 'flex-start', gap: '40px 16px' }}>
            <div data-spot="">
              <div className="gt-scene-label gt-scene-caps">Team</div>
              <Dropdown label="Team" value="team" onChange={noop} options={[{ value: 'team', label: sample.team }]} />
            </div>
            <div>
              <div className="gt-scene-label gt-scene-caps">TSR</div>
              <Dropdown label="TSR" value="tsr" onChange={noop} options={[{ value: 'tsr', label: 'TSR 2' }]} />
            </div>
          </div>
        </Card>
      </Page>
    ),
  },
  'review-tsrs-3': {
    place: 'TA Review',
    from: VIEWER,
    says: ['ariaLabel="View"', "label: 'Graph'", "label: 'Raw responses'"],
    spotlight: { target: `${SPOT} [role="radiogroup"]`, tag: 'Switch here', side: 'beside', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Page top>
        <Card>
          <div className="gt-scene-stack">
            <div data-spot="">
              <div className="gt-scene-label gt-scene-caps">View</div>
              <SegmentedControl
                ariaLabel="View"
                value="graph"
                onChange={noop}
                options={[{ value: 'graph', label: 'Graph' }, { value: 'raw', label: 'Raw responses' }]}
              />
            </div>
            <TsrLines />
          </div>
        </Card>
      </Page>
    ),
  },
};
