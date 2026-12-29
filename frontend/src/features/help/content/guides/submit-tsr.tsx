import { Avatar } from '@components/Avatar/Avatar';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Slider } from '@components/Slider/Slider';
import { Table } from '@components/Table/Table';
import { Textarea } from '@components/Textarea/Textarea';
import { CHART_COLORS } from '@features/app/components/TSRS/chartColors';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { noop, SPOT, thumbOf } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'submit-tsr',
  title: 'Submit a TSR',
  outcome: 'Your weekly review of your team, sent to your TA.',
  icon: 'ClipboardList',
  open: { to: '/app/assignments', label: 'Assignments' },
  steps: [
    { text: 'Open **Assignments** and press **Start** on the TSR that is open.', scene: 'submit-tsr-1' },
    { text: 'Slide each member\'s Contribution, yours too, until the total is 100%.', scene: 'submit-tsr-2' },
    { text: 'Write **Went well** and **To improve** for everyone, you included, then **Submit**.', scene: 'submit-tsr-3' },
    {
      text: 'Fill in **Stories and Tickets Worked On** and the evidence, then press **Submit**.',
      scene: 'submit-tsr-4',
      only: 'Scrum masters only',
    },
  ],
};

const ASSIGNMENTS = [
  { id: '1', name: 'TSR 1', due: 'Jan 20', status: 'assignment.submitted', action: 'Closed' },
  { id: '2', name: 'TSR 2', due: 'Jan 27', status: 'assignment.not_started', action: 'Start' },
  { id: '3', name: 'TSR 3', due: 'Feb 3', status: 'assignment.not_started', action: 'Opens Jan 31' },
] as const;

const [you, scrumMaster] = sample.members;
/** The moment before the last slider gets there: the page says what is left, and nothing once it is 100%. */
const SHARES = [30, 25, 25, 10];
const LEFT = 100 - SHARES.reduce((sum, share) => sum + share, 0);

const TO_TRY = 'Something specific to try next week';
const TICKETS = 'List user stories, tickets, or tasks (e.g., JIRA-123, JIRA-456)...';

export const scenes: Record<string, DrawnScene> = {
  'submit-tsr-1': {
    place: 'Assignments',
    from: 'features/app/components/Assignments/StudentAssignmentsTable.tsx',
    says: ['label="Name"', 'label="Due Date"', 'label="Status"', '<th>Actions</th>', "start: 'Start'", "closed: 'Closed'", "opens_later: 'Opens'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside', align: 'end' },
    draw: () => (
      <Page tight>
        <Card padded={false}>
          <Table
            dense
            caption="Assignments"
            columns={[
              { key: 'name', label: 'Name', rowHeader: true },
              { key: 'due', label: 'Due Date', className: 'gt-scene-wide', render: ({ due }) => <span className="gt-scene-name">{due}</span> },
              { key: 'status', label: 'Status', className: 'gt-scene-wide', render: ({ status }) => <Badge status={status} size="sm" /> },
              {
                key: 'action',
                label: 'Actions',
                render: ({ action }) => (
                  <Button
                    size="sm"
                    variant={action === 'Start' ? 'primary' : 'outline'}
                    disabled={action !== 'Start'}
                    data-spot={action === 'Start' ? '' : undefined}
                  >
                    {action}
                  </Button>
                ),
              },
            ]}
            rows={[...ASSIGNMENTS]}
          />
        </Card>
      </Page>
    ),
  },
  'submit-tsr-2': {
    place: 'TSR · Contributions',
    from: 'features/app/components/TSRS/ContributionsTab.tsx',
    says: ['Team Distribution', '(You)', '% remaining to allocate'],
    spotlight: { target: thumbOf(SPOT), tag: 'Drag', side: 'beside' },
    anchor: 'bottom',
    draw: () => (
      <Page tight>
        <Card>
          <h4 className="gt-scene-heading">Team Distribution</h4>
          {sample.members.map((name, i) => (
            <div key={name} data-spot={i === SHARES.length - 1 ? '' : undefined}>
              <Slider label={name === you ? `${name} (You)` : name} unit="%" value={SHARES[i]} onChange={noop} color={CHART_COLORS[i]} />
            </div>
          ))}
          <div className="gt-scene-muted">{LEFT}% remaining to allocate</div>
        </Card>
      </Page>
    ),
  },
  'submit-tsr-3': {
    place: 'TSR · Team Feedback',
    from: 'features/app/components/TSRS/TeamFeedbackTab.tsx',
    says: ['Went well', 'To improve', TO_TRY, "'Submit'"],
    spotlight: { target: `${SPOT} textarea`, tag: 'Type here', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <Avatar name={scrumMaster} size="sm" decorative />
              <span className="gt-scene-name">{scrumMaster}</span>
            </div>
            <Textarea label="Went well" value="Ran standup every day, so nobody was blocked for long." onChange={noop} rows={2} />
            <div data-spot=""><Textarea label="To improve" value="" onChange={noop} rows={2} placeholder={TO_TRY} /></div>
          </div>
        </Card>
      </Page>
    ),
  },
  'submit-tsr-4': {
    place: 'TSR · Scrum Master',
    from: 'features/app/components/TSRS/ScrumMasterTab.tsx',
    says: ['SCRUM MASTER ONLY', 'Performance Documentation', 'Stories and Tickets Worked On', TICKETS, '> Submit </button>'],
    spotlight: { target: `${SPOT} textarea`, tag: 'Type here', side: 'bottom', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div><Badge tone="info" size="sm">SCRUM MASTER ONLY</Badge></div>
            <h4 className="gt-scene-heading">Performance Documentation</h4>
            <div data-spot="">
              <Textarea label="Stories and Tickets Worked On" value="" onChange={noop} rows={3} placeholder={TICKETS} />
            </div>
          </div>
        </Card>
      </Page>
    ),
  },
};
