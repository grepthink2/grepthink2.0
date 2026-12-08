import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth: { getSession } } }));
vi.mock('@/lib/previewGuard', () => ({ assertWritableRequest: vi.fn() }));

import { ApiError } from '../client';
import { assignmentsApi } from '../assignments';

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

describe('getAssignment (one assignment by its id, for the page a link opens)', () => {
  it('reads GET /api/assignments/:id with the session and answers the assignment', async () => {
    const assignment = { id: 'a1', Title: 'TSR 3', class_id: 'c1', teams: [{ id: 'p1', name: 'Falcon', submitted: false }] };
    fetchMock.mockResolvedValue(jsonResponse(200, assignment));

    await expect(assignmentsApi.getAssignment('a1')).resolves.toEqual(assignment);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/assignments/a1');
    expect(init.method ?? 'GET').toBe('GET');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer tok');
  });

  it('throws the status for a draft or an outsider, which the page tells apart', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { detail: 'Assignment not found' }));
    const failure = await assignmentsApi.getAssignment('a1').catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).status).toBe(404);
  });
});
