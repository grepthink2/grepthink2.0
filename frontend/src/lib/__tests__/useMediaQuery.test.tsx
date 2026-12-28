import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMediaQuery } from '../useMediaQuery';
import { stubMedia } from '@features/landing/__tests__/stubMedia';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useMediaQuery', () => {
  it('is false without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result, unmount } = renderHook(() => useMediaQuery('(min-width: 1080px)'));
    expect(result.current).toBe(false);
    expect(unmount).not.toThrow();
  });

  it('answers from the first render', () => {
    stubMedia({ '(min-width: 1080px)': true });
    const answers: boolean[] = [];
    renderHook(() => answers.push(useMediaQuery('(min-width: 1080px)')));
    expect(answers[0]).toBe(true);
  });

  it('follows the query when it changes', () => {
    const media = stubMedia({ '(min-width: 1080px)': false });
    const { result } = renderHook(() => useMediaQuery('(min-width: 1080px)'));
    expect(result.current).toBe(false);
    act(() => media.set('(min-width: 1080px)', true));
    expect(result.current).toBe(true);
    act(() => media.set('(min-width: 1080px)', false));
    expect(result.current).toBe(false);
  });

  it('stops listening on unmount', () => {
    const media = stubMedia({ '(min-width: 1080px)': false });
    const { unmount } = renderHook(() => useMediaQuery('(min-width: 1080px)'));
    expect(media.listeners()).toBe(1);
    unmount();
    expect(media.listeners()).toBe(0);
  });
});
