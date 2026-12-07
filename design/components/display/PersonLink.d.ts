// Intentional addition: PersonLink, PersonHoverCard, projectRoleLabel — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';

export interface PersonRef {
  id: string;
  name: string;
  image_url?: string | null;
}

export interface PersonCardLines {
  /** "Student · CSE 115A" — their role in the class the viewer shares with them. */
  roleLine?: string | null;
  /** "Trailhead · Product Owner" — their team there, when they have one. */
  teamLine?: string | null;
}

export interface PersonLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  person: PersonRef;
  /** @default `/app/people/${person.id}` (the codebase renders a react-router Link) */
  href?: string;
  /** Lines from data the row already holds; when given, pointer hover opens PersonHoverCard (never touch, never focus). */
  card?: PersonCardLines;
  /** 'inline' inside a sentence (a quiet underline at rest) · 'plain' in a cell, row or heading (underline on hover / focus). @default 'plain' */
  variant?: 'plain' | 'inline';
  /** Defaults to the person's name. */
  children?: React.ReactNode;
  /** Called on click with the path (the codebase navigates with react-router; galleries prevent the default). */
  onNavigate?: (path: string, event: React.MouseEvent) => void;
  className?: string;
}

export interface PersonHoverCardProps extends PersonCardLines {
  person: PersonRef;
  href?: string;
  onNavigate?: (path: string, event: React.MouseEvent) => void;
  className?: string;
}

/** A person's name as the link to their page, with an optional hover card. */
export function PersonLink(props: PersonLinkProps): React.JSX.Element;
/** 48px avatar, name, role line, team line, "View profile". */
export function PersonHoverCard(props: PersonHoverCardProps): React.JSX.Element;
/** "product owner" → "Product Owner" (Badge's PROJECT_ROLES labels). */
export function projectRoleLabel(role?: string | null): string | null;
