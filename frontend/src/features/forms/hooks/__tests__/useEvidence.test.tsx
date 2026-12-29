import { renderHook, waitFor } from '@testing-library/react';
import { api } from '@/lib/api';
import type { Block, EvidenceSource } from '../../model/types';
import { useEvidence } from '../useEvidence';

vi.mock('@/lib/api', () => ({ api: { getEvidence: vi.fn() } }));
const mocked = vi.mocked(api);
const show = (...sources: EvidenceSource[]): Block[] => sources.map((source, i) => ({ id: `e-${i}`, kind: 'evidence', source }));
const REPOS = { state: 'none' as const, repos: [] };
const BURNUP = { state: 'none' as const, sprint: null, unit: 'points' as const, done: 0, total: 0, days: [] };

beforeEach(() => {
  vi.resetAllMocks();
  mocked.getEvidence.mockImplementation(async (_id, sources) => ({
    evidence: { ...(sources?.includes('repositories') ? { repositories: REPOS } : {}), ...(sources?.includes('burnup') ? { burnup: BURNUP } : {}) },
  }));
});
const open = (id: string | undefined, blocks: Block[] | undefined) =>
  renderHook((p: { id?: string; blocks?: Block[] }) => useEvidence(p.id, p.blocks), { initialProps: { id, blocks } });

describe('useEvidence', () => {
  it('asks for nothing without an evidence block, or a team', () => {
    expect(open('p', []).result.current).toEqual({});
    expect(open(undefined, show('burnup')).result.current).toEqual({});
    expect(mocked.getEvidence).not.toHaveBeenCalled();
  });

  it('asks once for each source shown, and says it is loading meanwhile', async () => {
    const { result, rerender } = open('p', show('repositories', 'burnup', 'repositories'));
    expect(result.current).toEqual({ repositories: 'loading', burnup: 'loading' });
    await waitFor(() => expect(result.current).toEqual({ repositories: REPOS, burnup: BURNUP }));
    rerender({ id: 'p', blocks: show('burnup', 'repositories') });
    expect(mocked.getEvidence).toHaveBeenCalledExactlyOnceWith('p', ['burnup', 'repositories']);
  });

  it('asks only for a source that was added, and for all of them about another team', async () => {
    const { result, rerender } = open('p', show('repositories'));
    await waitFor(() => expect(result.current).toEqual({ repositories: REPOS }));
    rerender({ id: 'p', blocks: show('repositories', 'burnup') });
    expect(result.current).toEqual({ repositories: REPOS, burnup: 'loading' });
    await waitFor(() => expect(result.current).toEqual({ repositories: REPOS, burnup: BURNUP }));
    expect(mocked.getEvidence).toHaveBeenLastCalledWith('p', ['burnup']);
    rerender({ id: 'other', blocks: show('repositories', 'burnup') });
    expect(result.current).toEqual({ repositories: 'loading', burnup: 'loading' });
    await waitFor(() => expect(mocked.getEvidence).toHaveBeenLastCalledWith('other', ['burnup', 'repositories']));
  });

  it('leaves the cards with their names when the read fails, and does not go on asking', async () => {
    mocked.getEvidence.mockRejectedValue(new Error('Down'));
    const { result } = open('p', show('repositories'));
    await waitFor(() => expect(result.current.repositories).toBeUndefined());
    expect(mocked.getEvidence).toHaveBeenCalledTimes(1);
  });
});
