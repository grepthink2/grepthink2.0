import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.hoisted(() => vi.fn());
const getUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth: { getSession, getUser } } }));

import { projectsApi } from '../projects';
import type { ApiJoinRequestRow, ApiProjectMembership } from '../types';

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const invitation: ApiJoinRequestRow = {
  id: 'req-1',
  project_id: 'p1',
  user_id: 'u2',
  request_status: 'pending',
  invited_by: 'me',
  // The table's column for a requester's note, null on an invitation.
  message: null,
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  getSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
  getUser.mockResolvedValue({ data: { user: { id: 'me' } } });
});

describe('addProjectMember', () => {
  it('POSTs the user and role, and answers the invitation an owner gets back', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, invitation));

    await expect(projectsApi.addProjectMember('p1', { user_id: 'u2', role: 'member' })).resolves.toEqual(
      invitation,
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/projects/p1/members');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ user_id: 'u2', role: 'member' });
  });

  it("answers the membership the class instructor's add saves", async () => {
    const membership: ApiProjectMembership = { project_id: 'p1', user_id: 'u2', role: 'scrum master' };
    fetchMock.mockResolvedValue(jsonResponse(200, membership));

    await expect(projectsApi.addProjectMember('p1', { user_id: 'u2', role: 'member' })).resolves.toEqual(
      membership,
    );
  });

  it("still reads an older backend's {message, request} and {message, user_id, role}", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { message: 'Invitation sent', request: invitation, user_id: 'u2', role: 'member' }),
    );
    await expect(projectsApi.addProjectMember('p1', { user_id: 'u2', role: 'member' })).resolves.toEqual(
      invitation,
    );

    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { message: 'Added member successfully', user_id: 'u2', role: 'admin' }),
    );
    await expect(projectsApi.addProjectMember('p1', { user_id: 'u2', role: 'admin' })).resolves.toEqual({
      project_id: 'p1',
      user_id: 'u2',
      role: 'admin',
    });
  });
});

describe('requestJoinProject', () => {
  const request: ApiJoinRequestRow = {
    id: 'req-2',
    project_id: 'p1',
    user_id: 'me',
    request_status: 'pending',
    invited_by: null,
    message: 'hello team',
  };

  it('POSTs the trimmed note and answers the request as saved', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, request));

    await expect(projectsApi.requestJoinProject('p1', '  hello team  ')).resolves.toEqual(request);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/projects/request-join');
    expect(JSON.parse(init.body)).toEqual({ project_id: 'p1', message: 'hello team' });
  });

  it("still reads an older backend's {message, request, project}", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { message: 'Join request submitted successfully', request, project: { id: 'p1' } }),
    );

    await expect(projectsApi.requestJoinProject('p1', 'hello team')).resolves.toEqual(request);
  });
});

describe('acceptProjectJoinRequest', () => {
  it('POSTs the request and answers the new membership', async () => {
    const membership: ApiProjectMembership = { project_id: 'p1', user_id: 'u2', role: 'member' };
    fetchMock.mockResolvedValue(jsonResponse(200, membership));

    await expect(projectsApi.acceptProjectJoinRequest('req-1')).resolves.toEqual(membership);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/projects/accept-request');
    expect(JSON.parse(init.body)).toEqual({ request_id: 'req-1', user_id: 'me' });
  });

  it("answers null for an older backend's {message, user_id}", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { message: 'Join request accepted successfully', user_id: 'u2' }));

    await expect(projectsApi.acceptProjectJoinRequest('req-1')).resolves.toBeNull();
  });
});
