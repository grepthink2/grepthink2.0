/**
 * The people layer's pure logic (profile pages, 2026-11-19) — ports as `features/people/peopleModel.ts`.
 *
 * The page renders only what the answer carries: the server decides who may read which field (brief §4), and the page
 * adds nothing of its own. The answer the design assumes (NOTES §4) is the brief's §7 shape plus, on each shared class,
 * `term` and `viewer_role` (the viewer's own role there, which decides the "For staff" links):
 *   { person: { id, name, image_url, school, github, linkedin, school_email? },
 *     shared: [{ class_id, class_name, term, role, viewer_role, team: { project_id, name, project_role, members: [{ id, name, image_url }] } | null }],
 *     is_self, staff_links }
 */

export const CLASS_ROLE_LABELS = { student: 'Student', ta: 'TA', instructor: 'Instructor' };
export const classRoleLabel = (role) => CLASS_ROLE_LABELS[role] || 'Student';

export const profilePath = (userId) => `/app/people/${userId}`;
export const teamPath = (projectId) => `/app/projects/${projectId}`;

/** The staff views that exist today, for one team (the board, the project page's documents, TA review, TA meetings). */
export function staffLinksFor(entry) {
  if (!entry.team) return [];
  const id = entry.team.project_id;
  return [
    { key: 'board', label: 'Team board', detail: entry.team.name, path: `/app/projects/${id}/board` },
    { key: 'documents', label: 'Documents', detail: 'Reports and test plans', path: `/app/projects/${id}`, state: { tab: 'documents' } },
    { key: 'tsrs', label: 'TSRs', detail: 'Peer reviews by and about them', path: '/app/ta-review', state: { projectId: id } },
    { key: 'attendance', label: 'Attendance', detail: 'TA meetings', path: '/app/ta-meetings', state: { projectId: id } },
  ];
}

function handleOf(value, host) {
  if (!value) return null;
  const v = String(value).trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const stripped = v.toLowerCase().startsWith(host) ? v.slice(host.length) : v;
  return stripped.replace(/^\/+|\/+$/g, '') || null;
}
/** "mchen" or "https://github.com/mchen" → { href, label: "github.com/mchen" }. */
export function githubLink(value) {
  const h = handleOf(value, 'github.com');
  return h ? { href: `https://github.com/${h}`, label: `github.com/${h}` } : null;
}
/** "maya-chen", "in/maya-chen" or the full URL → { href, label: "linkedin.com/in/maya-chen" }. */
export function linkedinLink(value) {
  let h = handleOf(value, 'linkedin.com');
  if (!h) return null;
  h = h.replace(/^in\//i, '');
  return { href: `https://www.linkedin.com/in/${h}`, label: `linkedin.com/in/${h}` };
}

/** The viewer's current class first, then the answer's order (newest term first). */
export function orderShared(shared = [], currentClassId) {
  const first = shared.filter((s) => s.class_id === currentClassId);
  return [...first, ...shared.filter((s) => s.class_id !== currentClassId)];
}

/** Shared classes where the viewer is staff and the person is a student on a team: one "For staff" group each. */
export function staffGroups(profile) {
  if (!profile || !profile.staff_links || profile.is_self) return [];
  return (profile.shared || [])
    .filter((s) => (s.viewer_role === 'ta' || s.viewer_role === 'instructor') && s.role === 'student' && s.team)
    .map((s) => ({ entry: s, links: staffLinksFor(s) }));
}

/** Nothing filled in beyond the name: no photo, school, GitHub or LinkedIn. */
export function isSparse(person) {
  return !person.image_url && !person.school && !person.github && !person.linkedin;
}

/** The hover card's two lines for one shared class: "Student · CSE 115A", "Trailhead · Product Owner". */
export function cardLines(entry, projectRoleLabel) {
  if (!entry) return {};
  const role = `${classRoleLabel(entry.role)} · ${entry.class_name}`;
  const team = entry.team ? [entry.team.name, projectRoleLabel ? projectRoleLabel(entry.team.project_role) : null].filter(Boolean).join(' · ') : null;
  return { roleLine: role, teamLine: team };
}

export const PeopleModel = {
  CLASS_ROLE_LABELS, classRoleLabel, profilePath, teamPath, staffLinksFor, githubLink, linkedinLink, orderShared,
  staffGroups, isSparse, cardLines,
};
