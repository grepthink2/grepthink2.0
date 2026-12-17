import type { Class } from '../classContext';
import { getClassDisplayStatus, isClassHidden } from '../classLifecycle';

function makeClass(overrides: Partial<Class> = {}): Class {
  return {
    id: 'class-1',
    name: 'CSE 115B',
    created_by: 'teacher-1',
    created_at: '2026-01-01T00:00:00Z',
    my_role: 'instructor',
    institution: null,
    ...overrides,
  };
}

describe('getClassDisplayStatus', () => {
  it('honors the stored status, whatever the dates say', () => {
    expect(getClassDisplayStatus(makeClass({ status: 'complete', start_date: '2999-01-01' }))).toBe('complete');
    expect(getClassDisplayStatus(makeClass({ status: 'active', start_date: '2000-01-01', term: 'Fall' }))).toBe(
      'active',
    );
  });

  it('reads a class with no status as active, rather than estimating its end from its start date', () => {
    expect(getClassDisplayStatus(makeClass({ start_date: '2000-01-01', term: 'Fall' }))).toBe('active');
  });
});

describe('isClassHidden', () => {
  it('reflects the hidden flag in the preference map', () => {
    expect(isClassHidden('class-1', { 'class-1': { hidden: true } })).toBe(true);
    expect(isClassHidden('class-1', {})).toBe(false);
    expect(isClassHidden('class-1', { 'class-1': {} })).toBe(false);
  });
});
