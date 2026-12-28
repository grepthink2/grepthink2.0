import React from 'react';
import type { Student } from './assignTypes';
import StatTooltip from './StatTooltip';
import './GroupTooltip.scss';

interface GroupTooltipProps {
  /** All members of the group, including the subject student (usually rendered bold). */
  members: Student[];
  /** ID of the student this tooltip is anchored to (shown highlighted in the list). */
  selfId: string;
  /** The trigger element (typically a badge). */
  children: React.ReactNode;
}

/** The tooltip on a student's team badge: every member of their group. */
const GroupTooltip: React.FC<GroupTooltipProps> = ({ members, selfId, children }) => (
  <StatTooltip
    focusable={false}
    label={
      <>
        <span className="group-tooltip__title">Group</span>
        {members.map((m) => (
          <React.Fragment key={m.id}>
            {' '}
            <span className={`group-tooltip__member${m.id === selfId ? ' group-tooltip__member--self' : ''}`}>
              {m.name}
            </span>
          </React.Fragment>
        ))}
      </>
    }
  >
    {children}
  </StatTooltip>
);

export default GroupTooltip;
