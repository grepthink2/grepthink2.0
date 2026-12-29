/** What an assignment is, for every place that treats the kinds differently. */
export type AssignmentKind = 'tsr' | 'interest_form' | 'feedback' | 'custom' | 'unknown';

/**
 * The kind of an assignment's `assignment_type`. A row from before the types has none and is a TSR. A type this client
 * does not know is `unknown`, never a TSR: its row can be read, and opens nothing.
 */
export function assignmentKind(type: string | null | undefined): AssignmentKind {
  switch (type) {
    case null:
    case undefined:
    case '':
    case 'tsr':
      return 'tsr';
    case 'interest_form':
    case 'feedback':
    case 'custom':
      return type;
    default:
      return 'unknown';
  }
}

export const KIND_LABEL: Record<AssignmentKind, string> = {
  tsr: 'TSR',
  interest_form: 'Interest form',
  feedback: 'Feedback',
  custom: 'Custom form',
  unknown: 'Assignment',
};
