import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Hero from '../components/Hero';
import { endIdle } from './stubIdle';

// A module loads once for a whole file, so this test has a file of its own: nothing before it has asked for the graph.
const fetched = vi.hoisted(() => vi.fn());
vi.mock('../components/HeroGraph', (importOriginal) => {
  fetched();
  return importOriginal();
});

afterEach(endIdle);

it('asks for the graph once the hero has been drawn and the browser is idle', async () => {
  let idle = () => {};
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
    idle = callback;
    return 1;
  });
  vi.stubGlobal('cancelIdleCallback', vi.fn());
  const { container } = render(
    <MemoryRouter>
      <Hero />
    </MemoryRouter>,
  );
  await act(async () => {});
  expect(fetched).not.toHaveBeenCalled();
  // The card is there, with its title and nothing on it.
  expect(container.querySelector('.hero-graph')).toHaveTextContent(/^TSR 4 · Anylog$/);

  act(() => idle());
  expect(await screen.findByRole('button', { name: 'Show the TSR graph' }, { timeout: 5000 })).toBeInTheDocument();
  expect(fetched).toHaveBeenCalledOnce();
});
