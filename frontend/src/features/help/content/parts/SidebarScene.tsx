import { Fragment } from 'react';
import { buildSidebarConfig } from '@features/app/config/sidebar';
import type { HelpRole } from '../../guideTypes';
import './parts.scss';

interface SidebarSceneProps {
  /** Whose sidebar. */
  role: HelpRole;
  /** The headings of the first and the last group in the picture. */
  from: string;
  to: string;
  /** The item the step is about. */
  mark: string;
}

/** A stretch of the app's sidebar, with the edge of a page beside it. Its groups and items are the sidebar's own. */
export function SidebarScene({ role, from, to, mark }: SidebarSceneProps) {
  const groups = buildSidebarConfig({ canCreateClasses: role === 'instructor', classRole: role })
    .flatMap((section) => section.groups.map((group) => ({ title: group.title ?? section.title, items: group.items })));
  const shown = groups.slice(
    groups.findIndex((group) => group.title === from),
    groups.findIndex((group) => group.title === to) + 1,
  );
  return (
    <div className="gt-scene-shell">
      <div className="gt-scene-sidebar">
        {shown.map(({ title, items }) => (
          <Fragment key={items[0].label}>
            {title && <span className="gt-scene-sidebar__group">{title}</span>}
            {items.map(({ label, icon: Icon }) => (
              <span key={label} className="gt-scene-sidebar__item" data-spot={label === mark ? '' : undefined}>
                <Icon size={18} />
                {label}
              </span>
            ))}
          </Fragment>
        ))}
      </div>
      <div className="gt-scene-shell__page"><span /><span /><span /><span /></div>
    </div>
  );
}
