import type { ApiProjectMember } from '@/lib/api';
import { projectRoleLabel } from '@/features/app/utils/memberUtils';

/**
 * One teammate as the app shows them: display-ready fields mapped from the API's member row (the role
 * as a label, GitHub and LinkedIn as full URLs).
 */
export interface ProjectMember {
  id?: string;
  displayName: string;
  roleLabel: string;
  email?: string;
  githubUrl?: string;
  linkedInUrl?: string;
  imageUrl?: string;
  /** False for someone without an account here: nobody would read it. Left out, they can be messaged. */
  canMessage?: boolean;
}

export function toProjectMember(m: ApiProjectMember): ProjectMember & { id: string } {
  return {
    id: m.user_id,
    displayName: [m.first_name, m.last_name].filter(Boolean).join(' ') || m.email || 'Unknown',
    roleLabel: projectRoleLabel(m.project_role),
    email: m.email,
    githubUrl: m.github ? `https://github.com/${m.github}` : undefined,
    linkedInUrl: m.linkedin ? `https://linkedin.com/in/${m.linkedin}` : undefined,
    imageUrl: m.image_url ?? undefined,
    canMessage: m.can_message,
  };
}
