import { describe, expect, it } from 'vitest';
import { isSubmittedLate, tsrLateStatus } from '../tsrLateStatus';

const DUE_AT = '2026-11-15T08:00:00Z';

describe('isSubmittedLate', () => {
  it('counts a submission at or after the deadline instant as late, as the server does', () => {
    expect(isSubmittedLate(DUE_AT, DUE_AT)).toBe(true);
    expect(isSubmittedLate('2026-11-16T01:00:00Z', DUE_AT)).toBe(true);
  });

  it('leaves a submission before the deadline on time', () => {
    expect(isSubmittedLate('2026-11-15T07:59:59Z', DUE_AT)).toBe(false);
  });

  it('compares instants, whatever offset each time is written with', () => {
    // 00:30 at UTC-8 is 08:30 UTC, after the deadline; 09:59 at UTC+2 is 07:59 UTC, before it.
    expect(isSubmittedLate('2026-11-15T00:30:00-08:00', DUE_AT)).toBe(true);
    expect(isSubmittedLate('2026-11-15T09:59:00+02:00', DUE_AT)).toBe(false);
  });

  it('is never late on a missing or unreadable time', () => {
    expect(isSubmittedLate('2026-11-16T01:00:00Z', null)).toBe(false);
    expect(isSubmittedLate('2026-11-16T01:00:00Z', undefined)).toBe(false);
    expect(isSubmittedLate('2026-11-16T01:00:00Z', 'not a time')).toBe(false);
    expect(isSubmittedLate(null, DUE_AT)).toBe(false);
    expect(isSubmittedLate(undefined, DUE_AT)).toBe(false);
    expect(isSubmittedLate('garbage', DUE_AT)).toBe(false);
  });

  it("agrees with the reviewer's late badge", () => {
    for (const submitted of [DUE_AT, '2026-11-15T07:59:59Z', '2026-11-16T01:00:00Z', 'garbage']) {
      const badge = tsrLateStatus({ submitted_at: submitted, updated_at: submitted }, DUE_AT);
      expect(isSubmittedLate(submitted, DUE_AT)).toBe(badge === 'tsr.late');
    }
  });
});

describe('tsrLateStatus', () => {
  it('marks a TSR first submitted at or after the deadline late, as the server counts it', () => {
    expect(tsrLateStatus({ submitted_at: DUE_AT, updated_at: DUE_AT }, DUE_AT)).toBe('tsr.late');
    expect(tsrLateStatus({ submitted_at: '2026-11-16T01:00:00Z', updated_at: '2026-11-17T01:00:00Z' }, DUE_AT)).toBe(
      'tsr.late',
    );
  });

  it('marks a TSR submitted on time and saved again at or after the deadline edited late', () => {
    expect(tsrLateStatus({ submitted_at: '2026-11-14T20:00:00Z', updated_at: DUE_AT }, DUE_AT)).toBe('tsr.edited_late');
    expect(tsrLateStatus({ submitted_at: '2026-11-14T20:00:00Z', updated_at: '2026-11-15T09:00:00Z' }, DUE_AT)).toBe(
      'tsr.edited_late',
    );
  });

  it('leaves a TSR submitted and saved before the deadline unmarked', () => {
    expect(tsrLateStatus({ submitted_at: '2026-11-14T20:00:00Z', updated_at: '2026-11-15T07:59:59Z' }, DUE_AT)).toBeNull();
  });

  it('compares instants, whatever offset each time is written with', () => {
    // 00:30 at UTC-8 is 08:30 UTC, after the deadline; 09:59 at UTC+2 is 07:59 UTC, before it.
    expect(tsrLateStatus({ submitted_at: '2026-11-15T00:30:00-08:00' }, DUE_AT)).toBe('tsr.late');
    expect(tsrLateStatus({ submitted_at: '2026-11-15T09:59:00+02:00' }, DUE_AT)).toBeNull();
    expect(tsrLateStatus({ submitted_at: '2026-11-14T20:00:00Z' }, '2026-11-15T00:00:00-08:00')).toBeNull();
  });

  it('marks nothing without a deadline', () => {
    const late = { submitted_at: '2026-11-16T01:00:00Z', updated_at: '2026-11-16T01:00:00Z' };
    expect(tsrLateStatus(late, null)).toBeNull();
    expect(tsrLateStatus(late, undefined)).toBeNull();
    expect(tsrLateStatus(late, 'not a time')).toBeNull();
  });

  it('never marks a TSR late on a missing or unreadable time', () => {
    expect(tsrLateStatus({}, DUE_AT)).toBeNull();
    expect(tsrLateStatus({ submitted_at: null, updated_at: null }, DUE_AT)).toBeNull();
    expect(tsrLateStatus({ submitted_at: 'garbage', updated_at: 'garbage' }, DUE_AT)).toBeNull();
    expect(tsrLateStatus({ submitted_at: '2026-11-14T20:00:00Z', updated_at: null }, DUE_AT)).toBeNull();
    // Without its submission time an entry is not marked, even one saved after the deadline.
    expect(tsrLateStatus({ submitted_at: null, updated_at: '2026-11-16T01:00:00Z' }, DUE_AT)).toBeNull();
    expect(tsrLateStatus({ submitted_at: 'garbage', updated_at: '2026-11-16T01:00:00Z' }, DUE_AT)).toBeNull();
  });
});
