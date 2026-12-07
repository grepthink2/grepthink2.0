// Intentional addition: PeopleModel — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).

export type ClassRole = 'student' | 'ta' | 'instructor';

export interface ProfileMember { id: string; name: string; image_url?: string | null }

export interface SharedClass {
  class_id: string;
  class_name: string;
  /** "Fall 2026" (design addition, NOTES §4). */
  term?: string;
  /** The person's role in this class. */
  role: ClassRole;
  /** The viewer's own role in this class — decides the "For staff" links (design addition, NOTES §4). */
  viewer_role?: ClassRole;
  team: { project_id: string; name: string; project_role: string | null; members: ProfileMember[] } | null;
}

/** GET /api/profiles/{user_id} as the design assumes it (brief §7, plus `term` and `viewer_role`). The server decides each field. */
export interface PersonProfile {
  person: { id: string; name: string; image_url?: string | null; school?: string | null; github?: string | null; linkedin?: string | null; school_email?: string | null };
  shared: SharedClass[];
  is_self: boolean;
  staff_links: boolean;
}

export interface StaffLink { key: 'board' | 'documents' | 'tsrs' | 'attendance'; label: string; detail: string; path: string; state?: Record<string, unknown> }

export const CLASS_ROLE_LABELS: Record<ClassRole, string>;
export function classRoleLabel(role: string): string;
/** `/app/people/${userId}` */
export function profilePath(userId: string): string;
/** `/app/projects/${projectId}` */
export function teamPath(projectId: string): string;
export function staffLinksFor(entry: SharedClass): StaffLink[];
export function githubLink(value?: string | null): { href: string; label: string } | null;
export function linkedinLink(value?: string | null): { href: string; label: string } | null;
export function orderShared(shared: SharedClass[], currentClassId?: string): SharedClass[];
export function staffGroups(profile: PersonProfile): { entry: SharedClass; links: StaffLink[] }[];
export function isSparse(person: PersonProfile['person']): boolean;
export function cardLines(entry: Partial<SharedClass> | null, projectRoleLabel?: (role: string | null) => string | null): { roleLine?: string; teamLine?: string | null };

export const PeopleModel: {
  CLASS_ROLE_LABELS: typeof CLASS_ROLE_LABELS; classRoleLabel: typeof classRoleLabel; profilePath: typeof profilePath; teamPath: typeof teamPath;
  staffLinksFor: typeof staffLinksFor; githubLink: typeof githubLink; linkedinLink: typeof linkedinLink; orderShared: typeof orderShared;
  staffGroups: typeof staffGroups; isSparse: typeof isSparse; cardLines: typeof cardLines;
};
