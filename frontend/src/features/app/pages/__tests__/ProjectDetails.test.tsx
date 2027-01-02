import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiProject, ApiProjectMember } from '@/lib/api';
import { ApiError } from '@/lib/api/client';

const api = vi.hoisted(() => ({
  getProject: vi.fn(),
  getProjectMembers: vi.fn(),
  getProjectTAs: vi.fn(),
  getMyJoinRequests: vi.fn(),
  removeProjectMember: vi.fn(),
  // The sprint summary never arrives, so the sprint card stays in its skeleton.
  getScrumSummary: vi.fn(() => new Promise(() => {})),
  // Nor do the team's meetings or the schools list.
  getProjectMeetings: vi.fn(() => new Promise(() => {})),
  getInstitutions: vi.fn(() => new Promise(() => {})),
}));
// The project belongs to CSE 115B while the sidebar has CSE 115C selected.
const classContext = vi.hoisted(() => ({
  selectedClass: { id: 'c2', name: 'CSE 115C' },
  classes: [
    { id: 'c1', name: 'CSE 115B' },
    { id: 'c2', name: 'CSE 115C' },
  ],
}));
const preview = vi.hoisted(() => ({ isPreviewing: false, enterPreview: () => {} }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'viewer' } }) }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => classContext,
  useClassRole: () => 'student',
}));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => preview }));
vi.mock('@features/messages/components/MessageButton', () => ({ MessageButton: () => null }));

import ProjectDetails from '../ProjectDetails';

const project = {
  id: 'p1',
  class_id: 'c1',
  name: 'Alpha',
  created_by: 'u-ana',
  team_size: 4,
  user_role: null,
} as ApiProject;
const members = [
  { user_id: 'u-ana', first_name: 'Ana', last_name: 'Lopez', project_role: 'owner', joined_at: '2026-10-01' },
  { user_id: 'u-ben', first_name: 'Ben', last_name: 'Okafor', project_role: 'scrum master', joined_at: '2026-10-02' },
] as ApiProjectMember[];

/** Each page rendered is a visit of its own, which is what the slug counts. */
let visits = 0;

function renderPage() {
  visits += 1;
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/app/projects/p1', key: `visit-${visits}` }]}>
      <Link to="/app/projects/p2">The other project</Link>
      <Routes>
        <Route path="/app/projects/:projectId" element={<ProjectDetails />} />
        <Route path="/app/browse-projects" element={<p>Browse projects page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProjectDetails', () => {
  beforeEach(() => {
    api.getProject.mockResolvedValue({ project });
    api.getProjectMembers.mockResolvedValue({ members });
    api.getProjectTAs.mockResolvedValue({ tas: [] });
    api.getMyJoinRequests.mockResolvedValue({ requests: [] });
  });

  it('names the class the project belongs to, not the selected one', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Alpha' })).toBeInTheDocument();
    expect(screen.getByText('CSE 115B')).toBeInTheDocument();
    expect(screen.queryByText('CSE 115C')).not.toBeInTheDocument();
  });

  it('shows no class name when the project class is not in your class list', async () => {
    api.getProject.mockResolvedValue({ project: { ...project, class_id: 'c9' } });
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Alpha' })).toBeInTheDocument();
    // The selected class (CSE 115C) is not the project's, so it must not stand in for it.
    expect(screen.queryByText('CSE 115C')).not.toBeInTheDocument();
    expect(screen.queryByText('CSE 115B')).not.toBeInTheDocument();
  });

  it('shows why a project outside your classes cannot be opened, and none of its team', async () => {
    // The members read may still answer (a backend that does not check it), but the page shows
    // nothing of a project whose own read was refused.
    api.getProject.mockRejectedValue(new Error('You do not have access to this class'));
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Unable to load project' })).toBeInTheDocument();
    expect(screen.getByText('You do not have access to this class')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Alpha' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ana|Ben/)).not.toBeInTheDocument();
  });

  it.each([
    [404, 'Project not found'],
    [422, [{ msg: 'Input should be a valid UUID' }]],
  ])('says the project is not here, with the slug, on a %i', async (status, detail) => {
    api.getProject.mockRejectedValue(new ApiError(status, detail, 'Request failed'));
    const { container } = renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'This project is not here' })).toBeInTheDocument();
    expect(screen.getByText('It may have been deleted, or the link may be wrong.')).toBeInTheDocument();
    expect(container.querySelector('.gt-slug')).not.toBeNull();
    expect(screen.queryByText('Unable to load project')).not.toBeInTheDocument();
  });

  it('keeps a refusal as it is: its reason, no slug and nothing to try again', async () => {
    api.getProject.mockRejectedValue(new ApiError(403, 'You do not have access to this class', 'Request failed'));
    const { container } = renderPage();

    expect(await screen.findByRole('heading', { name: 'Unable to load project' })).toBeInTheDocument();
    expect(screen.getByText('You do not have access to this class')).toBeInTheDocument();
    expect(container.querySelector('.gt-slug')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('offers Try again after a failed read, without the slug, and loads the project with it', async () => {
    api.getProject.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    const { container } = renderPage();

    expect(await screen.findByRole('heading', { name: 'Unable to load project' })).toBeInTheDocument();
    expect(container.querySelector('.gt-slug')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Alpha' })).toBeInTheDocument();
  });

  it('says a project deleted while it was open is not here, once a reload finds out', async () => {
    api.getProjectMembers.mockRejectedValueOnce(new Error('Request failed'));
    const user = userEvent.setup();
    renderPage();
    const alert = await screen.findByRole('alert');

    api.getProject.mockRejectedValue(new ApiError(404, 'Project not found', 'Request failed'));
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'This project is not here' })).toBeInTheDocument();
  });

  it('drops a refresh that ends once the page is on another project', async () => {
    api.getProjectMembers.mockRejectedValueOnce(new Error('Request failed'));
    const user = userEvent.setup();
    renderPage();
    const alert = await screen.findByRole('alert');

    let refuse: (error: Error) => void = () => {};
    api.getProject.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    api.getProject.mockResolvedValue({ project: { ...project, id: 'p2', name: 'Beta' } });
    await user.click(screen.getByRole('link', { name: 'The other project' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Beta' })).toBeInTheDocument();

    await act(async () => refuse(new ApiError(404, 'Project not found', 'Request failed')));
    expect(screen.getByRole('heading', { level: 1, name: 'Beta' })).toBeInTheDocument();
  });

  it('labels the team with the shared project role labels', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /2\/4 members/ }));
    const panel = screen.getByRole('dialog', { name: 'Team members' });
    expect(within(panel).getByText('Owner')).toBeInTheDocument();
    expect(within(panel).getByText('Scrum Master')).toBeInTheDocument();
  });

  it('says the members could not load, instead of showing an empty team, and loads them on Try again', async () => {
    api.getProjectMembers.mockRejectedValueOnce(new Error('Request failed'));
    const user = userEvent.setup();
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t load the team’s members');
    expect(screen.getByRole('heading', { level: 1, name: 'Alpha' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /members/ })).not.toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /2\/4 members/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says the TAs could not load, and still shows the team', async () => {
    api.getProjectTAs.mockRejectedValueOnce(new Error('Request failed'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the team’s TAs');
    expect(screen.getByRole('button', { name: /2\/4 members/ })).toBeInTheDocument();
  });

  it('keeps the project on screen and says it could not refresh, until Try again works', async () => {
    api.getProjectMembers.mockRejectedValueOnce(new Error('Request failed'));
    const user = userEvent.setup();
    renderPage();
    const tryAgain = async () =>
      user.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }));
    await screen.findByRole('alert');

    // The members answer this time; the project's own read fails.
    api.getProject.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await tryAgain();
    expect(await screen.findByText('Couldn’t refresh the project')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Alpha' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /2\/4 members/ })).toBeInTheDocument();
    expect(screen.queryByText('Unable to load project')).not.toBeInTheDocument();

    api.getProject.mockResolvedValue({ project: { ...project, name: 'Alpha Two' } });
    await tryAgain();
    expect(await screen.findByRole('heading', { level: 1, name: 'Alpha Two' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps a member on the page with the reason when leaving is refused, and leaves when it is not', async () => {
    api.getProject.mockResolvedValue({ project: { ...project, user_role: 'member' } });
    api.removeProjectMember.mockRejectedValueOnce(new Error('You cannot leave during a final review'));
    const user = userEvent.setup();
    renderPage();

    const leave = async () => {
      await user.click(await screen.findByRole('button', { name: /joined/i }));
      await user.click(screen.getByRole('menuitem', { name: 'Leave project' }));
    };
    await leave();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t leave the project');
    expect(alert).toHaveTextContent('You cannot leave during a final review');
    expect(api.removeProjectMember).toHaveBeenCalledWith('p1', 'viewer');
    expect(screen.queryByText('Browse projects page')).not.toBeInTheDocument();

    api.removeProjectMember.mockResolvedValueOnce({ message: 'Member removed' });
    await leave();
    expect(await screen.findByText('Browse projects page')).toBeInTheDocument();
  });
});
