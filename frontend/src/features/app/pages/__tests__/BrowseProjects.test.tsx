/** Browse Projects: every team in the class, and whether it still takes members. */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({ getClassProjects: vi.fn() }));
const chosen = vi.hoisted(() => ({ class: null as { id: string } | null }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ selectedClass: chosen.class }) }));

import BrowseProjects from '../BrowseProjects';

const project = (name: string, member_count: number, team_size: number) => ({
  id: `p-${name.toLowerCase()}`, name, member_count, team_size,
});

const renderBrowse = () => render(<MemoryRouter><BrowseProjects /></MemoryRouter>);

beforeEach(() => {
  vi.resetAllMocks();
  chosen.class = { id: 'c1' };
});

it('lists the teams by name, whatever the case, with how many there are', async () => {
  api.getClassProjects.mockResolvedValue({
    projects: [project('delta', 1, 5), project('Cedar', 1, 5), project('atlas', 1, 5), project('Beacon', 1, 5)],
  });
  renderBrowse();
  const cards = await screen.findAllByRole('link');
  expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual([
    'atlas', 'Beacon', 'Cedar', 'delta',
  ]);
  expect(cards.map((card) => card.getAttribute('href'))).toEqual([
    '/app/projects/p-atlas', '/app/projects/p-beacon', '/app/projects/p-cedar', '/app/projects/p-delta',
  ]);
  expect(screen.getByText('4')).toBeInTheDocument();
  expect(api.getClassProjects).toHaveBeenCalledExactlyOnceWith('c1');
});

it('marks a full team Closed, and one with room Open to join', async () => {
  api.getClassProjects.mockResolvedValue({ projects: [project('Atlas', 5, 6), project('Beacon', 3, 3)] });
  renderBrowse();
  const atlas = await screen.findByRole('link', { name: /Atlas/ });
  expect(within(atlas).getByText('Open to join')).toBeInTheDocument();
  expect(within(atlas).getByText('5/6 members')).toBeInTheDocument();
  const beacon = screen.getByRole('link', { name: /Beacon/ });
  expect(within(beacon).getByText('Closed')).toBeInTheDocument();
  expect(within(beacon).getByText('3/3 members')).toBeInTheDocument();
});

it("shows the API's message when the projects can't load", async () => {
  api.getClassProjects.mockRejectedValue(new Error('Class not found'));
  renderBrowse();
  expect(await screen.findByText('Error: Class not found')).toBeInTheDocument();
});

it('asks for a class when none is selected', () => {
  chosen.class = null;
  renderBrowse();
  expect(screen.getByRole('heading', { name: 'No Class Selected' })).toBeInTheDocument();
  expect(api.getClassProjects).not.toHaveBeenCalled();
});

it("plays each class's cards in once, and nothing when the same class is read again", async () => {
  const motion = stubMotion();
  try {
    const page = () => <MemoryRouter><BrowseProjects /></MemoryRouter>;
    const arrived = () => motion.played.map(({ el }) => el.querySelector('h3')?.textContent);
    api.getClassProjects.mockResolvedValue({ projects: [project('Atlas', 1, 5), project('Beacon', 1, 5)] });
    const { rerender } = render(page());
    await screen.findByText('Atlas');
    expect(arrived()).toEqual(['Atlas', 'Beacon']);

    // The class list was read again: another object, the same class. Its cards stay up meanwhile.
    chosen.class = { id: 'c1' };
    rerender(page());
    expect(screen.getByText('Atlas')).toBeInTheDocument();
    await waitFor(() => expect(api.getClassProjects).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(arrived()).toHaveLength(2);

    chosen.class = { id: 'c2' };
    api.getClassProjects.mockResolvedValue({ projects: [project('Cedar', 1, 5)] });
    rerender(page());
    expect(screen.queryByText('Atlas')).not.toBeInTheDocument();
    await screen.findByText('Cedar');
    expect(arrived()).toEqual(['Atlas', 'Beacon', 'Cedar']);
  } finally {
    motion.restore();
  }
});
