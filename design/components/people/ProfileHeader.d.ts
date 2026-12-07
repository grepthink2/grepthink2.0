// Intentional addition: ProfileHeader — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';
import type { PersonProfile } from './PeopleModel';

export interface ProfileHeaderProps {
  profile: PersonProfile;
  /** Own page: "Edit profile" opens Settings (the page is read-only). */
  onEditProfile?: () => void;
  /** Someone else's page: "Message" opens a direct message. Leave it out to show no action. */
  onMessage?: () => void;
  className?: string;
}

/** 64px avatar, name (h2), school, a Tag per shared class, GitHub · LinkedIn · the school email when the answer carries it, the one action. */
export function ProfileHeader(props: ProfileHeaderProps): React.JSX.Element;
