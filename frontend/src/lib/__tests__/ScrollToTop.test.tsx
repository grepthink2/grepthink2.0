import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ScrollToTop from '../ScrollToTop';

function Navigation({ destination }: { destination: string }) {
  const navigate = useNavigate();
  return (
    <>
      <Link to={destination}>Next page</Link>
      <button type="button" onClick={() => navigate(-1)}>Back</button>
    </>
  );
}

function renderNavigation(path: string, destination: string) {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  render(
    <MemoryRouter initialEntries={[path]}>
      <ScrollToTop />
      <Navigation destination={destination} />
    </MemoryRouter>,
  );
  expect(scrollTo).toHaveBeenCalledWith(0, 0);
  scrollTo.mockClear();
  return scrollTo;
}

afterEach(() => vi.restoreAllMocks());

describe('ScrollToTop', () => {
  it.each([
    ['/', '/contact'],
    ['/projects/dawlab', '/contact'],
    ['/app/projects', '/app/projects/1'],
    ['/projects', '/app/help-center'],
    ['/app/help-center/submit-tsr', '/app/assignments'],
  ])('scrolls to the top when navigating from %s to %s', async (path, destination) => {
    const scrollTo = renderNavigation(path, destination);
    await userEvent.click(screen.getByRole('link', { name: 'Next page' }));
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);
  });

  it.each([
    ['/projects', '/projects/dawlab'],
    ['/app/help-center', '/app/help-center/submit-tsr'],
  ])('keeps the place in the list at %s when opening %s and going back', async (list, item) => {
    const scrollTo = renderNavigation(list, item);
    await userEvent.click(screen.getByRole('link', { name: 'Next page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
