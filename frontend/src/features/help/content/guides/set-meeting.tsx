import { Plus, Video } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import { Select } from '@components/Select/Select';
import type { DrawnScene, Guide } from '../../guideTypes';
import { MeetingCard } from '../parts/MeetingCard';
import { Page } from '../parts/Page';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'set-meeting',
  title: 'Set your meeting',
  outcome: 'Each of your teams knows when and where you meet.',
  icon: 'CalendarCheck',
  open: { to: '/app/ta-meetings', label: 'TA Meetings' },
  steps: [
    { text: 'Open **TA Meetings** and press **Add Zoom link** on a team.', scene: 'set-meeting-1' },
    { text: 'Paste the Zoom link, then set the day and the time.', scene: 'set-meeting-2' },
    { text: 'Press **Save link**: your team now sees **Join Zoom**.', scene: 'set-meeting-3' },
  ],
};

const { url, day, time } = sample.meeting;

export const scenes: Record<string, DrawnScene> = {
  'set-meeting-1': {
    place: 'TA Meetings',
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx',
    says: ['MEETING TIME', 'Not scheduled', 'ASSIGNED TA', 'ATTENDANCE', 'Not taken', 'No Zoom link yet', 'Add Zoom link'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <MeetingCard actions={<Button size="sm" variant="outline" className="gt-scene-add-zoom" data-spot="" iconLeft={<Plus size={16} />}>Add Zoom link</Button>} />
      </Page>
    ),
  },
  'set-meeting-2': {
    place: 'Add Zoom link',
    from: 'features/app/components/TAManagement/AddZoomModal.tsx',
    says: ['Add Zoom link', 'Zoom meeting URL', 'Meeting day', 'Meeting time', 'Cancel', 'Save link'],
    spotlight: { target: `${SPOT} input`, tag: 'Paste here', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Modal
        {...dialog}
        title="Add Zoom link"
        subtitle={`${sample.team} · ${day} · ${time}`}
        width={460}
        footer={<><Button variant="outline">Cancel</Button><Button>Save link</Button></>}
      >
        <div className="gt-scene-stack">
          <div data-spot=""><Input label="Zoom meeting URL" value={url} onChange={noop} /></div>
          <div className="gt-scene-two">
            <Select label="Meeting day" value={day} onChange={noop} options={[{ value: day, label: day }]} />
            <Input label="Meeting time" value={time} onChange={noop} />
          </div>
        </div>
      </Modal>
    ),
  },
  'set-meeting-3': {
    place: 'TA Meetings',
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx',
    says: ['MEETING TIME', 'Meets weekly', 'YOUR STATUS', 'Not marked yet', 'Join Zoom'],
    spotlight: { target: SPOT, tag: 'They see this', side: 'bottom' },
    draw: () => (
      <Page>
        <MeetingCard scheduled asStudent actions={<Button size="sm" className="gt-scene-join-zoom" data-spot="" iconLeft={<Video size={16} />}>Join Zoom</Button>} />
      </Page>
    ),
  },
};
