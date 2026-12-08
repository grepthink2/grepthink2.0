// Intentional addition: ProfileTeams — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';
import type { PersonProfile } from './PeopleModel';

export interface ProfileTeamsProps {
  profile: PersonProfile;
  /** Links call it with the path (the codebase navigates with react-router). */
  onNavigate?: (path: string, event: React.MouseEvent) => void;
  /** The "Teams" heading. @default 'h3' */
  titleAs?: 'h2' | 'h3' | 'h4';
  className?: string;
}

/** "Teams": a bordered Card per shared class — the team (link), project role Badge, teammates AvatarGroup, "Open team page". */
export function ProfileTeams(props: ProfileTeamsProps): React.JSX.Element;
