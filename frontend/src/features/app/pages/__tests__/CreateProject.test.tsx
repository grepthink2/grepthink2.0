import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createProject, updateProject, upload, getProjectTemplate, ctx } = vi.hoisted(() => ({
  createProject: vi.fn(), updateProject: vi.fn(), upload: vi.fn(), getProjectTemplate: vi.fn(),
  ctx: { role: 'instructor', classId: 'c1' },
}));
vi.mock('@/lib/api', () => ({ api: { getProjects: vi.fn(async () => ({ projects: [] })), getClassProjects: vi.fn(async () => ({ projects: [] })), createProject, updateProject, getProjectTemplate } }));
vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    storage: { from: () => ({ upload, getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files.test/${path}` } }) }) },
  },
}));
vi.mock('@/lib/institutions', () => ({ useSchoolTimezone: () => undefined }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
// The class's instructor, unless a test says otherwise: no team membership to check first.
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: ctx.classId === 'c1' ? CLASSES.c1 : CLASSES.c2, classes: [] }),
  useClassRole: () => ctx.role,
  useSelectedClassRole: () => ctx.role,
}));

import CreateProject from '../CreateProject';
import { deferred } from '@/test/deferred';
import { GREPTHINKS } from './projectTemplate';

const CLASSES = vi.hoisted(() => ({ c1: { id: 'c1', name: 'CSE 115A' }, c2: { id: 'c2', name: 'CSE 115B' } }));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(ctx, { role: 'instructor', classId: 'c1' });
  getProjectTemplate.mockReset().mockResolvedValue({ template: GREPTHINKS });
  createProject.mockResolvedValue({ id: 'p1', name: 'Trailhead' });
});

const loaded = () => waitFor(() => expect(screen.queryByRole('status', { name: 'Loading the template' })).not.toBeInTheDocument());
const renderPage = async () => {
  const view = render(<MemoryRouter><CreateProject /></MemoryRouter>);
  await loaded();
  return view;
};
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
    await loaded();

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
    await loaded();
    await user.type(screen.getByPlaceholderText('Your Project Title Here'), 'Trailhead');
    await user.type(screen.getByPlaceholderText('How Many People?'), '4');
    fireEvent.change(picker(), { target: { files: [LOGO] } });
    await user.click(screen.getByRole('button', { name: 'Create Project' }));
  };

  it('shows the picked picture in the form and in the preview, until it is removed', async () => {
    const user = userEvent.setup();
    await renderPage();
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
    await renderPage();
    const opened = vi.spyOn(picker() as HTMLInputElement, 'click');
    await userEvent.click(screen.getByRole('button', { name: 'Upload logo' }));
    expect(opened).toHaveBeenCalledOnce();
  });

  it('refuses a file that is not an image', async () => {
    await renderPage();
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
    await renderPage();
    await preview();
    expect(screen.getByRole('heading', { level: 1, name: 'Project Title' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Request to Join|Add\/Drop Members|Edit Project/ })).not.toBeInTheDocument();
  });

  it('says there is no description while nothing is written', async () => {
    await renderPage();
    await preview();
    expect(screen.getByText('No description yet.')).toBeInTheDocument();
  });

  it('shows, and saves, only the sections that were written', async () => {
    createProject.mockResolvedValue({ id: 'p1', name: 'Trailhead' });
    const user = userEvent.setup();
    await renderPage();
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
    await renderPage();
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
    await renderPage();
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

describe('CreateProject — the description its class asks for', () => {
  const box = (name: string) => screen.getByRole('textbox', { name });
  const press = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole('button', { name }));
  const nameIt = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(box('Project title'), 'Trailhead');
    await user.type(box('Team size'), '4');
  };
  const sent = () => createProject.mock.lastCall![0].description;
  const OURS = {
    version: 2,
    title: 'Our projects',
    blocks: [
      { id: 't', kind: 'text', body_md: 'Write for a future teammate.' },
      { id: 's', kind: 'section', title: 'The product', intro_md: 'What and for whom.' },
      { id: 'who', kind: 'short_answer', question: 'Who is it for?', guidelines_md: 'One line.', placeholder: '', required: true },
      { id: 'more', kind: 'long_answer', question: 'Anything else?', guidelines_md: '', placeholder: '', required: false },
      {
        id: 'where', kind: 'choice', question: 'Where does it run?', guidelines_md: '', required: true, multiple: true,
        options: [{ id: 'w', label: 'Web' }, { id: 'm', label: 'Mobile' }],
      },
    ],
  };
  const MADE = '### The product\n\nWhat and for whom.\n\n#### Who is it for?\n\nSurfers\n\n#### Where does it run?\n\nWeb, Mobile';
  const ours = () => getProjectTemplate.mockResolvedValue({ template: OURS });

  it('asks GrepThink’s four prompts, each with a label, when the class has no template', async () => {
    await renderPage();
    expect(getProjectTemplate).toHaveBeenCalledExactlyOnceWith('c1');
    ['Problem Statement', 'Project Goals', 'Scope of Work', 'Tech Stack'].forEach((name) => expect(box(name)).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Project Overview' })).toBeInTheDocument();
  });

  it('asks the class’s published prompts', async () => {
    ours();
    await renderPage();
    expect(box('Who is it for?')).toBeRequired();
    expect(screen.getByText('One line.')).toBeInTheDocument();
    expect(screen.getByText('Write for a future teammate.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Mobile' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Tech Stack' })).not.toBeInTheDocument();
  });

  it('creates the project with the description the answers make', async () => {
    ours();
    const user = userEvent.setup();
    await renderPage();
    await nameIt(user);
    await user.type(box('Who is it for?'), 'Surfers');
    await user.click(screen.getByRole('checkbox', { name: 'Web' }));
    await user.click(screen.getByRole('checkbox', { name: 'Mobile' }));
    await press(user, 'Create Project');
    expect(sent()).toBe(MADE);
  });

  it('stops on a required prompt left empty, in both modes', async () => {
    ours();
    const user = userEvent.setup();
    await renderPage();
    await nameIt(user);
    await press(user, 'Create Project');
    expect(box('Who is it for?')).toHaveFocus();
    expect(box('Who is it for?')).toHaveAccessibleDescription(/Answer this prompt/);
    expect(screen.getAllByText('Answer this prompt')).toHaveLength(2);

    await user.type(box('Who is it for?'), 'Surfers');
    expect(screen.getAllByText('Answer this prompt')).toHaveLength(1);
    await press(user, 'Create Project');
    expect(screen.getByRole('checkbox', { name: 'Web' })).toHaveFocus();

    await press(user, 'Markdown');
    expect(screen.getByRole('alert')).toHaveTextContent('“#### Where does it run?” (any of: Web, Mobile)');
    await press(user, 'Create Project');
    expect(markdown()).toHaveFocus();
    expect(createProject).not.toHaveBeenCalled();

    fireEvent.change(markdown(), { target: { value: MADE } });
    await press(user, 'Create Project');
    expect(sent()).toBe(MADE);
  });

  it('leaves Live Preview to show the prompt it stopped on', async () => {
    ours();
    const user = userEvent.setup();
    await renderPage();
    await nameIt(user);
    await press(user, 'Toggle preview');
    await press(user, 'Create Project');
    expect(await screen.findByRole('textbox', { name: 'Who is it for?' })).toHaveFocus();
  });

  it('takes focus to the prompt it stopped on once, not each time Live Preview closes', async () => {
    ours();
    const user = userEvent.setup();
    await renderPage();
    await nameIt(user);
    await press(user, 'Create Project');
    expect(box('Who is it for?')).toHaveFocus();
    await press(user, 'Toggle preview');
    await press(user, 'Toggle preview');
    expect(box('Who is it for?')).not.toHaveFocus();
    await press(user, 'Create Project');
    expect(box('Who is it for?')).toHaveFocus();
  });

  it('marks nothing in a class where Create Project was not pressed', async () => {
    ours();
    const user = userEvent.setup();
    const { rerender } = await renderPage();
    await nameIt(user);
    await press(user, 'Create Project');
    expect(screen.getAllByText('Answer this prompt')).toHaveLength(2);
    ctx.classId = 'c2';
    rerender(<MemoryRouter><CreateProject /></MemoryRouter>);
    await loaded();
    expect(box('Who is it for?')).toBeInTheDocument();
    expect(screen.queryByText('Answer this prompt')).not.toBeInTheDocument();
  });

  it('creates from Markdown nobody edited when its answers are all there', async () => {
    const goals = (id: string, required: boolean) =>
      ({ id, kind: 'long_answer', question: 'Goals', guidelines_md: '', placeholder: id, required });
    getProjectTemplate.mockResolvedValue({ template: { version: 1, title: 'x', blocks: [goals('first', false), goals('second', true)] } });
    const user = userEvent.setup();
    await renderPage();
    await nameIt(user);
    await user.type(screen.getByPlaceholderText('second'), 'A map');
    await press(user, 'Markdown');
    await press(user, 'Create Project');
    expect(sent()).toBe('#### Goals\n\nA map');
  });

  it('cuts no text, however long', async () => {
    await renderPage();
    expect(problem()).not.toHaveAttribute('maxlength');
    expect(box('Tech Stack')).not.toHaveAttribute('maxlength');
  });

  it('switching to Markdown and back keeps every answer', async () => {
    ours();
    const user = userEvent.setup();
    await renderPage();
    await user.type(box('Who is it for?'), 'Surfers');
    await user.click(screen.getByRole('checkbox', { name: 'Mobile' }));
    await press(user, 'Markdown');
    expect(markdown()).toHaveValue(MADE.replace('Web, ', ''));
    await press(user, 'Template');
    expect(box('Who is it for?')).toHaveValue('Surfers');
    expect(screen.getByRole('checkbox', { name: 'Mobile' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Web' })).not.toBeChecked();
  });

  it('warns before going back to Template when the text no longer fits', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.type(problem(), 'Tides');
    await press(user, 'Markdown');
    const text = (markdown() as HTMLTextAreaElement).value;
    fireEvent.change(markdown(), { target: { value: `Hello\n\n${text}` } });
    await press(user, 'Template');
    expect(screen.getByRole('alertdialog', { name: 'Switch to Template?' })).toBeInTheDocument();
    await press(user, 'Switch to template');
    expect(problem()).toHaveValue('Tides');
  });

  it('warns about an answer with a heading of its own, and going on keeps it whole', async () => {
    const user = userEvent.setup();
    await renderPage();
    const own = 'Tides\n\n#### Project Goals\n\nis not a prompt here';
    fireEvent.change(problem(), { target: { value: own } });
    fireEvent.change(box('Project Goals'), { target: { value: 'A map' } });
    await press(user, 'Markdown');
    await press(user, 'Template');
    await press(user, 'Switch to template');
    expect(problem()).toHaveValue(own);
    expect(box('Project Goals')).toHaveValue('A map');
  });

  it('reads a description from before templates, and shows no token', async () => {
    const user = userEvent.setup();
    await renderPage();
    await press(user, 'Markdown');
    const [overview] = GREPTHINKS.blocks as { intro_md: string }[];
    fireEvent.change(markdown(), {
      target: { value: `### Project Overview\n\n${overview.intro_md}\n\n#### Problem Statement\n\nTides\n\n\n#### Project Goals\n\n{{project_goals}}\n\n\n#### Scope of Work\n\nA map\n\n\n#### Tech Stack\n\n{{tech_stack}}\n` },
    });
    await press(user, 'Template');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(problem()).toHaveValue('Tides');
    expect(box('Project Goals')).toHaveValue('');
    expect(box('Scope of Work')).toHaveValue('A map');
    expect(box('Tech Stack')).toHaveValue('');
  });

  it('waits for the template before it can create, without a skeleton in the way of Markdown', async () => {
    const reading = deferred<{ template: typeof GREPTHINKS }>();
    getProjectTemplate.mockReturnValue(reading.promise);
    const user = userEvent.setup();
    render(<MemoryRouter><CreateProject /></MemoryRouter>);
    expect(screen.getByRole('status', { name: 'Loading the template' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create Project' })).toBeDisabled();
    await press(user, 'Markdown');
    fireEvent.change(markdown(), { target: { value: 'Ours' } });
    expect(screen.getByRole('button', { name: 'Template' })).toBeDisabled();
    reading.resolve({ template: GREPTHINKS });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create Project' })).toBeEnabled());
    expect(markdown()).toHaveValue('Ours');
  });

  it('falls back to Markdown, with a retry, when the template does not load', async () => {
    getProjectTemplate.mockRejectedValueOnce(new Error('down'));
    const user = userEvent.setup();
    await renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('The template did not load. You can still write the description in Markdown.');
    expect(screen.getByRole('button', { name: 'Template' })).toBeDisabled();
    await nameIt(user);
    fireEvent.change(markdown(), { target: { value: 'Our own words' } });
    await press(user, 'Create Project');
    expect(sent()).toBe('Our own words');
    await press(user, 'Try again');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Template' })).toBeEnabled());
    expect(markdown()).toHaveValue('Our own words');
  });

  it('opens the prompts once a retry brings them, when nothing was written', async () => {
    getProjectTemplate.mockRejectedValueOnce(new Error('down'));
    const user = userEvent.setup();
    await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('textbox', { name: 'Problem Statement' })).toBeInTheDocument();
  });

  it('is not read again while someone types, so a new version leaves their prompts alone', async () => {
    const user = userEvent.setup();
    const { rerender } = await renderPage();
    ours();
    await user.type(problem(), 'Tides');
    rerender(<MemoryRouter><CreateProject /></MemoryRouter>);
    expect(problem()).toHaveValue('Tides');
    expect(getProjectTemplate).toHaveBeenCalledTimes(1);
  });

  it('keeps what was typed when another class is picked: in its prompts, or whole as Markdown', async () => {
    const user = userEvent.setup();
    const { rerender } = await renderPage();
    const pick = async (classId: string) => {
      ctx.classId = classId;
      rerender(<MemoryRouter><CreateProject /></MemoryRouter>);
      await loaded();
    };
    await user.type(problem(), 'Tides');
    await pick('c2');
    expect(problem()).toHaveValue('Tides');
    ctx.classId = 'c1';
    ours();
    await pick('c1');
    expect(getProjectTemplate).toHaveBeenCalledTimes(2);
    expect(problem()).toHaveValue('Tides');
  });

  it('says so when the class picked has other prompts', async () => {
    const user = userEvent.setup();
    const { rerender } = await renderPage();
    await user.type(problem(), 'Tides');
    ours();
    ctx.classId = 'c2';
    rerender(<MemoryRouter><CreateProject /></MemoryRouter>);
    expect(await screen.findByText('This class has other prompts. What you wrote is here as Markdown.')).toBeInTheDocument();
    expect((markdown() as HTMLTextAreaElement).value).toContain('#### Problem Statement\n\nTides');
  });

  it('shows "Edit template" to the instructor only', async () => {
    const { unmount } = await renderPage();
    expect(screen.getByRole('link', { name: /^Edit template/ })).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: /^Edit template/ })).toHaveAttribute('href', '/app/forms/project');
    unmount();
    for (const role of ['student', 'ta']) {
      ctx.role = role;
      const view = await renderPage();
      expect(screen.queryByRole('link', { name: /^Edit template/ })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('the preview of the page shows the description the answers make', async () => {
    ours();
    const user = userEvent.setup();
    await renderPage();
    await user.type(box('Who is it for?'), 'Surfers');
    await press(user, 'Toggle preview');
    expect(screen.getByRole('heading', { name: 'The product' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Who is it for?' })).toBeInTheDocument();
    expect(screen.getByText('Surfers')).toBeInTheDocument();
    expect(screen.queryByText('Write for a future teammate.')).not.toBeInTheDocument();
  });
});
