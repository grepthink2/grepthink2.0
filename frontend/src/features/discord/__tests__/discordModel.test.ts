import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { forgetConnectingTeam, problemOf, recallConnectingTeam, rememberConnectingTeam } from '../discordModel';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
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
