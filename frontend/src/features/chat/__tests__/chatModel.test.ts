import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import type { ApiChatConnection } from '@/lib/api/types';
import {
  firstTab, forgetConnectingTeam, knownConnections, problemOf, recallConnectingTeam, remindersSummary, rememberConnectingTeam,
} from '../chatModel';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe('the team an install was started for', () => {
  it('is remembered for the callback and forgotten after', () => {
    expect(recallConnectingTeam('discord')).toBeNull();
    rememberConnectingTeam('discord', 'p1');
    expect(recallConnectingTeam('discord')).toBe('p1');
    forgetConnectingTeam('discord');
    expect(recallConnectingTeam('discord')).toBeNull();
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
    expect(() => rememberConnectingTeam('discord', 'p1')).not.toThrow();
    expect(recallConnectingTeam('discord')).toBeNull();
    expect(() => forgetConnectingTeam('discord')).not.toThrow();
  });

  it('answers only an id that can sit in a path', () => {
    window.sessionStorage.setItem('grepthink:chat:connecting:discord', '../../login?next=//evil.example');
    expect(recallConnectingTeam('discord')).toBeNull();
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

const entry = (provider: string, connected: boolean) => ({ provider, connected }) as ApiChatConnection;

describe('the services', () => {
  it('opens on the first connected one, else the first', () => {
    expect(firstTab([entry('discord', false), entry('slack', true)])).toBe('slack');
    expect(firstTab([entry('discord', true), entry('slack', true)])).toBe('discord');
    expect(firstTab([entry('discord', false), entry('slack', false)])).toBe('discord');
    expect(firstTab([])).toBeNull();
  });

  it('leaves out one this client does not know', () => {
    const discord = entry('discord', false);
    expect(knownConnections([entry('teams', true), discord, entry('toString', true)])).toEqual([discord]);
  });

  it('remembers a team for each', () => {
    rememberConnectingTeam('discord', 'p1');
    expect(recallConnectingTeam('slack')).toBeNull();
    rememberConnectingTeam('slack', 'p2');
    forgetConnectingTeam('discord');
    expect(recallConnectingTeam('slack')).toBe('p2');
  });
});

describe('remindersSummary', () => {
  const toggles = { ta_meetings: true, team_meetings: true, final_review: true, deadlines: true, sprints: true };

  it('counts what is on', () => {
    expect(remindersSummary(toggles)).toBe('All reminders are on.');
    expect(remindersSummary({ ...toggles, sprints: false })).toBe('4 of 5 reminders are on.');
    expect(remindersSummary({ ta_meetings: false, team_meetings: false, final_review: false, deadlines: false, sprints: false })).toBe(
      'All reminders are off.',
    );
  });
});
