import { describe, expect, it } from 'vitest';
import catalogText from '../../../public/.well-known/grepthink-actions.json?raw';

// The agent-facing catalog served at /.well-known/grepthink-actions.json. Nothing else pins its
// format, so these tests do: the keys a file and an action may carry, and the role, method and
// rate-limit syntax its description promises.

interface Action {
  id: string;
  title: string;
  role: string;
  method: string;
  endpoint: string;
  params?: Record<string, unknown>;
  note?: string;
  uiRoute?: string;
  rateLimit?: string;
  multiStep?: boolean;
}

interface Catalog {
  roles: string[];
  actions: Action[];
  [key: string]: unknown;
}

const catalog = JSON.parse(catalogText) as Catalog;

const TOP_LEVEL = ['version', 'name', 'description', 'apiBase', 'auth', 'roles', 'actions'];
const ACTION_KEYS = [
  'id',
  'title',
  'role',
  'method',
  'endpoint',
  'params',
  'note',
  'uiRoute',
  'rateLimit',
  'multiStep',
];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

describe('the agent action catalog', () => {
  it('carries only the top-level keys it documents', () => {
    expect(Object.keys(catalog).sort()).toEqual([...TOP_LEVEL].sort());
  });

  it('gives every action the keys of the format and nothing else', () => {
    for (const action of catalog.actions) {
      for (const key of ['id', 'title', 'role', 'method', 'endpoint'] as const) {
        expect(typeof action[key], `${action.id}.${key}`).toBe('string');
      }
      expect(Object.keys(action).filter((key) => !ACTION_KEYS.includes(key)), action.id).toEqual([]);
      expect(METHODS, action.id).toContain(action.method);
      expect(action.endpoint.startsWith('/api/') || action.endpoint === '/api', action.id).toBe(true);
      for (const [name, type] of Object.entries(action.params ?? {})) {
        expect(typeof type, `${action.id}.params.${name}`).toBe('string');
      }
      if (action.rateLimit !== undefined) {
        expect(action.rateLimit, action.id).toMatch(/^\d+\/min( per user)?$/);
      }
      if (action.multiStep !== undefined) {
        expect(typeof action.multiStep, action.id).toBe('boolean');
      }
    }
  });

  it('names each action once', () => {
    const ids = catalog.actions.map((action) => action.id);
    expect(ids.filter((id, at) => ids.indexOf(id) !== at)).toEqual([]);
  });

  it('builds every role from the roles it lists', () => {
    for (const action of catalog.actions) {
      for (const role of action.role.split('|')) {
        expect(catalog.roles, `${action.id}: ${role}`).toContain(role);
      }
    }
  });

  it('opens no scrum board action to every signed-in user', () => {
    // The board's routes answer team members and class staff only (403 for everyone else).
    const scrum = catalog.actions.filter((action) => action.endpoint.includes('/scrum'));
    expect(scrum.length).toBeGreaterThan(0);
    expect(scrum.filter((action) => action.role.split('|').includes('any')).map((a) => a.id)).toEqual([]);
  });
});
