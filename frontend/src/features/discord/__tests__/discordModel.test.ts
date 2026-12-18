import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { TOGGLES, forgetConnectingTeam, problemOf, recallConnectingTeam, rememberConnectingTeam } from '../discordModel';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe('TOGGLES', () => {
  it('names the five reminder kinds and when each is posted', () => {
    expect(TOGGLES).toEqual([
      { key: 'ta_meetings', label: 'TA meetings', when: '1 hour before' },
      { key: 'team_meetings', label: 'Team meetings', when: '1 hour before' },
      { key: 'final_review', label: 'Final review', when: 'The day before, and 1 hour before' },
      {
        key: 'deadlines',
        label: 'Deadlines',
        when: '9 AM campus time on the last day, or the day before for one closing before 11 AM',
      },
      { key: 'sprints', label: 'Sprint start and end', when: '9 AM that day' },
    ]);
  });
});

describe('the team an install was started for', () => {
  it('is remembered for the callback and forgotten after', () => {
    expect(recallConnectingTeam()).toBeNull();
    rememberConnectingTeam('p1');
    expect(recallConnectingTeam()).toBe('p1');
    forgetConnectingTeam();
    expect(recallConnectingTeam()).toBeNull();
  });

  it('never throws when the browser refuses storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() => rememberConnectingTeam('p1')).not.toThrow();
    expect(recallConnectingTeam()).toBeNull();
    expect(() => forgetConnectingTeam()).not.toThrow();
  });

  it('answers only an id that can sit in a path', () => {
    window.sessionStorage.setItem('grepthink:discord:connecting', '../../login?next=//evil.example');
    expect(recallConnectingTeam()).toBeNull();
  });
});

describe('problemOf', () => {
  it("answers the backend's words when it sent some", () => {
    expect(problemOf(new ApiError(409, 'Connect Discord first.', 'Request failed with status 409'), 'Nope')).toBe('Connect Discord first.');
  });

  it('falls back for a list of issues, a network failure or anything else', () => {
    expect(problemOf(new ApiError(422, [{ msg: 'x' }], 'Request failed with status 422'), 'Nope')).toBe('Nope');
    expect(problemOf(new ApiError(500, 'Internal server error', 'Request failed with status 500'), 'Nope')).toBe('Nope');
    expect(problemOf(new TypeError('Failed to fetch'), 'Nope')).toBe('Nope');
    expect(problemOf(null, 'Nope')).toBe('Nope');
  });
});
