import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import LandingPage from '../LandingPage';
import { stubCanvas } from './stubCanvas';
import { stubMedia } from './stubMedia';
import { stubObserver } from './stubObserver';

// A module loads once for a whole file, so this test has a file of its own: nothing before it has asked for the dots.
const fetched = vi.hoisted(() => vi.fn());
vi.mock('../components/DotField', (importOriginal) => {
  fetched();
  return importOriginal();
});

const DOTS_GATHER = '(min-width: 768px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';
const renderPage = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  stubCanvas();
  stubObserver();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 960, height: 61 } as DOMRect);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ['a narrow window', { '(prefers-reduced-motion: no-preference)': true }],
  ['reduced motion', { '(min-width: 768px)': true, '(prefers-reduced-motion: reduce)': true }],
  ['forced colours', { '(min-width: 768px)': true, '(forced-colors: active)': true }],
])('never fetches the dots for %s, and leaves the header to itself', async (_who, answers) => {
  stubMedia(answers); // the whole query matches in none of them
  const { container } = renderPage();
  await screen.findByRole('link', { name: /Dell LCBot/ }); // the page's other chunk has arrived
  expect(fetched).not.toHaveBeenCalled();
  expect(container.querySelector('canvas')).toBeNull();
  expect(screen.getByRole('banner')).not.toHaveAttribute('data-drawn');
});

it('fetches them where there is room and motion, behind the page, and lets go of the header when that ends', async () => {
  const media = stubMedia({ '(min-width: 768px)': true });
  const { container } = renderPage();
  act(() => media.set(DOTS_GATHER, true));
  await waitFor(() => expect(container.querySelector('.landing__ground canvas')).not.toBeNull());
  expect(fetched).toHaveBeenCalledOnce();
  expect(screen.getByRole('banner')).toHaveAttribute('data-drawn');

  act(() => media.set(DOTS_GATHER, false));
  expect(container.querySelector('canvas')).toBeNull();
  expect(screen.getByRole('banner')).not.toHaveAttribute('data-drawn');
});
