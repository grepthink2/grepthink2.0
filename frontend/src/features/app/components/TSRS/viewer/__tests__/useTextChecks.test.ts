/** When the check on close calls is asked, about what, and what its answers change. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiTsrTextCheck } from '@/lib/api';
import { closeCallsOf, labelsOf } from '../model';
import { useTextChecks, WAIT_MS, type OnScreen } from '../useTextChecks';
import { later, partFrom, partOf, TEAM_A, TEAM_B } from './support';

const api = vi.hoisted(() => ({ checkTsrTexts: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

const PART = partOf(TEAM_B);
const WELL: OnScreen[] = [{ part: PART, question: 'went_well' }];
const PAIR = { a: 't4/b-ana-ben', b: 't4/b-cai-ben' };
const hook = (enabled: boolean, onScreen: OnScreen[]) =>
  renderHook((props: { enabled: boolean; onScreen: OnScreen[] }) => useTextChecks(props.enabled, props.onScreen), {
    initialProps: { enabled, onScreen },
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it('asks nothing while it is switched off', () => {
  const { result } = hook(false, WELL);
  expect(api.checkTsrTexts).not.toHaveBeenCalled();
  expect(result.current.isWaiting(PART, 'went_well')).toBe(false);
  expect(result.current.checksOf(PART)).toBeUndefined();
});

it('asks once for a question on screen, about its close calls only', async () => {
  api.checkTsrTexts.mockResolvedValue({ checks: [{ ...PAIR, same_text: 0.9 }] });
  const { result, rerender } = hook(true, WELL);
  expect(api.checkTsrTexts.mock.calls).toEqual([['t4', 'went_well', [PAIR]]]);
  expect(result.current.isWaiting(PART, 'went_well')).toBe(true);
  await act(async () => {});
  expect(result.current.isWaiting(PART, 'went_well')).toBe(false);
  const labels = labelsOf(PART, 'went_well', result.current.checksOf(PART)!.went_well);
  expect(labels.get(PAIR.a)!.label).toBe('reworded');

  rerender({ enabled: true, onScreen: [] });
  rerender({ enabled: true, onScreen: [...WELL] });
  expect(api.checkTsrTexts).toHaveBeenCalledTimes(1);
});

it('sends no pair that the words already settle', () => {
  const part = partOf(TEAM_A);
  expect(labelsOf(part, 'went_well').get('t4/a-dee-cai')!.label).toBe('reworded');
  hook(true, [{ part, question: 'went_well' }]);
  expect(api.checkTsrTexts).not.toHaveBeenCalled();
});

it('asks nothing, and waits for nothing, where there is no close call', () => {
  const { result } = hook(true, [{ part: PART, question: 'to_improve' }]);
  expect(closeCallsOf(PART, 'to_improve')).toEqual([]);
  expect(api.checkTsrTexts).not.toHaveBeenCalled();
  expect(result.current.isWaiting(PART, 'to_improve')).toBe(false);
});

describe('without an answer', () => {
  it('stops waiting after a second and a half, and takes a later answer in place', async () => {
    const answer = later<{ checks: ApiTsrTextCheck[] }>();
    api.checkTsrTexts.mockReturnValue(answer.promise);
    const { result } = hook(true, WELL);
    act(() => vi.advanceTimersByTime(WAIT_MS - 1));
    expect(result.current.isWaiting(PART, 'went_well')).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(WAIT_MS).toBe(1500);
    expect(result.current.isWaiting(PART, 'went_well')).toBe(false);

    await act(async () => answer.answer({ checks: [{ ...PAIR, same_text: 0.2 }] }));
    expect(result.current.checksOf(PART)!.went_well!.size).toBe(1);
    expect(result.current.isWaiting(PART, 'went_well')).toBe(false);
  });

  it.each([
    ['a failure', () => Promise.reject(new Error('429'))],
    ['an empty answer', () => Promise.resolve({ checks: [] })],
  ])('%s leaves the words’ labels, and it is not asked again', async (_, answer) => {
    api.checkTsrTexts.mockImplementation(answer);
    const { result, rerender } = hook(true, WELL);
    await act(async () => {});
    expect(result.current.isWaiting(PART, 'went_well')).toBe(false);
    expect(result.current.checksOf(PART)).toBeUndefined();
    rerender({ enabled: true, onScreen: [...WELL] });
    expect(api.checkTsrTexts).toHaveBeenCalledTimes(1);
  });
});

it('asks about each TSR, team and question for itself', () => {
  api.checkTsrTexts.mockResolvedValue({ checks: [] });
  hook(true, [
    { part: PART, question: 'went_well' },
    { part: partOf(TEAM_A), question: 'went_well' },
    { part: partOf(TEAM_B, [], 't3'), question: 'went_well' },
  ]);
  // The first two are one team in one TSR.
  expect(api.checkTsrTexts.mock.calls.map(([tsr, question]) => `${tsr} ${question}`).sort()).toEqual(['t3 went_well', 't4 went_well']);
});

it('asks about the 40 pairs that hold most, when there are more', () => {
  api.checkTsrTexts.mockResolvedValue({ checks: [] });
  // Eleven people's answers about one: the same seven words, then more or fewer words of their own.
  const people = Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const own = (i: number, n: number) => Array.from({ length: n }, (_, k) => `zq${'abcdefghijk'[i]}${'mnprtvwx'[k]}o`).join(' ');
  const part = partFrom(people, people.map(({ id }, i) => [id, 'p0', `login page tests map screen places table ${own(i, 6 + (i % 3))}`] as const));
  const calls = closeCallsOf(part, 'went_well');
  expect(calls.length).toBe(55);

  hook(true, [{ part, question: 'went_well' }]);
  const [, , pairs] = api.checkTsrTexts.mock.calls[0] as [string, string, { a: string; b: string }[]];
  expect(pairs).toHaveLength(40);
  const held = (pair: { a: string; b: string }) => calls.find((c) => c.a === pair.a && c.b === pair.b)!.held;
  const asked = pairs.map(held);
  const left = calls.filter((c) => !pairs.some((p) => p.a === c.a && p.b === c.b)).map((c) => c.held);
  expect(Math.min(...asked)).toBeGreaterThanOrEqual(Math.max(...left));
  expect(Math.max(...asked)).toBeGreaterThan(Math.min(...left));
});
