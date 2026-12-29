import { CalendarDays } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import { Select } from '@components/Select/Select';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'office-hours-instructor',
  title: 'Post your office hours',
  outcome: 'Your weekly office hours on everyone\'s schedule.',
  icon: 'CalendarCheck',
  open: { to: '/app/home', label: 'Home · Schedule' },
  steps: [
    { text: 'Open **Home** and press **Office hours** on the Schedule card.', scene: 'office-hours-instructor-1' },
    { text: 'Press **Add office hours**.', scene: 'office-hours-instructor-2' },
    { text: 'Set **Day**, **Starts at** and **Length**, then a **Room** or **Zoom link**.', scene: 'office-hours-instructor-3' },
    { text: 'Press **Add office hours** to put them on everyone\'s schedule.', scene: 'office-hours-instructor-4' },
  ],
};

const { day, url } = sample.meeting;
const MODAL = 'features/officeHours/OfficeHoursModal.tsx';
const ROOM = 'Room 215';

export const scenes: Record<string, DrawnScene> = {
  'office-hours-instructor-1': {
    place: 'Home',
    from: 'features/officeHours/OfficeHoursButton.tsx',
    says: ['Office hours </Button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'top', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack" style={{ paddingTop: 16 }}>
            <div className="gt-scene-row gt-scene-row--spread">
              <div className="gt-scene-row"><CalendarDays size={18} /><span className="gt-scene-heading">Schedule</span></div>
              <Button size="sm" variant="outline" data-spot="">Office hours</Button>
            </div>
            <Card bordered>
              <div className="gt-scene-row gt-scene-row--center" style={{ minHeight: 72 }}>
                <span className="gt-scene-name">Nothing scheduled this week</span>
              </div>
            </Card>
          </div>
        </Card>
      </Page>
    ),
  },
  'office-hours-instructor-2': {
    place: 'Your office hours',
    from: MODAL,
    says: ['Your office hours', 'Yours</h3>', 'Add office hours </Button>', 'You haven’t posted office hours in this class yet.', 'Done'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Your office hours" footer={<Button variant="outline">Done</Button>}>
        <div className="gt-scene-stack">
          <div className="gt-scene-row gt-scene-row--spread" style={{ paddingBottom: 24 }}>
            <span className="gt-scene-heading">Yours</span>
            <Button size="sm" variant="outline" data-spot="">Add office hours</Button>
          </div>
          <div className="gt-scene-muted" style={{ whiteSpace: 'normal' }}>You haven’t posted office hours in this class yet.</div>
        </div>
      </Modal>
    ),
  },
  'office-hours-instructor-3': {
    place: 'Add office hours',
    from: MODAL,
    says: ["'Add office hours'", 'label="Day"', 'label="Starts at"', 'label="Length"', 'label="Room"', 'label="Zoom link"'],
    spotlight: { target: `${SPOT} select`, tag: 'Set this', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Add office hours" onBack={noop}>
        <div className="gt-scene-stack">
          <div className="gt-scene-row" style={{ alignItems: 'flex-start' }}>
            <div className="gt-scene-grow" data-spot="">
              <Select label="Day" value={day} onChange={noop} options={[{ value: day, label: day }]} />
            </div>
            <div className="gt-scene-grow"><Input label="Starts at" type="time" value="14:00" onChange={noop} /></div>
            <div className="gt-scene-grow gt-scene-wide">
              <Select label="Length" value="60" onChange={noop} options={[{ value: '60', label: '1 h' }]} />
            </div>
          </div>
          <Input label="Room" optional value={ROOM} onChange={noop} />
          <Input label="Zoom link" optional value={url} onChange={noop} />
        </div>
      </Modal>
    ),
  },
  'office-hours-instructor-4': {
    place: 'Add office hours',
    from: MODAL,
    says: [": 'Add office hours'} </Button>", 'label="Room"', 'label="Zoom link"', 'Cancel</Button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'top', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal
        {...dialog}
        title="Add office hours"
        onBack={noop}
        footer={<><Button variant="outline">Cancel</Button><Button data-spot="">Add office hours</Button></>}
      >
        <div className="gt-scene-stack">
          <Input label="Room" optional value={ROOM} onChange={noop} />
          <Input label="Zoom link" optional value={url} onChange={noop} />
        </div>
      </Modal>
    ),
  },
};
