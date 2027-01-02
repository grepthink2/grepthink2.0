import { describe, expect, it } from 'vitest';
import type { ClassRole } from '@/lib/api';
import { activeItemPath, buildSidebarConfig, groupOf, groupsAtStart, type SidebarSection } from '../sidebar';

// A section as [id, groups], a group as [id, title, items] and an item as [label, path], so a moved
// path fails as loudly as a renamed label or an item filed under another title.
type PinnedItem = [string, string];
type PinnedGroup = [string | undefined, string | undefined, PinnedItem[]];
type PinnedSection = [string, PinnedGroup[]];
const pin = (section: SidebarSection): PinnedSection => [
  section.id,
  section.groups.map((group) => [group.id, group.id && group.title, group.items.map((item) => [item.label, item.path])]),
];
/** Pages in no group. */
const loose = (...items: PinnedItem[]): PinnedGroup => [undefined, undefined, items];
const sidebar = (canCreateClasses: boolean, classRole: ClassRole | null | undefined) =>
  buildSidebarConfig({ canCreateClasses, classRole }).map(pin);

const HOME: PinnedItem = ['Home', '/app/home'];
const MESSAGES: PinnedItem = ['Messages', '/app/messages'];
const ANALYTICS: PinnedItem = ['Analytics', '/app/analytics'];
const MY_CLASSES: PinnedItem = ['My Classes', '/app/my-classes'];
// The selected class's own task board elsewhere; the item's path is the link itself.
const TASKS_URL = 'https://tasks.grepthink2.com/cse115a';
const TASKS: PinnedItem = ['Tasks - External', TASKS_URL];
const CREATE_CLASS: PinnedItem = ['Create Class', '/app/create-class'];
const JOIN_CLASS: PinnedItem = ['Join Class', '/app/join-class'];

// The account's pages, and its classes.
const INSTRUCTOR_MAIN: PinnedSection = ['main', [loose(HOME, MESSAGES, ANALYTICS)]];
const STUDENT_MAIN: PinnedSection = ['main', [loose(HOME, MESSAGES)]];
const INSTRUCTOR_CLASSES: PinnedSection = ['classes', [['classes', 'Classes', [MY_CLASSES, CREATE_CLASS]]]];
const STUDENT_CLASSES: PinnedSection = ['classes', [['classes', 'Classes', [MY_CLASSES, JOIN_CLASS]]]];

// The selected class's pages, by what they are for.
const INSTRUCTOR_CLASS: PinnedSection = [
  'class',
  [
    loose(['Dashboard', '/app/dashboard']),
    [
      'team',
      'Teams',
      [
        ['Projects', '/app/projects'],
        ['Roster', '/app/roster'],
      ],
    ],
    [
      'coursework',
      'Coursework',
      [
        ['Modules', '/app/modules'],
        ['Final Reviews', '/app/ta-review/final-reviews'],
      ],
    ],
    [
      'tas',
      'TAs',
      [
        ['TA Management', '/app/ta-management'],
        ['TA Meetings', '/app/ta-meetings'],
      ],
    ],
  ],
];
const TEAM: PinnedGroup = [
  'team',
  'Team',
  [
    ['My Project', '/app/my-project'],
    ['Browse Projects', '/app/browse-projects'],
    ['Create Project', '/app/create-project'],
    ['Roster', '/app/roster'],
  ],
];
const STUDENT_CLASS: PinnedSection = [
  'class',
  [
    TEAM,
    [
      'coursework',
      'Coursework',
      [
        ['Assignments', '/app/assignments'],
        ['TA Meetings', '/app/ta-meetings'],
      ],
    ],
  ],
];
// What a TA does for the class comes first. The meetings are in it, so Coursework is without them.
const TA_CLASS: PinnedSection = [
  'class',
  [
    [
      'ta-duties',
      'TA Duties',
      [
        ['TA Meetings', '/app/ta-meetings'],
        ['TSRs', '/app/ta-review'],
        ['Final Reviews', '/app/ta-review/final-reviews'],
      ],
    ],
    TEAM,
    ['coursework', 'Coursework', [['Assignments', '/app/assignments']]],
  ],
];
const FOOTER: PinnedSection = ['footer', [loose(['Settings', '/app/settings'], ['Help Center', '/app/help-center'])]];

describe('buildSidebarConfig', () => {
  it('groups the instructor sidebar for a class you teach', () => {
    expect(sidebar(true, 'instructor')).toEqual([INSTRUCTOR_MAIN, INSTRUCTOR_CLASSES, INSTRUCTOR_CLASS, FOOTER]);
  });

  it('groups the student sidebar for a student account in a class it takes', () => {
    expect(sidebar(false, 'student')).toEqual([STUDENT_MAIN, STUDENT_CLASSES, STUDENT_CLASS, FOOTER]);
  });

  it('adds the TA Duties group for a student account in a class it TAs', () => {
    expect(sidebar(false, 'ta')).toEqual([STUDENT_MAIN, STUDENT_CLASSES, TA_CLASS, FOOTER]);
  });

  it('shows the student groups plus TA Duties in a class you TA, even for an account that can create classes', () => {
    expect(sidebar(true, 'ta')).toEqual([INSTRUCTOR_MAIN, INSTRUCTOR_CLASSES, TA_CLASS, FOOTER]);
  });

  it('shows the student groups in a class you take, even for an account that can create classes', () => {
    expect(sidebar(true, 'student')).toEqual([INSTRUCTOR_MAIN, INSTRUCTOR_CLASSES, STUDENT_CLASS, FOOTER]);
  });

  it("shows the account's usual class section while the classes load", () => {
    expect(sidebar(true, undefined)).toEqual([INSTRUCTOR_MAIN, INSTRUCTOR_CLASSES, INSTRUCTOR_CLASS, FOOTER]);
    expect(sidebar(false, undefined)).toEqual([STUDENT_MAIN, STUDENT_CLASSES, STUDENT_CLASS, FOOTER]);
  });

  it('hides the class section with no class selected', () => {
    expect(sidebar(false, null)).toEqual([STUDENT_MAIN, STUDENT_CLASSES, FOOTER]);
    expect(sidebar(true, null)).toEqual([INSTRUCTOR_MAIN, INSTRUCTOR_CLASSES, FOOTER]);
  });

  it('gives no two items of one sidebar the same icon, groups included', () => {
    for (const canCreateClasses of [true, false]) {
      for (const classRole of ['instructor', 'ta', 'student'] as const) {
        const icons = buildSidebarConfig({ canCreateClasses, classRole, externalTasksUrl: TASKS_URL }).flatMap((section) =>
          section.groups.flatMap((group) => [...(group.id ? [group.icon] : []), ...group.items.map((item) => item.icon)]),
        );
        expect(new Set(icons).size, `${canCreateClasses ? 'creator' : 'student account'} as ${classRole}`).toBe(
          icons.length,
        );
      }
    }
  });
});

describe("the class's Tasks - External link", () => {
  const withLink = (canCreateClasses: boolean, classRole: ClassRole) =>
    buildSidebarConfig({ canCreateClasses, classRole, externalTasksUrl: TASKS_URL }).map(pin);

  /** The section with the class's task board closing Coursework. */
  const withTasks = ([id, groups]: PinnedSection): PinnedSection => [
    id,
    groups.map(([groupId, title, items]) => [groupId, title, groupId === 'coursework' ? [...items, TASKS] : items]),
  ];

  it('closes Coursework for the class instructor', () => {
    expect(withLink(true, 'instructor')).toEqual([INSTRUCTOR_MAIN, INSTRUCTOR_CLASSES, withTasks(INSTRUCTOR_CLASS), FOOTER]);
  });

  it('closes Coursework for a student and for a TA', () => {
    expect(withLink(false, 'student')).toEqual([STUDENT_MAIN, STUDENT_CLASSES, withTasks(STUDENT_CLASS), FOOTER]);
    expect(withLink(false, 'ta')).toEqual([STUDENT_MAIN, STUDENT_CLASSES, withTasks(TA_CLASS), FOOTER]);
  });

  it('is left out when the class has no link', () => {
    expect(buildSidebarConfig({ canCreateClasses: true, classRole: 'instructor', externalTasksUrl: null }).map(pin)).toEqual([
      INSTRUCTOR_MAIN,
      INSTRUCTOR_CLASSES,
      INSTRUCTOR_CLASS,
      FOOTER,
    ]);
    expect(buildSidebarConfig({ canCreateClasses: false, classRole: 'student', externalTasksUrl: null }).map(pin)).toEqual([
      STUDENT_MAIN,
      STUDENT_CLASSES,
      STUDENT_CLASS,
      FOOTER,
    ]);
  });

  it('needs a selected class: no class section, no link', () => {
    expect(buildSidebarConfig({ canCreateClasses: false, classRole: null, externalTasksUrl: TASKS_URL }).map(pin)).toEqual([
      STUDENT_MAIN,
      STUDENT_CLASSES,
      FOOTER,
    ]);
  });

  it('is the only item that leaves GrepThink', () => {
    const items = buildSidebarConfig({ canCreateClasses: true, classRole: 'instructor', externalTasksUrl: TASKS_URL }).flatMap(
      (section) => section.groups.flatMap((group) => group.items),
    );
    expect(items.filter((item) => item.external).map((item) => item.label)).toEqual(['Tasks - External']);
  });
});

describe('activeItemPath', () => {
  const ta = buildSidebarConfig({ canCreateClasses: false, classRole: 'ta' });
  const instructor = buildSidebarConfig({ canCreateClasses: true, classRole: 'instructor' });
  const student = buildSidebarConfig({ canCreateClasses: false, classRole: 'student' });

  it('lights the item whose page you are on', () => {
    expect(activeItemPath(ta, '/app/home')).toBe('/app/home');
    expect(activeItemPath(ta, '/app/ta-review')).toBe('/app/ta-review');
  });

  it('lights the list for a page nested under it', () => {
    expect(activeItemPath(student, '/app/assignments/asg1')).toBe('/app/assignments');
    expect(activeItemPath(ta, '/app/messages/c1')).toBe('/app/messages');
    expect(activeItemPath(ta, '/app/ta-review/r1')).toBe('/app/ta-review');
  });

  it('prefers the most specific item: Final Reviews over TSRs under /app/ta-review', () => {
    expect(activeItemPath(ta, '/app/ta-review/final-reviews')).toBe('/app/ta-review/final-reviews');
    expect(activeItemPath(ta, '/app/ta-review/final-reviews/p1')).toBe('/app/ta-review/final-reviews');
  });

  it("keeps the instructor's Projects lit on a project, its board and the create-project flow", () => {
    expect(activeItemPath(instructor, '/app/projects/p1')).toBe('/app/projects');
    expect(activeItemPath(instructor, '/app/projects/p1/board')).toBe('/app/projects');
    expect(activeItemPath(instructor, '/app/create-project')).toBe('/app/projects');
  });

  it('lights the page a form belongs to in the form builder', () => {
    expect(activeItemPath(instructor, '/app/forms/review')).toBe('/app/ta-review/final-reviews');
    expect(activeItemPath(instructor, '/app/forms/project')).toBe('/app/projects');
    expect(activeItemPath(instructor, '/app/forms/assignment/a1')).toBe('/app/modules');
  });

  it("lights a student's own Create Project item on that flow", () => {
    expect(activeItemPath(student, '/app/create-project')).toBe('/app/create-project');
  });

  it('lights nothing on a page the sidebar does not list', () => {
    expect(activeItemPath(instructor, '/app/class-settings')).toBeNull();
    expect(activeItemPath(student, '/app/dashboard')).toBeNull();
  });
});

describe('the group of a page', () => {
  const ta = buildSidebarConfig({ canCreateClasses: false, classRole: 'ta' });
  const instructor = buildSidebarConfig({ canCreateClasses: true, classRole: 'instructor' });

  it('is the one that lists it, and none for a page in no group', () => {
    expect(groupOf(ta, '/app/ta-review')).toBe('ta-duties');
    expect(groupOf(ta, '/app/my-classes')).toBe('classes');
    expect(groupOf(instructor, '/app/projects')).toBe('team');
    for (const path of ['/app/home', '/app/dashboard', '/app/settings', null]) expect(groupOf(instructor, path)).toBeNull();
  });

  it('is what a session starts with open', () => {
    expect(groupsAtStart(instructor, '/app/projects', 'instructor')).toEqual(['team']);
    expect(groupsAtStart(instructor, '/app/home', 'instructor')).toEqual([]);
    expect(groupsAtStart(instructor, null, 'instructor')).toEqual([]);
  });

  it('is Classes with no class selected, and not while the classes load', () => {
    const none = buildSidebarConfig({ canCreateClasses: false, classRole: null });
    expect(groupsAtStart(none, '/app/home', null)).toEqual(['classes']);
    expect(groupsAtStart(none, '/app/my-classes', null)).toEqual(['classes']);
    expect(groupsAtStart(ta, '/app/home', undefined)).toEqual([]);
  });
});
