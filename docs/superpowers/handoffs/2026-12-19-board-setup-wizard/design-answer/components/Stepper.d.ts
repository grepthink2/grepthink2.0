import * as React from 'react';

export interface StepperStep {
  id?: string;
  label: string;
  /** Shows "Optional" under the label. */
  optional?: boolean;
  /**
   * Overrides the state derived from `current`. 'visited' is a step the user has reached and left
   * without completing it: it keeps its number (no check) and is a button like a done step.
   */
  state?: 'done' | 'current' | 'upcoming' | 'visited' | 'error';
}

export interface StepperProps {
  steps: StepperStep[];
  /** Index of the current step; earlier steps are done, later upcoming. @default 0 */
  current?: number;
  /** Makes done, visited and error steps buttons to that step. Upcoming steps never are. */
  onStepClick?: (id: string | number, index: number) => void;
  /** The "Step n of N" form at any width (the Wizard sets it past six steps). @default false */
  compact?: boolean;
  /** Names the <nav>. @default 'Progress' */
  ariaLabel?: string;
  className?: string;
}

/** Ordered steps of a flow; "Step n of N" over a meter on phones. */
export function Stepper(props: StepperProps): React.JSX.Element;
