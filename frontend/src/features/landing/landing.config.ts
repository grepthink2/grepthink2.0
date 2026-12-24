/**
 * The landing page's settings: its section ids, the badge on each feature band, the hero's announcement
 * and note, and the projects it ends on. Change a band's badge when its feature's status changes. Set
 * ANNOUNCEMENT to show a pill in place of the hero's eyebrow, and to null to retire it.
 *
 * Imports nothing from showcase/: this file is in the first download, and the showcase's records are not.
 */
export type BandBadge = 'new' | 'soon' | null;

/** The page's sections, top to bottom. An id is a public address (`/#observe`). */
export const SECTION_IDS = {
  top: 'top',
  observe: 'observe',
  account: 'account',
  build: 'build',
  ai: 'building-with-ai',
  course: 'run-the-course',
  projects: 'projects',
} as const;

export type SectionKey = keyof typeof SECTION_IDS;
export type SectionId = (typeof SECTION_IDS)[SectionKey];

/** The same sections in order, with the name each has on the rail. */
export const SECTIONS: readonly { key: SectionKey; id: SectionId; label: string }[] = [
  { key: 'top', id: SECTION_IDS.top, label: 'Top' },
  { key: 'observe', id: SECTION_IDS.observe, label: 'Observe' },
  { key: 'account', id: SECTION_IDS.account, label: 'Account' },
  { key: 'build', id: SECTION_IDS.build, label: 'Build' },
  { key: 'ai', id: SECTION_IDS.ai, label: 'Building with AI' },
  { key: 'course', id: SECTION_IDS.course, label: 'Run the course' },
  { key: 'projects', id: SECTION_IDS.projects, label: 'Projects' },
];

export const BAND_BADGES: Record<'observe' | 'account' | 'build' | 'ai', BandBadge> = {
  observe: null,
  account: null,
  build: null,
  ai: 'soon',
};

export interface Announcement {
  /** Visible text of the hero pill, after its NEW badge. */
  label: string;
  /** The section the pill scrolls to. */
  targetId: SectionId;
}

export const ANNOUNCEMENT: Announcement | null = null;

/** The line under the hero's actions. */
export const HERO_NOTE = 'Free to use';

/** Slugs of the showcase projects the page ends on, in order. Each is a sponsored record with a `highlight`. */
export const FEATURED_PROJECT_SLUGS = ['attack-of-the-llms', 'experiment-visualization-tool', 'dell-lcbot'] as const;

/** Router target for a landing section; works from any page that renders the header or footer. */
export const sectionLink = (id: string) => ({ pathname: '/', hash: `#${id}` });
