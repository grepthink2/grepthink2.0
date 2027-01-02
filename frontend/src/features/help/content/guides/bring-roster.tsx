import { Clock, Mail, Upload } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Checkbox } from '@components/Checkbox/Checkbox';
import { CountBadge } from '@components/CountBadge/CountBadge';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import { Table } from '@components/Table/Table';
import { Tabs } from '@components/Tabs/Tabs';
import { Tag } from '@components/Tag/Tag';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'bring-roster',
  title: 'Bring in your roster',
  outcome: 'Your students listed, and invited to sign up.',
  icon: 'Users',
  open: { to: '/app/roster', label: 'Roster' },
  steps: [
    { text: 'Open **Roster**, press **Upload Roster**, pick your CSV, then press **Upload**.', scene: 'bring-roster-1' },
    {
      text: "Upload the other section's file the same way: the first one stays.",
      scene: 'bring-roster-2',
      only: 'Classes with two sections',
    },
    { text: 'Press **Invite All Not Registered**.', scene: 'bring-roster-3' },
    { text: 'Check the list, then send the invitations.', scene: 'bring-roster-4' },
  ],
};

const CONTROLS = 'features/app/components/Roster/ControlBar.tsx';
const [, jonah, mei, tomas] = sample.members;
const STUDENTS = [
  { id: 'mei', name: mei, status: 'roster.registered' },
  { id: 'tomas', name: tomas, status: 'roster.not_registered' },
  { id: 'jonah', name: jonah, status: 'roster.not_registered' },
] as const;
const INVITED = STUDENTS.filter(({ status }) => status === 'roster.not_registered').map(({ id }) => `${id}@example.edu`);

export const scenes: Record<string, DrawnScene> = {
  'bring-roster-1': {
    place: 'Roster',
    from: CONTROLS,
    says: ['Timeline', 'Upload Roster'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <Tabs
          ariaLabel="Roster"
          value="students"
          onChange={noop}
          tabs={[{ value: 'students', label: 'Students', count: 0 }, { value: 'tas', label: 'TAs', count: 0 }]}
        />
        <div className="gt-scene-row">
          <span className="gt-scene-wide">
            <Button size="sm" variant="outline" iconLeft={<Clock size={14} />}>Timeline</Button>
          </span>
          <Button size="sm" variant="outline" data-spot="" iconLeft={<Upload size={14} />}>Upload Roster</Button>
        </div>
      </Page>
    ),
  },
  'bring-roster-2': {
    place: 'Roster',
    from: 'features/app/components/Roster/rosterUpload.ts',
    says: ['Section ', 'students', 'New', 'Stays as it is'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal
        {...dialog}
        title="Upload section-02.csv?"
        width={460}
        footer={<><Button variant="outline">Cancel</Button><Button data-spot="">Upload</Button></>}
      >
        <div className="gt-scene-stack">
          <div className="gt-scene-row">
            <span className="gt-scene-name">Section 02</span>
            <span className="gt-scene-muted">129 students</span>
            <span className="gt-scene-muted gt-scene-grow">New</span>
          </div>
          <div className="gt-scene-row">
            <span className="gt-scene-name">Section 01</span>
            <span className="gt-scene-muted">151 students</span>
            <span className="gt-scene-muted gt-scene-grow">Stays as it is</span>
            <span className="gt-scene-wide"><Checkbox label="Remove" checked={false} onChange={noop} /></span>
          </div>
        </div>
      </Modal>
    ),
  },
  'bring-roster-3': {
    place: 'Roster',
    from: CONTROLS,
    says: ['Invite All Not Registered'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    anchor: 'top',
    draw: () => (
      <Page>
        <div className="gt-scene-row" style={{ paddingTop: 24 }}>
          <Button size="sm" data-spot="" iconLeft={<Mail size={14} />} iconRight={<CountBadge count={INVITED.length} />}>
            Invite All Not Registered
          </Button>
        </div>
        <Card padded={false}>
          <Table
            dense
            caption="Roster"
            columns={[
              { key: 'name', label: 'Name', rowHeader: true },
              { key: 'status', label: 'GrepThink Status', render: ({ status }) => <Badge status={status} size="sm" /> },
            ]}
            rows={[...STUDENTS]}
          />
        </Card>
      </Page>
    ),
  },
  'bring-roster-4': {
    place: 'Send Invitation Emails',
    from: 'features/app/components/Roster/InviteModal.tsx',
    says: ['Send Invitation Emails', 'Recipients', 'Subject', 'on GrepThink', 'Cancel', '} invitation$'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal
        {...dialog}
        title="Send Invitation Emails"
        width={460}
        footer={<><Button variant="outline">Cancel</Button><Button data-spot="">Send {INVITED.length} invitations</Button></>}
      >
        <div className="gt-scene-stack">
          <div>
            <div className="gt-scene-label">Recipients</div>
            <div className="gt-scene-row gt-scene-row--wrap">
              {INVITED.map((email) => <Tag key={email} onRemove={noop} removeLabel={`Remove ${email}`}>{email}</Tag>)}
            </div>
          </div>
          <Input label="Subject" value={`Join ${sample.class.name} on GrepThink`} onChange={noop} />
        </div>
      </Modal>
    ),
  },
};
