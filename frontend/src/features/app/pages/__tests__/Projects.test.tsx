/** The instructor's Projects page: the class's teams, who is on one, and the ways into a team. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ApiProject, ApiRosterStudent } from '@/lib/api';
import { Where } from '@/test/Where';

const api = vi.hoisted(() => ({ getClassProjectsOverview: vi.fn(), getClassRoster: vi.fn() }));
const chosen = vi.hoisted(() => ({ class: null as { id: string } | null }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ selectedClass: chosen.class }) }));

import Projects from '../Projects';

const project = (id: string, name: string, rest: Partial<ApiProject>): ApiProject => ({
  id, name, class_id: 'c1', created_by: 'prof', created_at: '2026-10-01T12:00:00Z', ...rest,
});

const student = (id: string, projects: string[], rest: Partial<ApiRosterStudent> = {}): ApiRosterStudent => ({
  id, name: id, email: `${id}@ucsc.edu`, class_status: 'enrolled', grepthink_status: 'registered',
  enrollment_role: 'student', projects, ...rest,
});

function OpenedProject() {
  return <output aria-label="Handed over">{JSON.stringify(useLocation().state)}</output>;
}

function renderProjects() {
  render(
    <MemoryRouter initialEntries={['/app/projects']}>
      <Where />
      <Routes>
        <Route path="/app/projects" element={<Projects />} />
        <Route path="/app/projects/:projectId" element={<OpenedProject />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

const handedOver = () => JSON.parse(screen.getByLabelText('Handed over').textContent) as unknown;

beforeEach(() => {
  vi.resetAllMocks();
  chosen.class = { id: 'c1' };
  api.getClassProjectsOverview.mockResolvedValue({
    projects: [
      project('p-atlas', 'Atlas', {
        member_count: 5, product_owner_name: null, product_owner_email: null,
        scrum_master_name: 'Sam Ruiz', scrum_master_email: 'sruiz@ucsc.edu', sentiment: 'negative',
      }),
      project('p-beacon', 'Beacon', {
        member_count: 3, product_owner_name: 'Ana Lopez', product_owner_email: 'alopez@ucsc.edu',
        scrum_master_name: 'Kim Tran', scrum_master_email: 'ktran@ucsc.edu', sentiment: 'positive',
      }),
    ],
  });
  api.getClassRoster.mockResolvedValue({ students: [] });
});

it('leaves TAs and dropped students out of the counts', async () => {
  api.getClassRoster.mockResolvedValue({
    students: [
      student('ana', ['Beacon']),
      student('kim', ['Beacon']),
      student('lee', []),
      student('tara', [], { enrollment_role: 'ta' }),
      student('drew', ['Atlas'], { class_status: 'dropped' }),
    ],
  });
  renderProjects();
  const line = (text: string) => screen.findByText((_, element) => element?.textContent === text);
  expect(await line('In a Project2 (67%)')).toBeInTheDocument();
  expect(await line('Not in a Project, Registered1 (33%)')).toBeInTheDocument();
  expect(await line('Not Registered in GrepThink0 (0%)')).toBeInTheDocument();
  expect(api.getClassRoster).toHaveBeenCalledExactlyOnceWith('c1');
});

it("shows each team's people under their own role, and Unassigned for a missing Product Owner", async () => {
  renderProjects();
  const cells = async (name: string) =>
    within(await screen.findByRole('row', { name: new RegExp(`^${name}`) }))
      .getAllByRole('cell')
      .slice(0, 5)
      .map((cell) => cell.textContent);
  expect(await cells('Atlas')).toEqual(['Atlas', '5', 'Unassigned—', 'Sam Ruizsruiz@ucsc.edu', 'Negative']);
  expect(await cells('Beacon')).toEqual([
    'Beacon', '3', 'Ana Lopezalopez@ucsc.edu', 'Kim Tranktran@ucsc.edu', 'Positive',
  ]);
  expect(api.getClassProjectsOverview).toHaveBeenCalledExactlyOnceWith('c1');
});

it("shows the API's message when the projects can't load", async () => {
  api.getClassProjectsOverview.mockRejectedValue(new Error('Only the instructor can see this'));
  renderProjects();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Error loading projects: Only the instructor can see this',
  );
});

it('opens a project from its row', async () => {
  const user = renderProjects();
  await user.click(await screen.findByRole('button', { name: 'Beacon' }));
  expect(screen.getByTestId('where')).toHaveTextContent(/^\/app\/projects\/p-beacon$/);
  expect(handedOver()).toEqual({ projectName: 'Beacon' });
});

it('opens a project as one of its members from the preview button', async () => {
  const user = renderProjects();
  await user.click(await screen.findByRole('button', { name: 'Preview Beacon as a member' }));
  expect(screen.getByTestId('where')).toHaveTextContent(/^\/app\/projects\/p-beacon$/);
  expect(handedOver()).toEqual({ projectName: 'Beacon', previewAsMember: true });
});

it('asks for a class when none is selected', () => {
  chosen.class = null;
  renderProjects();
  expect(screen.getByRole('heading', { name: 'No Class Selected' })).toBeInTheDocument();
  expect(api.getClassProjectsOverview).not.toHaveBeenCalled();
});
