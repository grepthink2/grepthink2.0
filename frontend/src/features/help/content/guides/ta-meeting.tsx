import { Video } from 'lucide-react';
import { Button } from '@components/Button/Button';
import type { DrawnScene, Guide } from '../../guideTypes';
import { MeetingCard } from '../parts/MeetingCard';
import { Page } from '../parts/Page';
import { SidebarScene } from '../parts/SidebarScene';
import { SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'ta-meeting',
  title: 'See your TA meeting',
  outcome: 'You know when your team meets its TA, and the Zoom link.',
  icon: 'CalendarCheck',
  open: { to: '/app/ta-meetings', label: 'TA Meetings' },
  steps: [
    { text: 'Open **TA Meetings**, under **Coursework** in the sidebar.', scene: 'ta-meeting-1' },
    { text: 'Check the **MEETING TIME**, and press **Join Zoom** when it starts.', scene: 'ta-meeting-2' },
  ],
};

export const scenes: Record<string, DrawnScene> = {
  'ta-meeting-1': {
    place: 'Sidebar',
    from: 'features/app/config/sidebar.ts',
    says: ["title: 'Team'", "title: 'Coursework'", 'Assignments', 'TA Meetings'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => <SidebarScene role="student" from="Team" to="Coursework" mark="TA Meetings" />,
  },
  'ta-meeting-2': {
    place: 'TA Meetings',
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx',
    says: ['MEETING TIME', 'ASSIGNED TA', 'YOUR STATUS', 'Not marked yet', 'Meets weekly', 'Join Zoom'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <MeetingCard scheduled asStudent actions={<Button size="sm" className="gt-scene-join-zoom" data-spot="" iconLeft={<Video size={16} />}>Join Zoom</Button>} />
      </Page>
    ),
  },
};
