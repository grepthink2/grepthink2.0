import { SquarePen } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { DatePickerField } from '@components/DatePickerField/DatePickerField';
import { Drawer } from '@components/Drawer/Drawer';
import { Table } from '@components/Table/Table';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { dialog, noop, SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'late-submissions-instructor',
  title: 'Accept late submissions',
  outcome: 'A TSR that takes submissions after its deadline.',
  icon: 'ClipboardList',
  open: { to: '/app/modules', label: 'Modules' },
  steps: [
    { text: 'Open **Modules** and press **Edit** on a TSR past its deadline.', scene: 'late-submissions-instructor-1' },
    { text: 'Set the new cutoff in **Accept late submissions until**.', scene: 'late-submissions-instructor-2' },
    { text: 'Press **Save**: late work is taken until then, and marked late.', scene: 'late-submissions-instructor-3' },
  ],
};

const TSRS = [
  { id: '3', title: 'TSR 3', due: 'Feb 3, 2027' },
  { id: '4', title: 'TSR 4', due: 'Feb 10, 2027' },
  { id: '5', title: 'TSR 5', due: 'Feb 17, 2027' },
];
const LATE = TSRS[TSRS.length - 1];
const DUE = '2027-02-17 23:59';
const UNTIL = '2027-02-19 23:59';
const EDITOR = 'features/app/components/Modules/AssignmentEditorModal.tsx';

export const scenes: Record<string, DrawnScene> = {
  'late-submissions-instructor-1': {
    place: 'Modules',
    from: 'features/app/components/Modules/AssignmentList.tsx',
    says: ['<th>Title</th>', '<th>Due Date</th>', '<th>Status</th>', '<th>Actions</th>', 'SquarePen', 'Edit </button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => (
      <Page tight>
        <Card padded={false}>
          <Table
            dense
            caption="Assignments"
            columns={[
              { key: 'title', label: 'Title', rowHeader: true },
              { key: 'due', label: 'Due Date', className: 'gt-scene-wide' },
              { key: 'status', label: 'Status', render: () => <Badge status="assignment.closed" size="sm" /> },
              {
                key: 'actions',
                label: 'Actions',
                render: ({ id }) => (
                  <Button size="sm" variant="ghost" data-spot={id === LATE.id ? '' : undefined} iconLeft={<SquarePen size={13} />}>Edit</Button>
                ),
              },
            ]}
            rows={TSRS}
          />
        </Card>
      </Page>
    ),
  },
  'late-submissions-instructor-2': {
    place: 'Edit Assignment',
    from: EDITOR,
    says: ['Edit Assignment', 'Due Date & Time', 'The deadline has passed.', 'Accept late submissions until'],
    spotlight: { target: `${SPOT} button`, tag: 'Set this', side: 'bottom', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Drawer {...dialog} title="Edit Assignment" width="100%">
        <div className="gt-scene-stack" style={{ paddingBottom: 16 }}>
          <DatePickerField label="Due Date & Time" showTime disabled value={DUE} onChange={noop} />
          <div className="gt-scene-muted">The deadline has passed.</div>
          <div data-spot=""><DatePickerField label="Accept late submissions until" showTime value={UNTIL} onChange={noop} /></div>
        </div>
      </Drawer>
    ),
  },
  'late-submissions-instructor-3': {
    place: 'Edit Assignment',
    from: EDITOR,
    says: ['Edit Assignment', 'Accept late submissions until', 'Remove late window', 'Delete </Button>', 'Cancel', 'Save </Button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'top', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Drawer
        {...dialog}
        title="Edit Assignment"
        width="100%"
        footer={(
          <>
            <Button variant="outline" className="gt-scene-wide">Delete</Button>
            <Button variant="outline">Cancel</Button>
            <Button data-spot="">Save</Button>
          </>
        )}
      >
        <div className="gt-scene-stack">
          <DatePickerField label="Accept late submissions until" showTime value={UNTIL} onChange={noop} />
          <div className="gt-scene-muted">Remove late window</div>
        </div>
      </Drawer>
    ),
  },
};
