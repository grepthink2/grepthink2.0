/** What the store asks the server for, and what it keeps of the answers. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiTeamTsrs, ApiTsrOverview } from '@/lib/api';
import { tsrOf, useTsrStore } from '../useTsrStore';
import { askedFor, CLASS_ID, later, overviewAnswer, serveClass, teamAnswer, TSR4, tsrRow } from './support';

const api = vi.hoisted(() => ({
  getTeamTsrs: vi.fn(),
  getAssignmentTsrOverview: vi.fn(),
  getProjectMembers: vi.fn(),
  getClassProjects: vi.fn(),
  checkTsrTexts: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));

const store = () => renderHook(() => useTsrStore(CLASS_ID)).result;
/** Lets every read that can settle do so. */
const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });

beforeEach(() => {
  vi.resetAllMocks();
  serveClass(api);
});

describe('a team’s own route', () => {
  it('fills the team’s TSRs, and is asked once', async () => {
    const result = store();
    act(() => {
      result.current.readTeam('atlas');
      result.current.readTeam('atlas');
    });
    expect(result.current.data.teamReads.atlas).toEqual({ status: 'loading' });
    await settle();
    act(() => result.current.readTeam('atlas'));
    await settle();

    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);
    const { data } = result.current;
    expect(data.teamReads.atlas).toEqual({ status: 'done' });
    expect(data.teamTsrs.atlas).toEqual(['t4', 't3']);
    expect(Object.keys(data.parts)).toEqual(['atlas']);
    expect(data.parts.atlas.t4.entries).toHaveLength(25);
    expect(data.parts.atlas.t3.missing.map((p) => p.name)).toEqual(['Eli Tanaka']);
    expect(api.getAssignmentTsrOverview).not.toHaveBeenCalled();
  });

  it('is asked again after a failure only by a retry', async () => {
    api.getTeamTsrs.mockRejectedValueOnce(new Error('Not your team'));
    const result = store();
    act(() => result.current.readTeam('atlas'));
    await settle();
    expect(result.current.data.teamReads.atlas).toEqual({ status: 'failed', message: 'Not your team' });

    act(() => result.current.readTeam('atlas'));
    await settle();
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);

    act(() => result.current.readTeam('atlas', true));
    await settle();
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas', 'atlas']);
    expect(result.current.data.teamReads.atlas).toEqual({ status: 'done' });
  });
});

describe('a TSR’s overview', () => {
  it('fills that TSR for every team, the ones nobody answered for too', async () => {
    const result = store();
    act(() => result.current.readOverview('t4'));
    await settle();
    const { data } = result.current;
    expect(Object.keys(data.parts).sort()).toEqual(['atlas', 'birch', 'cedar']);
    expect(data.parts.birch.t4).toMatchObject({ entries: [], submitted: 0 });
    expect(data.parts.birch.t4.missing).toHaveLength(5);
    expect(data.teamTsrs).toEqual({});
  });

  it('gives the same part as the team’s route, and the one that was there first stays', async () => {
    const [byTeam, byTsr] = [store(), store()];
    act(() => {
      byTeam.current.readTeam('atlas');
      byTsr.current.readOverview('t4');
    });
    await settle();
    expect(byTsr.current.data.parts.atlas.t4).toEqual(byTeam.current.data.parts.atlas.t4);

    const had = byTeam.current.data.parts.atlas.t4;
    act(() => byTeam.current.readOverview('t4'));
    await settle();
    expect(byTeam.current.data.parts.atlas.t4).toBe(had);
    expect(byTeam.current.data.parts.cedar.t4.entries).toHaveLength(20);
  });

  it('of another class is a failure, and nothing of it is kept', async () => {
    api.getAssignmentTsrOverview.mockResolvedValue({ ...overviewAnswer('t4'), assignment: { ...TSR4, class_id: 'other' } });
    const result = store();
    act(() => result.current.readOverview('t4'));
    await settle();
    expect(result.current.data.overviewReads.t4).toEqual({ status: 'failed', message: 'This TSR belongs to another class.' });
    expect(result.current.data.parts).toEqual({});
    expect(tsrOf(result.current.data, 't4')).toBeUndefined();
  });
});

describe('several overviews', () => {
  const IDS = ['a', 'b', 'c', 'd', 'e'];
  const serveById = () => {
    const reads = new Map(IDS.map((id) => [id, later<ApiTsrOverview>()]));
    api.getAssignmentTsrOverview.mockImplementation((id: string) => reads.get(id)!.promise);
    const answer = (id: string) =>
      act(async () => reads.get(id)!.answer({ ...overviewAnswer('t4'), assignment: tsrRow(id, id, '2026-11-01') }));
    return { reads, answer };
  };
  const underWay = () => api.getAssignmentTsrOverview.mock.calls.length;

  it('are read three at a time, however many ask', async () => {
    const { answer } = serveById();
    const result = store();
    act(() => {
      result.current.readOverviews(IDS.slice(0, 2));
      result.current.readOverviews(IDS);
    });
    expect(underWay()).toBe(3);
    await answer('b');
    await waitFor(() => expect(underWay()).toBe(4));
    await answer('a');
    await answer('c');
    await answer('d');
    await answer('e');
    await settle();
    expect(askedFor(api.getAssignmentTsrOverview)).toEqual(IDS);
    expect(Object.values(result.current.data.overviewReads).every((r) => r.status === 'done')).toBe(true);
  });

  it('go on after one fails, and a retry asks for that one alone', async () => {
    const { reads, answer } = serveById();
    const result = store();
    act(() => result.current.readOverviews(IDS));
    await act(async () => reads.get('b')!.fail(new Error('Down')));
    for (const id of ['a', 'c', 'd', 'e']) await answer(id);
    await settle();
    expect(result.current.data.overviewReads.b).toEqual({ status: 'failed', message: 'Down' });

    act(() => result.current.readOverviews(IDS, true));
    await settle();
    expect(askedFor(api.getAssignmentTsrOverview)).toEqual(['a', 'b', 'b', 'c', 'd', 'e']);
  });
});

it('a saved late window stays, also when a read that began before it answers after', async () => {
  const read = later<ApiTeamTsrs>();
  api.getTeamTsrs.mockReturnValue(read.promise);
  const result = store();
  act(() => result.current.readOverview('t4'));
  await settle();
  act(() => result.current.readTeam('atlas'));
  const saved = { ...TSR4, accept_until: '2026-12-05T23:00:00Z' };
  act(() => result.current.replaceTsr(saved));
  await act(async () => read.answer(teamAnswer('atlas')));
  expect(result.current.data.teamReads.atlas).toEqual({ status: 'done' });
  expect(tsrOf(result.current.data, 't4')).toEqual(saved);
});

it('the member list is asked for once, and its failure says nothing', async () => {
  api.getProjectMembers.mockRejectedValue(new Error('Down'));
  const result = store();
  act(() => result.current.readMembers('atlas'));
  await settle();
  act(() => result.current.readMembers('atlas'));
  await settle();
  expect(askedFor(api.getProjectMembers)).toEqual(['atlas']);
  expect(result.current.data.members).toEqual({});
});

it('either read says whether the check is on', async () => {
  serveClass(api, true);
  const [one, two] = [store(), store()];
  expect(one.current.data.textChecks).toBe(false);
  act(() => {
    one.current.readTeam('atlas');
    two.current.readOverview('t4');
  });
  await settle();
  expect([one.current.data.textChecks, two.current.data.textChecks]).toEqual([true, true]);
});
