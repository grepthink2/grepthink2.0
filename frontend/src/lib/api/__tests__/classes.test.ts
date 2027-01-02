import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '@/test/jsonResponse';
import { uploadAnswer } from '@/test/rosterUpload';

const getSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth: { getSession } } }));
vi.mock('@/lib/previewGuard', () => ({ assertWritableRequest: vi.fn() }));

import { classesApi } from '../classes';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  getSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
});

describe("updateClassExternalTasksUrl (the class's Tasks - External link)", () => {
  const updated = { id: 'c1', name: 'JOB-191', created_by: 'me', created_at: '', external_tasks_url: null };

  it.each([
    ['sets', 'https://job191.yeterly.ai/'],
    ['removes', null],
  ])('%s it with a PATCH naming the link, and answers the updated class', async (_, link) => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { message: 'Tasks link updated', class: { ...updated, external_tasks_url: link } }),
    );
    const result = await classesApi.updateClassExternalTasksUrl('c1', link);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/classes/c1/external-tasks-url');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ external_tasks_url: link });
    expect(result.class.external_tasks_url).toBe(link);
  });
});

describe("updateClassEndDate (the class's last day of classes)", () => {
  it('sets it with a PATCH naming the day, and answers the updated class', async () => {
    const updated = { id: 'c1', name: 'CSE 115A', created_by: 'me', created_at: '', end_date: '2026-12-04' };
    fetchMock.mockResolvedValue(jsonResponse(200, updated));
    const result = await classesApi.updateClassEndDate('c1', '2026-12-04');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/classes/c1/end-date');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ end_date: '2026-12-04' });
    expect(result).toEqual(updated);
  });

  it("throws the API's reason when the day is refused", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { detail: "The last day of classes can't be before the first week of term." }),
    );
    await expect(classesApi.updateClassEndDate('c1', '2026-09-01')).rejects.toMatchObject({
      status: 400,
      message: "The last day of classes can't be before the first week of term.",
    });
  });
});

describe("updateClassSprints (the class's sprint schedule)", () => {
  const schedule = { sprint_count: 5, sprint_frequency: 'biweekly', sprints_start_on: '2026-09-21' } as const;

  it('sets it with a PATCH naming the schedule, and answers the class and the sprints written across its teams', async () => {
    const answer = {
      class: { id: 'c1', name: 'CSE 115A', created_by: 'me', created_at: '', ...schedule },
      teams: 2,
      created: 10,
      updated: 0,
      deleted: 0,
    };
    fetchMock.mockResolvedValue(jsonResponse(200, answer));
    const result = await classesApi.updateClassSprints('c1', schedule);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/classes/c1/sprints');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual(schedule);
    expect(result).toEqual(answer);
  });

  it("throws the API's reason when a team still has a story in a sprint the change would delete", async () => {
    const inUse = 'Trailhead already uses Sprint 5; lower the count after they move their stories or delete that plan';
    fetchMock.mockResolvedValue(jsonResponse(409, { detail: inUse }));
    await expect(
      classesApi.updateClassSprints('c1', { ...schedule, sprint_count: 4 }),
    ).rejects.toMatchObject({ status: 409, message: inUse });
  });
});

describe('uploadClassRoster (a roster file, for the sections it lists)', () => {
  const file = new File(['x'], 'roster.csv', { type: 'text/csv' });
  const sent = () => [...(fetchMock.mock.calls[0][1].body as FormData).entries()];

  beforeEach(() => fetchMock.mockResolvedValue(jsonResponse(200, uploadAnswer({ inserted_count: 2 }))));

  it('posts the file alone for an upload that takes no other section off', async () => {
    const result = await classesApi.uploadClassRoster('c1', file);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/classes/c1/roster');
    expect(init.method).toBe('POST');
    expect(sent()).toEqual([['file', file]]);
    expect(result.inserted_count).toBe(2);
  });

  it('asks at an address of its own, which never uploads, and names each section to take off', async () => {
    await classesApi.previewClassRoster('c1', file, { removeSections: ['01', '03'] });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/classes/c1/roster/preview');
    expect(sent()).toEqual([['file', file], ['remove_sections', '01'], ['remove_sections', '03']]);
  });
});
