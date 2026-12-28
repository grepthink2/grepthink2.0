import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ApiTurnInStats } from '@/lib/api';

const api = vi.hoisted(() => ({ getClassTurnInStats: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

import { useClassTurnInStats } from '../useClassTurnInStats';

const answer = (rate: number) => ({
  turn_in: {
    rate, teamsSubmitted: { count: 0, total: 0 }, partialSubmissions: { count: 0, total: 0 },
    currentAssignment: null, closeDate: null,
  } as unknown as ApiTurnInStats,
});

describe('useClassTurnInStats', () => {
  it('keeps the last read when an earlier one answers late', async () => {
    api.getClassTurnInStats.mockResolvedValueOnce(answer(10));
    const { result } = renderHook(() => useClassTurnInStats('c1'));
    await waitFor(() => expect(result.current.turnInRate.rate).toBe(10));

    const answers: ((value: object) => void)[] = [];
    api.getClassTurnInStats.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    act(() => {
      void result.current.refetch();
      void result.current.refetch();
    });
    await act(async () => answers[1](answer(30)));
    expect(result.current.loading).toBe(false);
    await act(async () => answers[0](answer(20)));
    expect(result.current.turnInRate.rate).toBe(30);
    expect(result.current.loading).toBe(false);
  });
});
