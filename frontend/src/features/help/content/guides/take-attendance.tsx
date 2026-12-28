import { Users, Video } from 'lucide-react';
import { Avatar } from '@components/Avatar/Avatar';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { SegmentedControl } from '@components/SegmentedControl/SegmentedControl';
import { ATTENDANCE_OPTIONS, type AttendanceStatus } from '@features/app/components/TAManagement/taTypes';
import type { DrawnScene, Guide } from '../../guideTypes';
import { MeetingCard } from '../parts/MeetingCard';
import { Page } from '../parts/Page';
import { noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'take-attendance',
  title: 'Take attendance',
  outcome: 'This week\'s attendance saved for the team.',
  icon: 'ListChecks',
  open: { to: '/app/ta-meetings', label: 'TA Meetings' },
  steps: [
    { text: 'At the meeting, open **TA Meetings** and press **Check-in**.', scene: 'take-attendance-1' },
    { text: 'Mark each student **Present**, **Late** or **Absent**.', scene: 'take-attendance-2' },
    { text: 'Everyone there? Press **Mark all present** instead.', scene: 'take-attendance-3' },
  ],
};

const { team, members } = sample;
/** Two are marked, and the third is being marked. */
const MARKED: AttendanceStatus[] = ['present', 'late', 'unmarked', 'unmarked'];
const MARKING = 2;

/** One student's row of the check-in, with its three choices. */
const row = (name: string, status: AttendanceStatus, marking = false) => (
  <div
    key={name}
    className="gt-scene-row gt-scene-row--wrap"
    style={marking ? { marginTop: 22 } : undefined} // room for the tag
    data-spot={marking ? '' : undefined}
  >
    <Avatar name={name} size="xs" decorative />
    <span className="gt-scene-name gt-scene-grow">{name}</span>
    <SegmentedControl<AttendanceStatus> ariaLabel={name} size="sm" value={status} onChange={noop} options={ATTENDANCE_OPTIONS} />
  </div>
);

export const scenes: Record<string, DrawnScene> = {
  'take-attendance-1': {
    place: 'TA Meetings',
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx',
    says: ['Join Zoom', 'Check-in', 'ATTENDANCE', 'present'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => (
      <Page>
        <MeetingCard
          scheduled
          actions={(
            <>
              <Button size="sm" className="gt-scene-join-zoom" iconLeft={<Video size={16} />}>Join Zoom</Button>
              <Button size="sm" variant="outline" data-spot="" iconLeft={<Users size={16} />}>Check-in</Button>
            </>
          )}
        />
      </Page>
    ),
  },
  'take-attendance-2': {
    place: 'TA Meetings · Check-in',
    from: 'features/app/components/TAManagement/taTypes.ts',
    says: ["label: 'Present'", "label: 'Late'", "label: 'Absent'"],
    spotlight: { target: `${SPOT} [role="radiogroup"]`, tag: 'Pick one', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">{members.map((name, i) => row(name, MARKED[i], i === MARKING))}</div>
        </Card>
      </Page>
    ),
  },
  'take-attendance-3': {
    place: 'TA Meetings · Check-in',
    from: 'features/app/components/TAManagement/TeamMeetingCard.tsx',
    says: ['members', 'Check-in · Week', 'Mark all present'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Page top>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <Avatar name={team} size="md" decorative />
              <div className="gt-scene-grow">
                <div className="gt-scene-heading">{team}</div>
                <div className="gt-scene-muted">{members.length} members</div>
              </div>
            </div>
            <div className="gt-scene-row gt-scene-row--spread gt-scene-row--wrap">
              <span className="gt-scene-name">Check-in · Week 3</span>
              <Button size="sm" variant="ghost" data-spot="">Mark all present</Button>
            </div>
            {members.map((name) => row(name, 'unmarked'))}
          </div>
        </Card>
      </Page>
    ),
  },
};
