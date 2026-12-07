// Intentional addition: ProfileStaffLinks — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';
import type { PersonProfile } from './PeopleModel';

export interface ProfileStaffLinksProps {
  profile: PersonProfile;
  onNavigate?: (path: string, event: React.MouseEvent, state?: Record<string, unknown>) => void;
  /** @default 'h3' */
  titleAs?: 'h2' | 'h3' | 'h4';
  className?: string;
}

/** "For staff": the team's board, documents, TSRs and attendance — only for a TA or instructor of a shared class; null otherwise. */
export function ProfileStaffLinks(props: ProfileStaffLinksProps): React.JSX.Element | null;
