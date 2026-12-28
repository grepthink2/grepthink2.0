import React from 'react';
import { Avatar, Badge, Card, Icon } from '@gt/kit';

/** Nothing in a scene answers, and React wants a handler on a controlled field. */
export const noop = () => {};

const ITEMS = {
  student: [['Classes', [['My Classes', 'BookOpen'], ['Join Class', 'LogIn']]], ['Team', [['My Project', 'Folder'], ['Browse Projects', 'Compass'], ['Create Project', 'FolderPlus']]]],
  ta: [['Class', [['Roster', 'Users'], ['TA Meetings', 'CalendarCheck']]], ['TA Review', [['TSRs', 'ListChecks'], ['Final Reviews', 'ClipboardCheck']]]],
  instructor: [['Classes', [['My Classes', 'BookOpen'], ['Create Class', 'CirclePlus']]], ['Teams', [['Projects', 'FolderKanban'], ['Roster', 'Users']]]],
};

/** A stretch of the app's sidebar, drawn as Sidebar.tsx draws it, with the edge of a page beside it. */
export function SidebarScene({ role, mark }) {
  return (
    <div className="gt-scene-shell">
      <div className="gt-scene-sidebar">
        {ITEMS[role].map(([title, items]) => (
          <React.Fragment key={title}>
            <span className="gt-scene-sidebar__group">{title}</span>
            {items.map(([label, icon]) => (
              <span key={label} className="gt-scene-sidebar__item" data-spot={label === mark ? '' : undefined}><Icon name={icon} size={18} />{label}</span>
            ))}
          </React.Fragment>
        ))}
      </div>
      <div className="gt-scene-shell__page"><span /><span /><span /><span /></div>
    </div>
  );
}

/** A page's own region: on the canvas, padded, its contents centred or from the top. */
export const Page = ({ top = false, tight = false, children }) => <div className={`gt-scene-page${top ? ' gt-scene-page--top' : ''}${tight ? ' gt-scene-page--tight' : ''}`}>{children}</div>;

/** One cell of a meeting card: its caps label over its value. */
export const Cell = ({ label, wide = false, children }) => (
  <div className={wide ? 'gt-scene-wide' : undefined}><span className="gt-scene-caps">{label}</span><span className="gt-scene-name">{children}</span></div>
);

/** A team's meeting card, as TeamMeetingCard.tsx lays it out. */
export function MeetingCard({ team, ta, time, attendance, actions, children }) {
  return (
    <Card>
      <div className="gt-scene-stack">
        <div className="gt-scene-row">
          <Avatar name={team} size="md" decorative />
          <div className="gt-scene-grow"><div className="gt-scene-heading">{team}</div><div className="gt-scene-muted" style={{ whiteSpace: 'nowrap' }}>4 members</div></div>
          <span className="gt-scene-wide"><Badge tone={time ? 'success' : 'warning'} size="sm">{time ? 'Meets weekly' : 'No Zoom link yet'}</Badge></span>
        </div>
        {children || (
          <div className="gt-scene-cells">
            <Cell label="MEETING TIME">{time || <span className="gt-scene-muted">Not scheduled</span>}</Cell>
            <Cell label="ASSIGNED TA" wide>{ta}</Cell>
            <Cell label="ATTENDANCE">{attendance || <span className="gt-scene-muted">Not taken</span>}</Cell>
          </div>
        )}
        {actions ? <div className="gt-scene-row gt-scene-row--wrap">{actions}</div> : null}
      </div>
    </Card>
  );
}
