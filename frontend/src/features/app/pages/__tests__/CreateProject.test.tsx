import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createProject, updateProject, upload } = vi.hoisted(() => ({
  createProject: vi.fn(), updateProject: vi.fn(), upload: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api: { getProjects: vi.fn(), getClassProjects: vi.fn(), createProject, updateProject } }));
vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    storage: { from: () => ({ upload, getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files.test/${path}` } }) }) },
  },
}));
vi.mock('@/lib/institutions', () => ({ useSchoolTimezone: () => undefined }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
// The class's instructor: no team membership to check first.
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: { id: 'c1', name: 'CSE 115A' }, classes: [] }),
  useClassRole: () => 'instructor',
  useSelectedClassRole: () => 'instructor',
}));

import CreateProject from '../CreateProject';

const renderPage = () => render(<MemoryRouter><CreateProject /></MemoryRouter>);
const problem = () => screen.getByPlaceholderText('What problem are you solving?');
const markdown = () => screen.getByPlaceholderText(/Enter your project description in Markdown/);

function OpenedProject() {
  const { projectId } = useParams();
  return <p>Opened project {projectId}</p>;
}

describe('CreateProject — creating the project', () => {
  it('opens the project the API answers with', async () => {
    createProject.mockResolvedValue({
      id: 'p1',
      class_id: 'c1',
      name: 'Trailhead',
      created_by: 'u1',
      created_at: '2026-10-23T12:00:00Z',
      team_size: 4,
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/app/create-project']}>
        <Routes>
          <Route path="/app/create-project" element={<CreateProject />} />
          <Route path="/app/projects/:projectId" element={<OpenedProject />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByPlaceholderText('Your Project Title Here'), 'Trailhead');
    await user.type(screen.getByPlaceholderText('How Many People?'), '4');
    await user.click(screen.getByRole('button', { name: 'Create Project' }));

    expect(await screen.findByText('Opened project p1')).toBeInTheDocument();
    expect(createProject).toHaveBeenCalledWith(
      expect.objectContaining({ class_id: 'c1', name: 'Trailhead', team_size: 4 }),
    );
  });
});

describe('CreateProject — Looking for', () => {
  it('previews and sends the chosen roles, a label of your own among them', async () => {
    createProject.mockResolvedValue({ id: 'p1', name: 'Trailhead' });
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByPlaceholderText('Your Project Title Here'), 'Trailhead');
    await user.type(screen.getByPlaceholderText('How Many People?'), '4');
    await user.click(screen.getByRole('button', { name: 'QA / Testing' }));
    await user.type(screen.getByRole('textbox', { name: 'Add your own' }), 'Biologist{Enter}');

    await user.click(screen.getByRole('button', { name: 'Toggle preview' }));
    const needed = within(screen.getByRole('region', { name: 'Roles needed' }));
    expect(needed.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['QA / Testing', 'Biologist']);

    await user.click(screen.getByRole('button', { name: 'Create Project' }));
    expect(createProject).toHaveBeenLastCalledWith(expect.objectContaining({ looking_for_roles: ['qa', 'Biologist'] }));
  });
});

describe('CreateProject — the logo', () => {
  const LOGO = new File(['x'], 'logo.png', { type: 'image/png' });
  const picker = () => screen.getByLabelText('Project logo');
  const shown = () => document.querySelector('img.gt-avatar');

  beforeEach(() => {
    vi.clearAllMocks();
    createProject.mockResolvedValue({ id: 'p1', name: 'Trailhead' });
    updateProject.mockResolvedValue({});
    upload.mockResolvedValue({ error: null });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:logo');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  const createWithLogo = async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/app/create-project']}>
        <Routes>
          <Route path="/app/create-project" element={<CreateProject />} />
          <Route path="/app/projects/:projectId" element={<OpenedProject />} />
        </Routes>
      </MemoryRouter>,
    );
    await user.type(screen.getByPlaceholderText('Your Project Title Here'), 'Trailhead');
    await user.type(screen.getByPlaceholderText('How Many People?'), '4');
    fireEvent.change(picker(), { target: { files: [LOGO] } });
    await user.click(screen.getByRole('button', { name: 'Create Project' }));
  };

  it('shows the picked picture in the form and in the preview, until it is removed', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(picker(), { target: { files: [LOGO] } });
    expect(shown()).toHaveAttribute('src', 'blob:logo');

    const toggle = screen.getByRole('button', { name: 'Toggle preview' });
    await user.click(toggle);
    expect(document.querySelector('.project-view img.gt-avatar')).toHaveAttribute('src', 'blob:logo');
    await user.click(toggle);

    await user.click(screen.getByRole('button', { name: 'Remove logo' }));
    expect(shown()).toBeNull();
    expect(screen.getByRole('button', { name: 'Upload logo' })).toHaveFocus();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:logo');
  });

  it('opens the file picker from its button', async () => {
    renderPage();
    const opened = vi.spyOn(picker() as HTMLInputElement, 'click');
    await userEvent.click(screen.getByRole('button', { name: 'Upload logo' }));
    expect(opened).toHaveBeenCalledOnce();
  });

  it('refuses a file that is not an image', () => {
    renderPage();
    fireEvent.change(picker(), { target: { files: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })] } });
    expect(screen.getByRole('button', { name: 'Upload logo' })).toHaveAccessibleDescription('Please upload an image file');
    expect(shown()).toBeNull();
  });

  it('saves the logo on the project it created, then opens it', async () => {
    await createWithLogo();
    expect(await screen.findByText('Opened project p1')).toBeInTheDocument();
    expect(upload).toHaveBeenCalledWith('p1/logo.png', LOGO, { upsert: true, contentType: 'image/png' });
    expect(updateProject).toHaveBeenCalledWith('p1', { image_url: 'https://files.test/p1/logo.png' });
  });

  it('says so when only the logo failed, and does not offer to create the project again', async () => {
    upload.mockResolvedValue({ error: new Error('too large') });
    await createWithLogo();
    expect(await screen.findByRole('alert')).toHaveTextContent('Trailhead was created, but its logo couldn’t be saved.');
    expect(screen.getByRole('link', { name: 'Go to your project' })).toHaveAttribute('href', '/app/projects/p1');
    expect(screen.getByRole('button', { name: 'Create Project' })).toBeDisabled();
    expect(updateProject).not.toHaveBeenCalled();
  });
});

describe('CreateProject — Live Preview', () => {
  const preview = () => userEvent.click(screen.getByRole('button', { name: 'Toggle preview' }));

  it('has no buttons to join or manage a project that does not exist yet', async () => {
    renderPage();
    await preview();
    expect(screen.getByRole('heading', { level: 1, name: 'Project Title' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Request to Join|Add\/Drop Members|Edit Project/ })).not.toBeInTheDocument();
  });

  it('says there is no description while nothing is written', async () => {
    renderPage();
    await preview();
    expect(screen.getByText('No description yet.')).toBeInTheDocument();
  });

  it('shows, and saves, only the sections that were written', async () => {
    createProject.mockResolvedValue({ id: 'p1', name: 'Trailhead' });
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByPlaceholderText('Your Project Title Here'), 'Trailhead');
    await user.type(screen.getByPlaceholderText('How Many People?'), '4');
    await user.type(problem(), 'Bikes are hard to find');
    await preview();
    expect(await screen.findByText('Bikes are hard to find')).toBeInTheDocument();
    expect(screen.queryByText('Project Goals')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('{{');

    await user.click(screen.getByRole('button', { name: 'Create Project' }));
    const { description } = createProject.mock.lastCall![0];
    expect(description).toContain('#### Problem Statement\n\nBikes are hard to find');
    expect(description).not.toMatch(/\{\{|Project Goals|Scope of Work|Tech Stack/);
  });
});

describe('CreateProject — its two confirmations', () => {
  it('asks before clearing the description, and Clear empties it', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(problem(), 'Bikes are hard to find');
    await user.click(screen.getByRole('button', { name: 'Clear project description' }));

    const question = screen.getByRole('alertdialog', { name: 'Clear project description?' });
    expect(within(question).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(problem()).toHaveValue('Bikes are hard to find');

    await user.click(screen.getByRole('button', { name: 'Clear project description' }));
    const clear = screen.getByRole('button', { name: 'Clear' });
    expect(clear).toHaveClass('gt-button--danger');
    await user.click(clear);
    expect(problem()).toHaveValue('');
  });

  it('asks before switching custom markdown back to the template: Stay is focused and keeps it, Switch to template drops it', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: 'Markdown' }));
    fireEvent.change(markdown(), { target: { value: '# Overview\n\nOur own words.' } });
    await user.click(screen.getByRole('button', { name: 'Template' }));

    const question = screen.getByRole('alertdialog', { name: 'Switch to Template?' });
    const stay = within(question).getByRole('button', { name: 'Stay' });
    expect(stay).toHaveFocus();
    await user.click(stay);
    expect(markdown()).toHaveValue('# Overview\n\nOur own words.');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Template' }));
    const switchButton = screen.getByRole('button', { name: 'Switch to template' });
    expect(switchButton).toHaveClass('gt-button--danger');
    await user.click(switchButton);
    expect(problem()).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Enter your project description in Markdown/)).not.toBeInTheDocument();
  });
});
