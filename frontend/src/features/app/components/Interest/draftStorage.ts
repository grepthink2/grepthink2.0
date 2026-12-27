import type { InterestFormState } from './interestTypes';

const KEY_PREFIX = 'interest-form-draft-';

/** A draft belongs to one person: students can share a browser. */
const key = (userId: string, assignmentId: string) => `${KEY_PREFIX}${userId}-${assignmentId}`;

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
export function loadDraft(userId: string | undefined, assignmentId: string): InterestFormState | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(key(userId, assignmentId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as InterestFormState;
    return isReadable(draft) ? draft : null;
  } catch {
    return null;
  }
}

export function saveDraft(userId: string | undefined, assignmentId: string, state: InterestFormState) {
  if (!userId) return;
  try {
    localStorage.setItem(key(userId, assignmentId), JSON.stringify(state));
  } catch {
    // Storage full or unavailable — silently ignore.
  }
}

export function clearDraft(userId: string | undefined, assignmentId: string) {
  if (!userId) return;
  localStorage.removeItem(key(userId, assignmentId));
}

/** Drops a draft kept under the assignment alone, as they once were: whose it is can't be known. */
export function dropUnownedDraft(assignmentId: string) {
  try {
    localStorage.removeItem(`${KEY_PREFIX}${assignmentId}`);
  } catch {
    // Storage unavailable: nothing is kept there.
  }
}
