import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import LandingPage from '../LandingPage';
import { stubMedia } from './stubMedia';

// A module loads once for a whole file, so this test has a file of its own: nothing before it has asked for the bar.
const fetched = vi.hoisted(() => vi.fn());
vi.mock('../components/ScrollBar', (importOriginal) => {
  fetched();
  return importOriginal();
});

const OWN_BAR = '(min-width: 768px) and (hover: hover) and (pointer: fine) and (forced-colors: none)';
const renderPage = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['narrow window', { '(min-width: 768px)': false, '(hover: hover)': true, '(pointer: fine)': true }],
  ['touch device', { '(min-width: 768px)': true, '(hover: hover)': false, '(pointer: fine)': false }],
  ['window in forced colours', { '(min-width: 768px)': true, '(forced-colors: active)': true }],
])('never fetches the bar in a %s', async (_where, answers) => {
  stubMedia(answers); // the whole query matches in none of them
  const { container } = renderPage();
  await screen.findByRole('link', { name: /Dell LCBot/ }); // the page's other chunk has arrived
  expect(fetched).not.toHaveBeenCalled();
  expect(container.querySelector('.landing-scrollbar')).toBeNull();
  expect(document.documentElement).not.toHaveClass('landing-own-scrollbar');
});

it('fetches the bar where the window has room and a mouse, and gives the page back its own when that ends', async () => {
  const media = stubMedia({ '(min-width: 768px)': true });
  const { container } = renderPage();
  act(() => media.set(OWN_BAR, true));
  await waitFor(() => expect(container.querySelector('.landing-scrollbar')).not.toBeNull());
  expect(fetched).toHaveBeenCalledOnce();
  expect(document.documentElement).toHaveClass('landing-own-scrollbar');
  // After the header, which it is drawn over.
  const header = container.querySelector('header')!;
  expect(header.compareDocumentPosition(container.querySelector('.landing-scrollbar')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

  act(() => media.set(OWN_BAR, false));
  expect(container.querySelector('.landing-scrollbar')).toBeNull();
  expect(document.documentElement).not.toHaveClass('landing-own-scrollbar');
});
