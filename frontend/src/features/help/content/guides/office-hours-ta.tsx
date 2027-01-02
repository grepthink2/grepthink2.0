import { CalendarDays } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import { Select } from '@components/Select/Select';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'office-hours-ta',
  title: 'Post your office hours',
  outcome: 'Your weekly office hours on everyone\'s schedule.',
  icon: 'CalendarCheck',
  open: { to: '/app/home', label: 'Home · Schedule' },
  steps: [
    { text: 'Open **Home** and press **Office hours** on the Schedule card.', scene: 'office-hours-ta-1' },
    { text: 'Press **Add office hours**.', scene: 'office-hours-ta-2' },
    { text: 'Set **Day**, **Starts at** and **Length**, then a room or Zoom link.', scene: 'office-hours-ta-3' },
    { text: 'Press **Add office hours** to put them on the class\'s schedule.', scene: 'office-hours-ta-4' },
  ],
};

const FORM = 'features/officeHours/OfficeHoursModal.tsx';
const only = (label: string) => [{ value: label, label }];
const place = (
  <>
    <Input label="Room" optional value="Room 204" onChange={noop} helperText="A room, a Zoom link, or both." />
    <Input label="Zoom link" optional value={sample.meeting.url} onChange={noop} />
  </>
);
const foot = (marked = false) => (
  <><Button variant="outline">Cancel</Button><Button data-spot={marked ? '' : undefined}>Add office hours</Button></>
);

export const scenes: Record<string, DrawnScene> = {
  'office-hours-ta-1': {
    place: 'Home',
    from: 'features/officeHours/OfficeHoursButton.tsx',
    says: ['> Office hours </Button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Page top>
        <Card>
          <div className="gt-scene-row gt-scene-row--spread">
            <span className="gt-scene-heading">Schedule</span>
            <Button size="sm" variant="outline" data-spot="">Office hours</Button>
          </div>
          <EmptyState variant="card" icon={<CalendarDays size={18} />} title="Nothing scheduled this week" />
        </Card>
      </Page>
    ),
  },
  'office-hours-ta-2': {
    place: 'Your office hours',
    from: FORM,
    says: ["'Your office hours'", '>Yours<', '> Add office hours </Button>', 'Everyone in the class sees them on their schedule', '>Done<'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    draw: () => (
      <Modal {...dialog} title="Your office hours" width={460} footer={<Button variant="outline">Done</Button>}>
        <div className="gt-scene-stack">
          <div className="gt-scene-row gt-scene-row--spread" style={{ marginTop: 20 }}> {/* room for the tag, clear of the × */}
            <span className="gt-scene-heading">Yours</span>
            <Button size="sm" variant="outline" data-spot="">Add office hours</Button>
          </div>
          <div className="gt-scene-muted" style={{ whiteSpace: 'normal' }}>
            Everyone in the class sees them on their schedule, every week through the end of the term.
          </div>
        </div>
      </Modal>
    ),
  },
  'office-hours-ta-3': {
    place: 'Add office hours',
    from: FORM,
    says: ["'Add office hours'", 'label="Day"', 'label="Starts at"', 'Campus time (', 'label="Length"', 'label="Room"', 'A room, a Zoom link, or both.', 'label="Zoom link"'],
    spotlight: { target: SPOT, tag: 'Set this', side: 'bottom', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Add office hours" onBack={noop} width={460} footer={foot()}>
        <div className="gt-scene-stack">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(108px, 1fr))', gap: 12 }}>
            <Select label="Day" value="Monday" onChange={noop} options={only('Monday')} />
            <div data-spot=""><Input label="Starts at" value="3:00 PM" onChange={noop} helperText="Campus time (PT)" /></div>
            <Select label="Length" value="1 h" onChange={noop} options={only('1 h')} />
          </div>
          {place}
        </div>
      </Modal>
    ),
  },
  'office-hours-ta-4': {
    place: 'Add office hours',
    from: FORM,
    says: [": 'Add office hours'} </Button>", 'label="Room"', 'A room, a Zoom link, or both.', 'label="Zoom link"', '>Cancel<'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} title="Add office hours" onBack={noop} width={460} footer={foot(true)}>
        <div className="gt-scene-stack">{place}</div>
      </Modal>
    ),
  },
};
