import { ChevronRight } from 'lucide-react';
import { buildSidebarConfig } from '@features/app/config/sidebar';
import type { HelpRole } from '../../guideTypes';
import './parts.scss';

interface SidebarSceneProps {
  /** Whose sidebar. */
  role: HelpRole;
  /** The titles of the first and the last group in the picture. */
  from: string;
  to: string;
  /** The page the step is about. Its group is the open one. */
  mark: string;
}

/**
 * A stretch of the app's sidebar, with the edge of a page beside it. Its groups and pages are the sidebar's own: the
 * group of the marked page is open, and the others are their titles alone.
 */
export function SidebarScene({ role, from, to, mark }: SidebarSceneProps) {
  const groups = buildSidebarConfig({ canCreateClasses: role === 'instructor', classRole: role })
    .flatMap((section) => section.groups);
  const at = (title: string) => groups.findIndex((group) => group.id && group.title === title);
  return (
    <div className="gt-scene-shell">
      <div className="gt-scene-sidebar">
        {groups.slice(at(from), at(to) + 1).map((group) => {
          const open = !group.id || group.items.some(({ label }) => label === mark);
          return (
            <div key={group.id ?? group.items[0].label} className={group.id && 'gt-scene-sidebar__group'}>
              {group.id && (
                <span className="gt-scene-sidebar__title">
                  <group.icon size={18} />
                  {group.title}
                  <ChevronRight size={16} className={open ? 'gt-scene-sidebar__chevron--open' : undefined} />
                </span>
              )}
              {open && group.items.map(({ label, icon: Icon }) => (
                <span key={label} className="gt-scene-sidebar__item" data-spot={label === mark ? '' : undefined}>
                  <Icon size={18} />
                  {label}
                </span>
              ))}
            </div>
          );
        })}
      </div>
      <div className="gt-scene-shell__page"><span /><span /><span /><span /></div>
    </div>
  );
}
