import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { PageScrollBar } from '../PageScrollBar';

vi.mock('../ScrollBar', () => {
  throw new Error('the chunk is gone after a deploy');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("gives the page the browser's bar back when its own fails to load", async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <MemoryRouter>
      <PageScrollBar />
      <main>A page</main>
    </MemoryRouter>,
  );
  await waitFor(() => expect(document.documentElement).toHaveClass('browser-bar'));
  expect(screen.getByText('A page')).toBeVisible();
});
