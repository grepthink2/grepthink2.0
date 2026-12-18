import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth: {} } }));

import { authApi } from '../auth';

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
});

describe('checkUserExists', () => {
  it('asks the API base, without an auth header, and answers the flag', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { exists: true }));

    await expect(authApi.checkUserExists('ann@ucsc.edu')).resolves.toEqual({ exists: true });
    expect(fetchMock).toHaveBeenCalledWith('/api/check-user-exists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ann@ucsc.edu' }),
    });
  });

  it('throws when the backend cannot answer, rather than report no account', async () => {
    fetchMock.mockResolvedValue(jsonResponse(503, { detail: 'Service unavailable' }));

    await expect(authApi.checkUserExists('ann@ucsc.edu')).rejects.toThrow(
      'Unable to verify email. Please try again.',
    );
  });
});
