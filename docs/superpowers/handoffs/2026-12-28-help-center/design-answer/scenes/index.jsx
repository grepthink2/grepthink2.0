import React from 'react';
import { Avatar, AvatarGroup, Badge, Button, Card, CodeInput, DatePickerField, Dropdown, Icon, IconButton, Input, Modal, RadioGroup, SegmentedControl, Select, Slider, Table, Tabs, Tag, Textarea } from '@gt/kit';
import source from '../sample-data.json';
import { MeetingCard, Page, SidebarScene, noop } from './parts.jsx';

const { sample } = source;
const names = sample.members.map((m) => m.name);
const dataOf = (id) => source.scenes[id].data || {};
const icon = (name, size = 16) => <Icon name={name} size={size} />;
const dialog = { open: true, portal: false, onClose: noop };
const SPOT = '[data-spot]';
const TSR_CHART = ['var(--gt-chart-1)', 'var(--gt-chart-2)', 'var(--gt-chart-3)', 'var(--gt-chart-4)'];

/** The middle of a kit Slider's 20px thumb. A thumb has no element of its own, so its box is worked out. */
const thumbOf = (selector) => (world) => {
  const input = world.querySelector(`${selector} input[type="range"]`);
  if (!input) return null;
  const r = input.getBoundingClientRect();
  const part = (input.value - input.min) / (input.max - input.min);
  return { left: r.left + part * (r.width - 20), top: r.top + r.height / 2 - 10, width: 20, height: 20, radius: 10 };
};

/**
 * Each scene: `from`, the file in frontend/src it is a picture of; `says`, the words in it that must still be in that
 * file (scene-check.mjs reads both); the spotlight; the anchor; and `draw`, its contents.
 */
const scenes = {
  // ───────── Join your class
  'join-class-1': {
    from: 'features/app/config/sidebar.ts', says: ['My Classes', 'Join Class'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' }, anchor: 'top',
    draw: () => <SidebarScene role="student" mark="Join Class" />,
  },
  'join-class-2': {
    from: 'features/app/components/Classes/JoinClassModal.tsx', says: ['Join Class', dataOf('join-class-2').subtitle],
    spotlight: { target: '.gt-code__boxes, .gt-code', tag: 'Type here', align: 'end' }, anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} variant="message" title="Join Class" subtitle={dataOf('join-class-2').subtitle} width={460}>
        <CodeInput label="Class code" length={8} value={dataOf('join-class-2').typed} onChange={noop} />
      </Modal>
    ),
  },

  // ───────── Find a team
  'find-team-1': {
    from: 'features/app/config/sidebar.ts', says: ['Team', 'My Project', 'Browse Projects', 'Create Project'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' }, anchor: 'bottom',
    draw: () => <SidebarScene role="student" mark="Browse Projects" />,
  },
  'find-team-2': {
    from: 'features/app/components/Project/ProjectGrid.tsx', says: ['Open to join', 'Closed', 'members', 'View'],
    spotlight: { target: '.gt-scene-cards > :nth-child(2) > *', tag: 'Open one' },
    draw: () => (
      <Page>
        <div className="gt-scene-row" style={{ justifyContent: 'center' }}>
          <div className="gt-scene-cards">
            {dataOf('find-team-2').projects.map((p) => {
              const seats = /^(\d) of (\d) open$/.exec(p.seats);
              const size = seats ? Number(seats[2]) : 4;
              return (
                <div key={p.name}>
                  <Card>
                    <div className="gt-scene-stack">
                      <Avatar name={p.name} size="lg" square decorative />
                      <div className="gt-scene-heading">{p.name}</div>
                      <div><Badge tone={seats ? 'success' : 'neutral'} size="sm">{seats ? 'Open to join' : 'Closed'}</Badge></div>
                      <div className="gt-scene-muted">{seats ? size - Number(seats[1]) : size}/{size} members</div>
                    </div>
                  </Card>
                </div>
              );
            })}
          </div>
        </div>
      </Page>
    ),
  },
  'find-team-3': {
    from: 'features/app/components/Project/ProjectView.tsx', says: ['Request to Join', 'Looking for:'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <Avatar name={dataOf('find-team-3').project} size="lg" square decorative />
              <div className="gt-scene-grow">
                <div className="gt-scene-heading">{dataOf('find-team-3').project}</div>
                <div className="gt-scene-muted">{sample.class.name}</div>
              </div>
              <span className="gt-scene-wide"><AvatarGroup names={names.slice(1)} size="sm" /></span>
            </div>
            <div className="gt-scene-row gt-scene-wide"><span className="gt-scene-muted">Looking for:</span><Tag>React</Tag><Tag>Testing</Tag></div>
            <div className="gt-scene-row"><Button data-spot="" iconLeft={icon('UserPlus', 18)}>Request to Join</Button></div>
          </div>
        </Card>
      </Page>
    ),
  },
  'find-team-4': {
    from: 'features/app/components/Project/RequestModal.tsx', says: ['Project Request', 'Add a message', 'Send request'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' }, anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} title="Project Request" width={440} footer={<><Button variant="outline">Cancel</Button><Button data-spot="">Send request</Button></>}>
        <Textarea label="Add a message" optional value={dataOf('find-team-4').message} onChange={noop} rows={4} />
      </Modal>
    ),
  },

  // ───────── Submit a TSR
  'submit-tsr-1': {
    from: 'features/app/components/Assignments/StudentAssignmentsTable.tsx', says: ['Name', 'Due Date', 'Status', 'Actions'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside', align: 'end' },
    draw: () => (
      <Page tight>
        <Card padded={false}>
          <Table
            dense
            caption="Assignments"
            columns={[
              { key: 'name', label: 'Name', rowHeader: true },
              { key: 'due', label: 'Due Date', className: 'gt-scene-wide', render: (r) => <span style={{ whiteSpace: 'nowrap' }}>{r.due.split(',')[0]}</span> },
              { key: 'status', label: 'Status', className: 'gt-scene-wide', render: (r) => <Badge status={r.status === 'Submitted' ? 'assignment.submitted' : 'assignment.not_started'} size="sm" /> },
              { key: 'action', label: 'Actions', render: (r) => <Button size="sm" variant={r.action === 'Start' ? 'primary' : 'outline'} disabled={/^Opens/.test(r.action)} data-spot={r.action === 'Start' ? '' : undefined}>{r.action}</Button> },
            ]}
            rows={dataOf('submit-tsr-1').rows.map((r) => ({ id: r.name, ...r }))}
          />
        </Card>
      </Page>
    ),
  },
  'submit-tsr-2': {
    from: 'features/app/components/TSRS/ContributionsTab.tsx', says: ['Team Distribution', '% remaining to allocate'],
    spotlight: { target: thumbOf('[data-spot]'), tag: 'Drag', side: 'beside' }, anchor: 'bottom',
    draw: () => {
      // The moment before the last slider gets there, since the real page shows no total once it is 100%.
      const values = Object.entries(dataOf('submit-tsr-2').values);
      const shown = values.map(([name, v], i) => [name, i === values.length - 1 ? v - 10 : v]);
      const left = 100 - shown.reduce((n, [, v]) => n + v, 0);
      return (
        <Page tight>
          <Card>
            <h4 className="gt-scene-heading">{dataOf('submit-tsr-2').heading}</h4>
            {shown.map(([name, v], i) => (
              <div key={name} data-spot={i === shown.length - 1 ? '' : undefined}><Slider label={name} unit="%" value={v} onChange={noop} color={TSR_CHART[i]} /></div>
            ))}
            <div className="gt-scene-muted">{left}% remaining to allocate</div>
          </Card>
        </Page>
      );
    },
  },
  'submit-tsr-3': {
    from: 'features/app/components/TSRS/TeamFeedbackTab.tsx', says: ['Went well', 'To improve', 'Something specific to try next week'],
    spotlight: { target: '[data-spot] textarea', tag: 'Type here', align: 'end' }, anchor: 'bottom',
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row"><Avatar name={dataOf('submit-tsr-3').about} size="sm" decorative /><span className="gt-scene-name">{dataOf('submit-tsr-3').about}</span></div>
            <Textarea label="Went well" value={dataOf('submit-tsr-3').went_well} onChange={noop} rows={2} />
            <div data-spot=""><Textarea label="To improve" value="" onChange={noop} rows={2} placeholder="Something specific to try next week" /></div>
          </div>
        </Card>
      </Page>
    ),
  },
  'submit-tsr-4': {
    from: 'features/app/components/TSRS/ScrumMasterTab.tsx', says: ['SCRUM MASTER ONLY', 'Performance Documentation', 'Notes/Comments (Optional)', 'Additional notes, blockers, or observations...'],
    spotlight: { target: '[data-spot] textarea', tag: 'Type here', side: 'bottom', align: 'end' }, anchor: 'bottom',
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div><Badge tone="info" size="sm">{dataOf('submit-tsr-4').badge}</Badge></div>
            <h4 className="gt-scene-heading">Performance Documentation</h4>
            <div data-spot=""><Textarea label="Notes/Comments (Optional)" value="" onChange={noop} rows={3} placeholder="Additional notes, blockers, or observations..." /></div>
          </div>
        </Card>
      </Page>
    ),
  },

  // ───────── Set your meeting
  'set-meeting-1': {
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx', says: ['MEETING TIME', 'Not scheduled', 'ASSIGNED TA', 'No Zoom link yet', 'Add Zoom link'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page><MeetingCard team={dataOf('set-meeting-1').team} ta={sample.ta} actions={<Button size="sm" data-spot="" iconLeft={icon('Plus')}>Add Zoom link</Button>} /></Page>
    ),
  },
  'set-meeting-2': {
    from: 'features/app/components/TAManagement/AddZoomModal.tsx', says: ['Add Zoom link', 'Zoom meeting URL', 'Meeting day', 'Meeting time', 'Save link'],
    spotlight: { target: '[data-spot] input', tag: 'Paste here', align: 'end' }, anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Add Zoom link" subtitle={dataOf('set-meeting-1').team} width={440} footer={<><Button variant="outline">Cancel</Button><Button>Save link</Button></>}>
        <div className="gt-scene-stack">
          <div data-spot=""><Input label="Zoom meeting URL" value={dataOf('set-meeting-2').url} onChange={noop} /></div>
          <div className="gt-scene-two">
            <Select label="Meeting day" value="day" onChange={noop} options={[{ value: 'day', label: dataOf('set-meeting-2').day }]} />
            <Input label="Meeting time" value={dataOf('set-meeting-2').time} onChange={noop} />
          </div>
        </div>
      </Modal>
    ),
  },
  'set-meeting-3': {
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx', says: ['Meets weekly', 'Join Zoom'],
    spotlight: { target: SPOT, tag: 'They see this', side: 'beside' },
    draw: () => (
      <Page><MeetingCard team={dataOf('set-meeting-3').team} ta={sample.ta} time={dataOf('set-meeting-3').time} attendance="0 / 4 present" actions={<Button size="sm" data-spot="" iconLeft={icon('Video')}>Join Zoom</Button>} /></Page>
    ),
  },

  // ───────── Take attendance
  'take-attendance-1': {
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx', says: ['Join Zoom', 'Check-in', 'ATTENDANCE', 'present'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <MeetingCard team={dataOf('take-attendance-1').team} ta={sample.ta} time={dataOf('set-meeting-3').time} attendance={dataOf('take-attendance-1').count}
          actions={<><Button size="sm" variant="outline" iconLeft={icon('Video')}>Join Zoom</Button><Button size="sm" variant="outline" data-spot="" iconLeft={icon('Users')}>Check-in</Button></>} />
      </Page>
    ),
  },
  'take-attendance-2': {
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx', says: ['Check-in', 'Mark all present'],
    spotlight: { target: '[data-spot] [role="radiogroup"]', tag: 'Pick one', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            {names.map((name, i) => {
              // Mei's row is the one being marked, so it has the room its tag needs.
              const value = (dataOf('take-attendance-2').marked[name] || '').toLowerCase();
              return (
                <div key={name} className="gt-scene-row gt-scene-row--wrap" style={i === 2 ? { marginTop: 22 } : undefined} data-spot={i === 2 ? '' : undefined}>
                  <Avatar name={name} size="xs" decorative />
                  <span className="gt-scene-name gt-scene-grow">{name}</span>
                  <SegmentedControl ariaLabel={name} size="sm" value={value} onChange={noop} options={[{ value: 'present', label: 'Present' }, { value: 'late', label: 'Late' }, { value: 'absent', label: 'Absent' }]} />
                </div>
              );
            })}
          </div>
        </Card>
      </Page>
    ),
  },
  'take-attendance-3': {
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx', says: ['Check-in · Week', 'Mark all present'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside', align: 'end' }, anchor: 'top',
    draw: () => (
      <Page top>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <Avatar name={sample.team} size="md" decorative />
              <div className="gt-scene-grow"><div className="gt-scene-heading">{sample.team}</div><div className="gt-scene-muted">{dataOf('take-attendance-3').count}</div></div>
            </div>
            <div className="gt-scene-row gt-scene-row--spread gt-scene-row--wrap"><span className="gt-scene-name">Check-in · Week 3</span><Button size="sm" variant="outline" data-spot="">Mark all present</Button></div>
            {names.map((name) => (
              <div key={name} className="gt-scene-row"><Avatar name={name} size="xs" decorative /><span className="gt-scene-name gt-scene-grow">{name}</span><Badge status="attendance.present" size="sm" /></div>
            ))}
          </div>
        </Card>
      </Page>
    ),
  },

  // ───────── Review a team's TSRs
  'review-tsrs-1': {
    from: 'features/app/config/sidebar.ts', says: ['TA Review', 'TSRs', 'Final Reviews'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' }, anchor: 'bottom',
    draw: () => <SidebarScene role="ta" mark="TSRs" />,
  },
  'review-tsrs-2': {
    from: 'features/app/components/TSRS/viewer/TsrViewer.tsx', says: ['tsr-viewer__label">Team{', 'tsr-viewer__label">TSR<'],
    spotlight: { target: '[data-spot] button', tag: 'Pick a team', side: 'bottom' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-row gt-scene-row--wrap" style={{ alignItems: 'flex-start', gap: '40px 16px' }}>
            <div>
              <div className="gt-scene-label">Team</div>
              <div data-spot=""><Dropdown label="Team" value="team" onChange={noop} options={[{ value: 'team', label: dataOf('review-tsrs-2').team }]} /></div>
            </div>
            <div>
              <div className="gt-scene-label">TSR</div>
              <Dropdown label="TSR" value="tsr" onChange={noop} options={[{ value: 'tsr', label: dataOf('review-tsrs-2').tsr }]} />
            </div>
          </div>
        </Card>
      </Page>
    ),
  },
  'review-tsrs-3': {
    from: 'features/app/components/TSRS/viewer/TsrViewer.tsx', says: ['Graph', 'Raw responses', 'tsr-viewer__label">View<'],
    spotlight: { target: '[data-spot] [role="radiogroup"]', tag: 'Switch here', side: 'beside', align: 'end' }, anchor: 'top',
    draw: () => (
      <Page top>
        <Card>
          <div className="gt-scene-stack">
            <div data-spot="">
              <div className="gt-scene-label">View</div>
              <SegmentedControl ariaLabel="View" value={dataOf('review-tsrs-3').options[0]} onChange={noop} options={dataOf('review-tsrs-3').options.map((o) => ({ value: o, label: o }))} />
            </div>
            <WhoWroteAboutWhom />
          </div>
        </Card>
      </Page>
    ),
  },

  // ───────── Create a class
  'create-class-1': {
    from: 'features/app/config/sidebar.ts', says: ['My Classes', 'Create Class'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' }, anchor: 'top',
    draw: () => <SidebarScene role="instructor" mark="Create Class" />,
  },
  'create-class-2': {
    from: 'features/app/components/Classes/CreateClassModal.tsx', says: ['Add New Class', 'Course Name', 'Term', 'First Week of Term', 'Last Day of Classes'],
    spotlight: { target: '[data-spot] input', tag: 'Type here', align: 'end' }, anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Add New Class" width={440}>
        <div className="gt-scene-stack">
          <div data-spot=""><Input label="Course Name" value={dataOf('create-class-2').course_name} onChange={noop} /></div>
          <div>
            <div className="gt-scene-label">Term</div>
            <div className="gt-scene-row gt-scene-row--wrap">{['Fall', 'Winter', 'Spring', 'Summer'].map((t) => <Button key={t} size="sm" variant="outline" aria-pressed={dataOf('create-class-2').term.startsWith(t)}>{t}</Button>)}</div>
          </div>
          <DatePickerField label="First Week of Term" value="2027-01-04" onChange={noop} />
          <DatePickerField label="Last Day of Classes" value="2027-03-12" onChange={noop} />
        </div>
      </Modal>
    ),
  },
  'create-class-3': {
    from: 'features/app/components/Classes/CreateClassModal.tsx', says: ['Add New Class', 'Last Day of Classes', 'Before finals week', 'Cancel', 'Create Class'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' }, anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} title="Add New Class" width={440} footer={<><Button variant="outline">Cancel</Button><Button data-spot="">Create Class</Button></>}>
        <div className="gt-scene-stack">
          <DatePickerField label="First Week of Term" value="2027-01-04" onChange={noop} />
          <DatePickerField label="Last Day of Classes" value="2027-03-12" onChange={noop} helperText="Before finals week" />
        </div>
      </Modal>
    ),
  },
  'create-class-4': {
    from: 'features/app/pages/MyClasses.tsx', says: ['Copy access code', 'Class settings', 'Select'],
    spotlight: { target: SPOT, tag: 'Copy', side: 'beside' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row gt-scene-row--spread">
              <Button size="sm" variant="outline" data-spot="" iconRight={icon('Copy', 14)}><span style={{ fontFamily: 'var(--gt-font-mono)' }}>{dataOf('create-class-4').code}</span></Button>
              <IconButton ariaLabel="Class settings" tooltip={false}>{icon('Pencil', 18)}</IconButton>
            </div>
            <div><div className="gt-scene-heading">{dataOf('create-class-4').class}</div><div className="gt-scene-muted">{sample.class.school} · {sample.class.term}</div></div>
            <div className="gt-scene-row gt-scene-row--spread"><Badge status="class.active" size="sm" /><span className="gt-scene-row gt-scene-name">Select {icon('ArrowRight')}</span></div>
          </div>
        </Card>
      </Page>
    ),
  },

  // ───────── Bring in your roster
  'bring-roster-1': {
    from: 'features/app/components/Roster/ControlBar.tsx', says: ['Upload Roster', 'Timeline', 'Invite All Not Registered'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <Tabs ariaLabel="Roster" value="students" onChange={noop} tabs={[{ value: 'students', label: 'Students' }, { value: 'tas', label: 'TAs' }]} />
        <div className="gt-scene-row" style={{ flexWrap: 'wrap' }}>
          <Button size="sm" variant="outline" iconLeft={icon('Mail', 14)}>Invite All Not Registered</Button>
          <span className="gt-scene-wide"><Button size="sm" variant="outline" iconLeft={icon('Clock', 14)}>Timeline</Button></span>
          <Button size="sm" data-spot="" iconLeft={icon('Upload', 14)}>Upload Roster</Button>
        </div>
      </Page>
    ),
  },
  'bring-roster-2': {
    from: 'features/app/components/Roster/ControlBar.tsx', says: ['Invite All Not Registered'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' }, anchor: 'top',
    draw: () => (
      <Page>
        <div className="gt-scene-row" style={{ paddingTop: 24 }}><Button size="sm" data-spot="" iconLeft={icon('Mail', 14)}>Invite All Not Registered</Button></div>
        <Card padded={false}>
          <Table dense caption="Roster" columns={[{ key: 'name', label: 'Name', rowHeader: true }, { key: 'status', label: 'GrepThink Status', render: (r) => <Badge status={r.status === 'Registered' ? 'roster.registered' : 'roster.not_registered'} size="sm" /> }]}
            rows={dataOf('bring-roster-2').rows.map((r) => ({ id: r.name, ...r }))} />
        </Card>
      </Page>
    ),
  },
  'bring-roster-3': {
    from: 'features/app/components/Roster/InviteModal.tsx', says: ['Send Invitation Emails', 'Recipients', 'Subject', 'Cancel'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' }, anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} title="Send Invitation Emails" width={460} footer={<><Button variant="outline">Cancel</Button><Button data-spot="">{dataOf('bring-roster-3').button}</Button></>}>
        <div className="gt-scene-stack">
          <div><div className="gt-scene-label">Recipients</div><div className="gt-scene-row gt-scene-row--wrap"><Tag onRemove={noop}>tomas@example.edu</Tag><Tag onRemove={noop}>jonah@example.edu</Tag></div></div>
          <Input label="Subject" value={`Join ${sample.class.name} on GrepThink`} onChange={noop} />
        </div>
      </Modal>
    ),
  },

  // ───────── Create a TSR
  'create-tsr-1': {
    from: 'features/app/pages/Modules.tsx', says: ['Assignments', 'TSRs by team'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    draw: () => (
      <Page>
        <Tabs ariaLabel="Modules" value="assignments" onChange={noop} tabs={[{ value: 'assignments', label: 'Assignments' }, { value: 'teams', label: 'TSRs by team' }]} />
        <div className="gt-scene-row gt-scene-row--spread" style={{ paddingTop: 24 }}>
          <span className="gt-scene-heading gt-scene-wide">Assignments</span>
          <Button data-spot="" size="sm" iconLeft={icon('BookOpen')}>Add Assignment</Button>
        </div>
      </Page>
    ),
  },
  'create-tsr-2': {
    from: 'features/app/components/Modules/CreateAssignmentModal.tsx', says: ['Create Assignment', 'Select Template', 'Team Status Report', 'Project Interest Form', 'Post Feedback'],
    spotlight: { target: SPOT, tag: 'Pick this', align: 'end' }, anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Create Assignment" width={460}>
        <div className="gt-scene-stack">
          <h4 className="gt-scene-heading">Select Template</h4>
          {['Team Status Report', 'Project Interest Form', 'Post Feedback'].map((t, i) => <Button key={t} fullWidth variant="outline" aria-pressed={i === 0} data-spot={i === 0 ? '' : undefined}>{t}</Button>)}
        </div>
      </Modal>
    ),
  },
  'create-tsr-3': {
    from: 'features/app/components/Modules/CreateAssignmentModal.tsx', says: ['Assignment Details', 'Assignment Name', 'Open Date & Time', 'Due Date & Time'],
    spotlight: { target: '[data-spot] button', tag: 'Set this', align: 'end' }, anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} title="Create Assignment" width={460}>
        <div className="gt-scene-stack">
          <h4 className="gt-scene-heading">Assignment Details</h4>
          <Input label="Assignment Name" value={dataOf('create-tsr-3').name} onChange={noop} />
          <DatePickerField label="Open Date & Time" showTime value="2027-01-11 09:00" onChange={noop} />
          <div data-spot=""><DatePickerField label="Due Date & Time" showTime value="2027-01-18 23:59" onChange={noop} /></div>
        </div>
      </Modal>
    ),
  },
  'create-tsr-4': {
    from: 'features/app/components/Modules/CreateAssignmentModal.tsx', says: ['Status', 'Draft', dataOf('create-tsr-4').draft, 'Published', dataOf('create-tsr-4').published, 'Create Assignment'],
    spotlight: { target: '[data-spot] .gt-radio:last-of-type, [data-spot] label:last-of-type', tag: 'Pick this', side: 'bottom', align: 'end' }, anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} title="Create Assignment" width={460} footer={<><Button variant="outline">Cancel</Button><Button>Create Assignment</Button></>}>
        <div data-spot="">
          <RadioGroup legend="Status" variant="card" value="published" onChange={noop} options={[
            { value: 'draft', label: 'Draft', description: dataOf('create-tsr-4').draft },
            { value: 'published', label: 'Published', description: dataOf('create-tsr-4').published },
          ]} />
        </div>
      </Modal>
    ),
  },
};

/** The TSR graph: the team down both sides, a line from who wrote to whom it is about. The app draws it with SVG of its own. */
function WhoWroteAboutWhom() {
  const row = 34;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(40px, 1fr) auto', gap: 8 }}>
      {[0, 1].map((side) => (
        <div key={side} style={{ gridColumn: side ? 3 : 1, gridRow: 1 }}>
          {names.map((n) => <div key={n} className="gt-scene-name" style={{ height: row, display: 'flex', alignItems: 'center' }}>{n.split(' ')[0]}</div>)}
        </div>
      ))}
      <svg viewBox={`0 0 100 ${row * 4}`} preserveAspectRatio="none" style={{ gridColumn: 2, gridRow: 1, width: '100%', height: row * 4 }} fill="none">
        {names.flatMap((_, i) => names.map((__, j) => (i === j ? null : (
          <path key={`${i}${j}`} d={`M0 ${row * (i + 0.5)}C50 ${row * (i + 0.5)} 50 ${row * (j + 0.5)} 100 ${row * (j + 0.5)}`} stroke={TSR_CHART[j]} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        ))))}
      </svg>
    </div>
  );
}

/** Every scene by id, with the name of its place from the data. */
export const SCENES = Object.fromEntries(Object.entries(scenes).map(([id, s]) => [id, { id, place: source.scenes[id].place, ...s }]));
