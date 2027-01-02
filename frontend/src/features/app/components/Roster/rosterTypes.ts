import type { ApiRosterStudent } from '@/lib/api';

export type ClassStatus = 'enrolled' | 'waitlisted' | 'dropped' | 'not_on_roster' | 'manual';
export type GrepthinkStatus = 'registered' | 'not_registered';

export type FilterOption =
  | 'all'
  | 'not_registered'
  | 'waitlisted_in_grepthink'
  | 'waitlisted_not_registered'
  | 'dropped_in_grepthink'
  | 'dropped_not_registered'
  | 'not_on_roster';

/** The page's two lists, one tab each. */
export type RosterTab = 'students' | 'tas';

export interface UiStudent {
  id: string;
  name: string;
  email: string;
  classStatus: ClassStatus;
  grepthinkStatus: GrepthinkStatus;
  isTa: boolean;
  /** The teams they are a member of. */
  projects: string[];
  /** The teams a TA is the meeting TA of; empty for everyone else. */
  taProjects: string[];
  /** The sections they are in, with their status in each. Empty for someone in none, and for a viewer who isn't staff. */
  sections: { name: string; status: ClassStatus }[];
  /** roster_entries.id — present only for manually added rows; used to delete them. */
  rosterEntryId?: string | null;
}

export const FILTER_LABELS: Record<FilterOption, string> = {
  all: 'All Students',
  not_registered: 'Not Registered',
  waitlisted_in_grepthink: 'Waitlisted – In GrepThink',
  waitlisted_not_registered: 'Waitlisted – Not Registered',
  dropped_in_grepthink: 'Dropped – In GrepThink',
  dropped_not_registered: 'Dropped – Not Registered',
  not_on_roster: 'Not On Roster',
};

export function mapApiRosterStudent(student: ApiRosterStudent): UiStudent {
  return {
    id: student.id,
    name: student.name,
    email: student.email,
    classStatus: student.class_status,
    grepthinkStatus: student.grepthink_status,
    isTa: student.enrollment_role === 'ta',
    projects: student.projects,
    taProjects: student.ta_projects ?? [],
    sections: student.sections ?? [],
    rosterEntryId: student.roster_entry_id,
  };
}

/**
 * Students that count toward class statistics. TAs are overseers, not part of
 * the student population, so they're excluded from every count and chart.
 */
export function countableStudents(students: UiStudent[]): UiStudent[] {
  return students.filter((s) => !s.isTa);
}

/** The class's TAs. The roster lists them apart from the students: they have no course status. */
export function rosterTas(students: UiStudent[]): UiStudent[] {
  return students.filter((s) => s.isTa);
}

/** The sections the class's students are in, by name. */
export function rosterSections(students: UiStudent[]): string[] {
  const names = countableStudents(students).flatMap((s) => s.sections.map((section) => section.name));
  return [...new Set(names)].sort();
}

/** What the section filter holds besides a section's name. */
export const ALL_SECTIONS = 'all';
export const NO_SECTION = 'none';

/** The section filter's choices: none in a class without two sections, and No Section when a student is in none. */
export function sectionFilters(students: UiStudent[]): { value: string; label: string }[] {
  const sections = rosterSections(students);
  if (sections.length < 2) return [];
  return [
    { value: ALL_SECTIONS, label: 'All Sections' },
    ...sections.map((name) => ({ value: name, label: `Section ${name}` })),
    ...(countableStudents(students).some((s) => s.sections.length === 0) ? [{ value: NO_SECTION, label: 'No Section' }] : []),
  ];
}

/**
 * The students of one section, each with the status they have there: someone enrolled in one section may be waiting for
 * another. So this comes before the status filter.
 */
export function applySection(students: UiStudent[], section: string): UiStudent[] {
  if (section === ALL_SECTIONS) return students;
  if (section === NO_SECTION) return students.filter((s) => s.sections.length === 0);
  return students.flatMap((s) => {
    const here = s.sections.find(({ name }) => name === section);
    return here ? [{ ...s, classStatus: here.status }] : [];
  });
}

/** Rows whose name or email contains `search`, ignoring case; every row when it is blank. */
export function applySearch(students: UiStudent[], search: string): UiStudent[] {
  if (!search.trim()) return students;
  const q = search.toLowerCase();
  return students.filter(
    (s) => s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q),
  );
}

/** Not on GrepThink yet and not dropped from the official roster, excluding TAs. */
export function isBulkInviteCandidate(student: UiStudent): boolean {
  return (
    !student.isTa &&
    student.grepthinkStatus === 'not_registered' &&
    student.classStatus !== 'dropped'
  );
}

export function applyFilter(students: UiStudent[], filter: FilterOption): UiStudent[] {
  switch (filter) {
    case 'all':
      return students;
    case 'not_registered':
      return students.filter((s) => s.grepthinkStatus === 'not_registered');
    case 'waitlisted_in_grepthink':
      return students.filter(
        (s) => s.classStatus === 'waitlisted' && s.grepthinkStatus === 'registered',
      );
    case 'waitlisted_not_registered':
      return students.filter(
        (s) => s.classStatus === 'waitlisted' && s.grepthinkStatus === 'not_registered',
      );
    case 'dropped_in_grepthink':
      return students.filter(
        (s) => s.classStatus === 'dropped' && s.grepthinkStatus === 'registered',
      );
    case 'dropped_not_registered':
      return students.filter(
        (s) => s.classStatus === 'dropped' && s.grepthinkStatus === 'not_registered',
      );
    case 'not_on_roster':
      return students.filter((s) => s.classStatus === 'not_on_roster');
  }
}
