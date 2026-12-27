import type { TeamMember } from './tsrsTypes';

/** The made-up team of "View class as student" and of the picture of a TSR. */
export const PREVIEW_MEMBERS: TeamMember[] = [1, 2, 3, 4].map((n) => ({
  id: `preview-member-${n}`,
  name: `Team Member ${n}`,
  role: 'student',
  isCurrentUser: n === 1,
}));
