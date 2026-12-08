// Intentional addition: ProfilePage — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';
import type { PersonProfile } from './PeopleModel';

export interface ProfilePageProps {
  /** Required when `status` is 'ready'. */
  profile?: PersonProfile;
  /** hidden = no class in common or no such person (one calm state for both). @default 'ready' */
  status?: 'loading' | 'ready' | 'hidden' | 'failed';
  /** The selected class: its card comes first. */
  currentClassId?: string;
  onEditProfile?: () => void;
  onMessage?: () => void;
  onNavigate?: (path: string, event: React.MouseEvent, state?: Record<string, unknown>) => void;
  onRetry?: () => void;
  /** The not-visible state's "Go to Home". */
  onHome?: () => void;
  className?: string;
}

/** /app/people/:userId — ProfileHeader, Teams and (for staff) "For staff"; loading, not visible, failed. Read-only. */
export function ProfilePage(props: ProfilePageProps): React.JSX.Element;
