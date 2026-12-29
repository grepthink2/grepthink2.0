import { describe, expect, it } from 'vitest';
import { assignmentKind } from '../assignmentKind';

describe('assignmentKind', () => {
  it.each([
    ['tsr', 'tsr'],
    ['interest_form', 'interest_form'],
    ['feedback', 'feedback'],
    ['custom', 'custom'],
    // Rows from before the types.
    [null, 'tsr'],
    [undefined, 'tsr'],
    ['', 'tsr'],
    // A type a newer server has.
    ['quiz', 'unknown'],
  ])('reads %s as %s', (type, kind) => {
    expect(assignmentKind(type)).toBe(kind);
  });
});
