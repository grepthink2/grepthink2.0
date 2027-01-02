import {
  Blocks,
  BookOpen,
  CalendarCheck,
  ChartColumn,
  CirclePlus,
  CircleQuestionMark,
  ClipboardCheck,
  ClipboardList,
  Compass,
  Folder,
  FolderKanban,
  FolderPlus,
  Handshake,
  House,
  IdCard,
  LayoutDashboard,
  LibraryBig,
  ListChecks,
  ListTodo,
  LogIn,
  MessageSquare,
  NotebookPen,
  Settings,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ClassRole } from '@/lib/api';

export type UserRole = 'instructor' | 'student';

export interface SidebarItem {
  label: string;
  /** The item's page, or for an `external` item the address it opens. */
  path: string;
  icon: LucideIcon;
  /** Pages this item also stays lit on, besides its own page and the pages under it. */
  alsoActiveOn?: readonly string[];
  /** A link to another site, opened in a new tab (the class's "Tasks - External" board). */
  external?: boolean;
}

/** Which group it is, in every role that has it: Team and Teams are one, so it stays open from class to class. */
export type SidebarGroupId = 'classes' | 'team' | 'coursework' | 'tas' | 'ta-duties';

/** Pages in no group: always in sight. */
export interface LoosePages {
  id?: undefined;
  items: SidebarItem[];
}

/** Pages under a title that opens and closes. */
export interface SidebarGroup {
  id: SidebarGroupId;
  title: string;
  icon: LucideIcon;
  items: SidebarItem[];
}

export type SidebarSectionId = 'main' | 'classes' | 'class' | 'footer';

export interface SidebarSection {
  id: SidebarSectionId;
  groups: (LoosePages | SidebarGroup)[];
}

/**
 * How the desktop rail answers the pointer: it opens once the pointer has rested on it, so one only
 * passing through does not flicker it, and closes a moment after the pointer leaves.
 */
export const SIDEBAR_HOVER = { openDelayMs: 150, closeDelayMs: 300 } as const;

const HOME: SidebarItem = { label: 'Home', path: '/app/home', icon: House };
const MESSAGES: SidebarItem = { label: 'Messages', path: '/app/messages', icon: MessageSquare };
const ANALYTICS: SidebarItem = { label: 'Analytics', path: '/app/analytics', icon: ChartColumn };
const MY_CLASSES: SidebarItem = { label: 'My Classes', path: '/app/my-classes', icon: BookOpen };
const CREATE_CLASS: SidebarItem = { label: 'Create Class', path: '/app/create-class', icon: CirclePlus };
const JOIN_CLASS: SidebarItem = { label: 'Join Class', path: '/app/join-class', icon: LogIn };

const TA_MEETINGS: SidebarItem = { label: 'TA Meetings', path: '/app/ta-meetings', icon: CalendarCheck };
const ASSIGNMENTS: SidebarItem = { label: 'Assignments', path: '/app/assignments', icon: ClipboardList };

const instructorClassGroups: SidebarSection['groups'] = [
  { items: [{ label: 'Dashboard', path: '/app/dashboard', icon: LayoutDashboard }] },
  {
    id: 'team',
    title: 'Teams',
    icon: Handshake,
    items: [
      // The instructor has no Create Project item, so Projects owns that flow too.
      { label: 'Projects', path: '/app/projects', icon: FolderKanban, alsoActiveOn: ['/app/create-project', '/app/forms/project'] },
      { label: 'Roster', path: '/app/roster', icon: Users },
    ],
  },
  {
    id: 'coursework',
    title: 'Coursework',
    icon: NotebookPen,
    items: [
      // The form builder has no item of its own: each form is lit under the page it belongs to.
      { label: 'Modules', path: '/app/modules', icon: Blocks, alsoActiveOn: ['/app/forms/assignment'] },
      { label: 'Final Reviews', path: '/app/ta-review/final-reviews', icon: ClipboardCheck, alsoActiveOn: ['/app/forms/review'] },
    ],
  },
  {
    id: 'tas',
    title: 'TAs',
    icon: IdCard,
    items: [{ label: 'TA Management', path: '/app/ta-management', icon: UserCog }, TA_MEETINGS],
  },
];

/** A student's team, and a TA's. */
const teamGroup: SidebarGroup = {
  id: 'team',
  title: 'Team',
  icon: Handshake,
  items: [
    { label: 'My Project', path: '/app/my-project', icon: Folder },
    { label: 'Browse Projects', path: '/app/browse-projects', icon: Compass },
    { label: 'Create Project', path: '/app/create-project', icon: FolderPlus },
    { label: 'Roster', path: '/app/roster', icon: Users },
  ],
};

const studentClassGroups: SidebarSection['groups'] = [
  teamGroup,
  { id: 'coursework', title: 'Coursework', icon: NotebookPen, items: [ASSIGNMENTS, TA_MEETINGS] },
];

const taClassGroups: SidebarSection['groups'] = [
  {
    id: 'ta-duties',
    title: 'TA Duties',
    icon: IdCard,
    items: [
      TA_MEETINGS,
      // TSRs sits on /app/ta-review and owns each review under it.
      { label: 'TSRs', path: '/app/ta-review', icon: ListChecks },
      { label: 'Final Reviews', path: '/app/ta-review/final-reviews', icon: ClipboardCheck },
    ],
  },
  teamGroup,
  { id: 'coursework', title: 'Coursework', icon: NotebookPen, items: [ASSIGNMENTS] },
];

const FOOTER: SidebarSection = {
  id: 'footer',
  groups: [
    {
      items: [
        { label: 'Settings', path: '/app/settings', icon: Settings },
        { label: 'Help Center', path: '/app/help-center', icon: CircleQuestionMark },
      ],
    },
  ],
};

/** The class's groups, Coursework closing with the class's own task board when it has one. */
function withTasksLink(groups: SidebarSection['groups'], externalTasksUrl: string | null): SidebarSection['groups'] {
  if (!externalTasksUrl) return groups;
  const tasks: SidebarItem = { label: 'Tasks - External', path: externalTasksUrl, icon: ListTodo, external: true };
  return groups.map((group) => (group.id === 'coursework' ? { ...group, items: [...group.items, tasks] } : group));
}

/**
 * The sidebar for an account and its role in the selected class (`undefined` while the classes
 * load, `null` with no class selected). The top sections follow what the account can do. The
 * class section follows the class role, a TA's own duties first; while the classes load it is the account's usual one, so
 * it does not pop in, and with no class selected it is hidden. `externalTasksUrl` is the selected
 * class's "Tasks - External" link, already checked to be http(s); every role sees it.
 */
export function buildSidebarConfig({
  canCreateClasses,
  classRole,
  externalTasksUrl = null,
}: {
  canCreateClasses: boolean;
  classRole: ClassRole | null | undefined;
  externalTasksUrl?: string | null;
}): SidebarSection[] {
  const sections: SidebarSection[] = [
    { id: 'main', groups: [{ items: canCreateClasses ? [HOME, MESSAGES, ANALYTICS] : [HOME, MESSAGES] }] },
    {
      id: 'classes',
      groups: [{ id: 'classes', title: 'Classes', icon: LibraryBig, items: [MY_CLASSES, canCreateClasses ? CREATE_CLASS : JOIN_CLASS] }],
    },
  ];
  const role = classRole === undefined ? (canCreateClasses ? 'instructor' : 'student') : classRole;
  const classSection = (groups: SidebarSection['groups']): SidebarSection => ({
    id: 'class',
    groups: withTasksLink(groups, externalTasksUrl),
  });
  if (role === 'instructor') sections.push(classSection(instructorClassGroups));
  else if (role === 'ta') sections.push(classSection(taClassGroups));
  else if (role === 'student') sections.push(classSection(studentClassGroups));
  sections.push(FOOTER);
  return sections;
}

/**
 * The path of the item lit on `pathname`: the item whose page it is, or whose page it sits under (a
 * project under Projects, a review under TSRs). The most specific item wins when several match, so
 * Final Reviews, which lives under /app/ta-review/, beats TSRs. Null on a page no item lists.
 */
export function activeItemPath(sections: SidebarSection[], pathname: string): string | null {
  let best: { path: string; specificity: number } | null = null;
  for (const section of sections) {
    for (const group of section.groups) {
      for (const item of group.items) {
        for (const root of [item.path, ...(item.alsoActiveOn ?? [])]) {
          if (pathname !== root && !pathname.startsWith(`${root}/`)) continue;
          if (!best || root.length > best.specificity) best = { path: item.path, specificity: root.length };
        }
      }
    }
  }
  return best?.path ?? null;
}

/** The group that lists the page at `path`; null for a page in no group. */
export function groupOf(sections: SidebarSection[], path: string | null): SidebarGroupId | null {
  for (const { groups } of sections) {
    for (const group of groups) {
      if (group.id && group.items.some((item) => item.path === path)) return group.id;
    }
  }
  return null;
}

/** What is open as a session starts: the current page's group, and Classes while no class is selected. */
export function groupsAtStart(
  sections: SidebarSection[],
  activePath: string | null,
  classRole: ClassRole | null | undefined,
): SidebarGroupId[] {
  // With no class, Classes is the only group there is.
  if (classRole === null) return ['classes'];
  const current = groupOf(sections, activePath);
  return current ? [current] : [];
}
