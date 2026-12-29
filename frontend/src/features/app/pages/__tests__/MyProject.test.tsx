/** My Project: straight to the student's team in the selected class, or a choice when there are several. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { PreviewProvider, usePreview } from '@/lib/previewContext';
import { Where } from '@/test/Where';

const api = vi.hoisted(() => ({ getProjects: vi.fn(), getClassProjects: vi.fn() }));
const chosen = vi.hoisted(() => ({ class: null as { id: string } | null }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ selectedClass: chosen.class }) }));

import MyProject from '../MyProject';

const project = (name: string) => ({ id: `p-${name.toLowerCase()}`, name, team_size: 5, member_count: 3 });
const [atlas, beacon, cedar, elsewhere] = ['Atlas', 'Beacon', 'Cedar', 'Elsewhere'].map(project);

function StartPreview() {
  const { enterPreview } = usePreview();
  return <button type="button" onClick={() => enterPreview(cedar.id)}>Preview Cedar</button>;
}

/** The page, for someone on the teams `mine`, of any class. */
function renderMyProject(mine: object[]) {
  api.getProjects.mockResolvedValue({ projects: mine });
  render(
    <PreviewProvider>
      <MemoryRouter initialEntries={['/app/my-project']}>
        <Where />
        <StartPreview />
        <Routes>
          <Route path="/app/my-project" element={<MyProject />} />
          <Route path="*" element={<p>Another page</p>} />
        </Routes>
      </MemoryRouter>
    </PreviewProvider>,
  );
  return userEvent.setup();
}

const where = () => screen.getByTestId('where').textContent;

beforeEach(() => {
  vi.resetAllMocks();
  chosen.class = { id: 'c1' };
  api.getClassProjects.mockResolvedValue({ projects: [atlas, beacon, cedar] });
});

it('sends a student with no team in this class to Browse, whatever teams they have in others', async () => {
  const user = renderMyProject([elsewhere]);
  expect(await screen.findByRole('heading', { name: 'You are not in any projects' })).toBeInTheDocument();
  expect(api.getClassProjects).toHaveBeenCalledExactlyOnceWith('c1');

  await user.click(screen.getByRole('link', { name: 'Browse projects' }));
  expect(where()).toBe('/app/browse-projects');
});

it('goes straight to the one team in this class', async () => {
  renderMyProject([elsewhere, beacon]);
  expect(await screen.findByText('Another page')).toBeInTheDocument();
  expect(where()).toBe('/app/projects/p-beacon');
});

it('shows both teams of a student on two, and no other', async () => {
  renderMyProject([cedar, elsewhere, atlas]);
  expect(await screen.findByRole('link', { name: /Atlas/ })).toHaveAttribute('href', '/app/projects/p-atlas');
  expect(screen.getByRole('link', { name: /Cedar/ })).toHaveAttribute('href', '/app/projects/p-cedar');
  expect(screen.getAllByRole('link')).toHaveLength(2);
  expect(screen.getByText('2')).toBeInTheDocument();
  expect(where()).toBe('/app/my-project');
});

it("goes to the previewed project in the student preview, not the viewer's own", async () => {
  const user = renderMyProject([atlas, beacon]);
  await screen.findByRole('link', { name: /Atlas/ });
  await user.click(screen.getByRole('button', { name: 'Preview Cedar' }));
  expect(where()).toBe('/app/projects/p-cedar');
});

it("shows the API's message, not that the student has no project, when the projects can't load", async () => {
  api.getClassProjects.mockRejectedValue(new Error('Class not found'));
  renderMyProject([atlas]);
  expect(await screen.findByText('Error: Class not found')).toBeInTheDocument();
  expect(screen.queryByText('You are not in any projects')).not.toBeInTheDocument();
});

it('asks for a class when none is selected', () => {
  chosen.class = null;
  renderMyProject([atlas]);
  expect(screen.getByRole('heading', { name: 'No Class Selected' })).toBeInTheDocument();
  expect(api.getClassProjects).not.toHaveBeenCalled();
});
