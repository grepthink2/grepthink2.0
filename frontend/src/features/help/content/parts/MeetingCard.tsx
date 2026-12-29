import type { ReactNode } from 'react';
import { Avatar } from '@components/Avatar/Avatar';
import { Badge } from '@components/Badge/Badge';
import { Card } from '@components/Card/Card';
import { sample } from '../sample';
import './parts.scss';

interface CellProps {
  label: string;
  /** Left out of a narrow picture. */
  wide?: boolean;
  children: ReactNode;
}

/** One cell of the card: its caps label over its value. */
function Cell({ label, wide = false, children }: CellProps) {
  return (
    <div className={wide ? 'gt-scene-wide' : undefined}>
      <span className="gt-scene-caps">{label}</span>
      <span className="gt-scene-name">{children}</span>
    </div>
  );
}

interface MeetingCardProps {
  /** The team has its Zoom link, day and time. */
  scheduled?: boolean;
  /** As the team sees it: the reader's own status in place of the team's count. */
  asStudent?: boolean;
  /** The card's buttons. */
  actions: ReactNode;
}

/** The sample team's card on TA Meetings, closed, as TeamMeetingCard.tsx lays it out. */
export function MeetingCard({ scheduled = false, asStudent = false, actions }: MeetingCardProps) {
  const { team, ta, meeting, members } = sample;
  return (
    <Card>
      <div className="gt-scene-stack">
        <div className="gt-scene-row">
          <Avatar name={team} size="md" decorative />
          <div className="gt-scene-grow">
            <div className="gt-scene-heading">{team}</div>
            <div className="gt-scene-muted">{members.length} members</div>
          </div>
          <span className="gt-scene-wide"><Badge status={scheduled ? 'meeting.weekly' : 'meeting.no_zoom'} size="sm" /></span>
        </div>
        <div className="gt-scene-cells">
          <Cell label="MEETING TIME">
            {scheduled ? `${meeting.day} · ${meeting.time}` : <span className="gt-scene-muted">Not scheduled</span>}
          </Cell>
          <Cell label="ASSIGNED TA" wide>{ta}</Cell>
          {asStudent ? <Cell label="YOUR STATUS">Not marked yet</Cell> : (
            <Cell label="ATTENDANCE">
              {scheduled ? `0 / ${members.length} present` : <span className="gt-scene-muted">Not taken</span>}
            </Cell>
          )}
        </div>
        <div className="gt-scene-row gt-scene-row--wrap">{actions}</div>
      </div>
    </Card>
  );
}
