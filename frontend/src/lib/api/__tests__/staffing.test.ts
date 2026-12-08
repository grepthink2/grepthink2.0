import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth: { getSession } } }));

import { staffingApi } from '../staffing';
import type { ApiStaffingAssignResult } from '../types';

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  getSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
});

describe('staffingAssign', () => {
  it('POSTs the placement and answers the membership and the teams left', async () => {
    const placed: ApiStaffingAssignResult = {
      project_id: 'p2',
      user_id: 'u1',
      role: 'scrum master',
      previous_project_ids: ['p1'],
    };
    fetchMock.mockResolvedValue(jsonResponse(200, placed));

    await expect(staffingApi.staffingAssign('c1', 'u1', 'p2')).resolves.toEqual(placed);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/staffing/c1/assign');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ user_id: 'u1', project_id: 'p2' });
  });

  it("still reads an older backend's {message, user_id, project_id, previous_project_ids, added}", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        message: 'User assigned to project',
        user_id: 'u1',
        project_id: 'p2',
        previous_project_ids: ['p1'],
        added: { message: 'Added member successfully', user_id: 'u1', role: 'member' },
      }),
    );

    await expect(staffingApi.staffingAssign('c1', 'u1', 'p2')).resolves.toEqual({
      project_id: 'p2',
      user_id: 'u1',
      role: 'member',
      previous_project_ids: ['p1'],
    });
  });
});
