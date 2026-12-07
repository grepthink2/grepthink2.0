// Intentional addition: SearchTrigger — confirmed, no counterpart in the Figma kit; named after the codebase (readme.md → Intentional additions).
import * as React from 'react';

export interface SearchTriggerProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  /** Visible label. @default 'Search' */
  label?: string;
  /** Opens the CommandPalette. */
  onOpen?: () => void;
  /** Icon-only form: 36 × 36 (44 × 44 on phones). The header switches to it on its own at ≤ 768px. @default false */
  iconOnly?: boolean;
}

/**
 * Header button that opens the global ⌘K search — one of the header family (navigation/HeaderActions): 250 × 36, radius 7,
 * the card surface, the 18px Search icon; 44 × 44, icon only, at the header's 768px breakpoint.
 * @startingPoint section="Search" subtitle="Header trigger for the ⌘K palette" viewport="700x120"
 */
export function SearchTrigger(props: SearchTriggerProps): React.JSX.Element;
