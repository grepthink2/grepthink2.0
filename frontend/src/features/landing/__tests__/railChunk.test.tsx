import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import LandingPage from '../LandingPage';
import { stubMedia } from './stubMedia';

// A module loads once for a whole file, so this test has a file of its own: nothing before it has asked for the rail.
const fetched = vi.hoisted(() => vi.fn());
vi.mock('../components/Rail', (importOriginal) => {
  fetched();
  return importOriginal();
});

const NARROW = '(max-width: 1279px)';

afterEach(() => vi.unstubAllGlobals());

it("fetches the rail's chunk when the window is wide enough for it, and not before", async () => {
  const media = stubMedia({ [NARROW]: true, '(min-width: 768px)': true });
  const { container } = render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
  await screen.findByRole('link', { name: /Dell LCBot/ }, { timeout: 4000 }); // the page's other chunk has arrived
  expect(fetched).not.toHaveBeenCalled();

  act(() => media.set(NARROW, false));
  await waitFor(() => expect(container.querySelector('.landing-rail')).not.toBeNull());
  expect(fetched).toHaveBeenCalledOnce();
});
