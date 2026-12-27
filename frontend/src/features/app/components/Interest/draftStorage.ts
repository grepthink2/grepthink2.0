import type { InterestFormState } from './interestTypes';

const KEY_PREFIX = 'interest-form-draft-';

const key = (assignmentId: string) => `${KEY_PREFIX}${assignmentId}`;

/** The parts the form reads as lists: without them it can't render. */
function isReadable(draft: InterestFormState): boolean {
  return (
    Array.isArray(draft.projectSlots) &&
    draft.projectSlots.length === 5 &&
    Array.isArray(draft.workWith) &&
    Array.isArray(draft.dontWorkWith)
  );
}

/** The saved draft, or null when there is none or it can't be read (cut short, or in an old shape). */
export function loadDraft(assignmentId: string): InterestFormState | null {
  try {
    const raw = localStorage.getItem(key(assignmentId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as InterestFormState;
    return isReadable(draft) ? draft : null;
  } catch {
    return null;
  }
}

export function saveDraft(assignmentId: string, state: InterestFormState) {
  try {
    localStorage.setItem(key(assignmentId), JSON.stringify(state));
  } catch {
    // Storage full or unavailable — silently ignore.
  }
}

export function clearDraft(assignmentId: string) {
  localStorage.removeItem(key(assignmentId));
}
