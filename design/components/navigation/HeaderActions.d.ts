// Intentional addition: HeaderActions — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';

export interface HeaderActionsProps extends React.HTMLAttributes<HTMLDivElement> {
  /** NotificationsBell, SearchTrigger, ProfileMenu — in that order. */
  children: React.ReactNode;
  className?: string;
}

/** The app header's right-hand group: bell · search · profile as one family (36px; 44px under 768px). */
export function HeaderActions(props: HeaderActionsProps): React.JSX.Element;
