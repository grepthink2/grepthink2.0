import { act, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { stubMedia } from '@features/landing/__tests__/stubMedia';
import { PageScrollBar } from '../PageScrollBar';

// A module loads once for a whole file, so the tests that must not fetch the bar come first.
const fetched = vi.hoisted(() => vi.fn());
vi.mock('../ScrollBar', (importOriginal) => {
  fetched();
  return importOriginal();
});

const OWN_BAR = '(min-width: 768px) and (hover: hover) and (pointer: fine) and (forced-colors: none)';
const html = document.documentElement;
const renderPage = () =>
  render(
    <MemoryRouter>
      <PageScrollBar />
      <main>A page</main>
    </MemoryRouter>,
  );
const bars = (container: HTMLElement) => container.querySelectorAll('.page-scrollbar').length;

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['narrow window', { '(min-width: 768px)': false, '(hover: hover)': true, '(pointer: fine)': true }],
  ['touch device', { '(min-width: 768px)': true, '(hover: hover)': false, '(pointer: fine)': false }],
  ['window in forced colours', { '(min-width: 768px)': true, '(forced-colors: active)': true }],
])('never fetches the bar in a %s', async (_where, answers) => {
  stubMedia(answers); // the whole query matches in none of them
  const { container } = renderPage();
  await act(() => new Promise((done) => setTimeout(done, 20)));
  expect(fetched).not.toHaveBeenCalled();
  expect(bars(container)).toBe(0);
});

it('swaps the two bars as the window changes, and has the browser make its own again each time', async () => {
  const media = stubMedia({ [OWN_BAR]: false });
  const { container } = renderPage();
  const seen: string[] = [];
  const height = vi.spyOn(html, 'offsetHeight', 'get').mockImplementation(() => {
    seen.push(html.style.overflow);
    return 0;
  });
  act(() => media.set(OWN_BAR, true));
  await waitFor(() => expect(bars(container)).toBe(1));
  expect(fetched).toHaveBeenCalledOnce();
  expect(seen).toEqual(['hidden']);
  act(() => media.set(OWN_BAR, false));
  expect(bars(container)).toBe(0);
  expect(seen).toEqual(['hidden', 'hidden']);
  expect(html.style.overflow).toBe('');
  act(() => media.set(OWN_BAR, true));
  await waitFor(() => expect(bars(container)).toBe(1));
  height.mockRestore();
});
