import { createContext, useContext, useState, type ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { api, type ApiAssignmentDetail, type ApiForm, type ApiFormStart, type ClassRole } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import ClassRouteGuard from '@features/app/components/Layout/ClassRouteGuard';
import { deferred } from '@/test/deferred';
import { Where } from '@/test/Where';
import { checkin, q } from '../../model/__tests__/sample';
import type { Block } from '../../model/types';
import FormBuilderPage from '../FormBuilderPage';

const ctx = vi.hoisted(() => ({ role: 'instructor' as ClassRole }));
const CLASSES = { k: { id: 'k', name: 'CSE 115B', term: 'Winter', institution_id: 'i' }, z: { id: 'z', name: 'CSE 115C', term: 'Spring', institution_id: 'i' } };
vi.mock('@/lib/classContext', () => ({
  useClass: () => useContext(Picked),
  useSelectedClassRole: () => ctx.role,
}));
vi.mock('@/lib/institutions', () => ({ useSchoolTimezone: () => 'Etc/GMT+8' }));
vi.mock('@/lib/api', () => ({
  api: {
    getClassForms: vi.fn(), getFormStarts: vi.fn(), createForm: vi.fn(), getForm: vi.fn(), saveFormDraft: vi.fn(), publishForm: vi.fn(),
    discardFormChanges: vi.fn(), patchForm: vi.fn(), getAssignment: vi.fn(), updateAssignment: vi.fn(), getClassProjectsOverview: vi.fn(),
    getEvidence: vi.fn(),
  },
}));
const mocked = vi.mocked(api);

const A = q({ id: 'a', question: 'Scope', answered_by: ['review_ta'] });
const B = q({ id: 'b', question: 'Demo', answered_by: ['review_ta'] });
const EMPTY = q({ id: 'e', question: '', answered_by: ['review_ta'] });
const form = (rest: Partial<ApiForm> = {}): ApiForm => ({
  id: 'f', class_id: 'k', use: 'final_review', assignment_id: null, title: 'Final review form', started_from: 'blank', filled_in_by: null,
  team_page_on: true, status: 'draft', version: null, published_at: null, rev: 1, saved_at: '2027-03-08T18:00:00Z', blocks: [A, B],
  published_blocks: null, answers: { answered: 0, total: 2, unit: 'teams' }, answers_by_block: {}, ...rest,
} as ApiForm);
const OUT: Partial<ApiForm> = { status: 'published', version: 1, published_at: '2027-03-08T18:00:00Z', published_blocks: [A, B] };
const ASSIGNMENT = {
  id: 'as', Title: 'Check-in', status: 'draft', class_id: 'k', open_date: '2027-03-01', close_date: '2027-03-08', due_at: '2027-03-09T08:00:00Z', teams: [],
} as ApiAssignmentDetail;
const START: ApiFormStart = {
  id: 'worksheet', from: 'grepthink', title: 'Final review worksheet', about: null, class_label: null, sections: 1, questions: 2, section_names: ['Scope'],
};

/** The server has this form, and answers each write with what it would. */
function serve(first: ApiForm) {
  let now = first;
  mocked.getClassForms.mockResolvedValue({ forms: [{ ...first }] } as never);
  mocked.getForm.mockImplementation(async () => now);
  mocked.saveFormDraft.mockImplementation(async (_id, body) => {
    now = { ...now, ...body, blocks: body.blocks as Block[], rev: body.rev + 1 } as ApiForm;
    return { rev: now.rev, saved_at: '2027-03-09T18:00:00Z' };
  });
  mocked.publishForm.mockImplementation(async () => (now = { ...now, ...OUT, published_blocks: now.blocks, rev: now.rev + 1 }));
  mocked.discardFormChanges.mockImplementation(async () => (now = { ...now, blocks: now.published_blocks ?? [], rev: now.rev + 1 }));
}

type PickedClass = { selectedClass: { id: string }; setSelectedClass: (c: { id: string }) => void };
const Picked = createContext<PickedClass>({ selectedClass: CLASSES.k, setSelectedClass: () => {} });
/** The shell's class switcher, which changes no address. */
function Shell({ children }: { children: ReactNode }) {
  const [selectedClass, setSelectedClass] = useState<{ id: string }>(CLASSES.k);
  return (
    <Picked value={{ selectedClass, setSelectedClass }}>
      {children}
      <button type="button" onClick={() => setSelectedClass(CLASSES.z)}>Pick 115C</button>
      <output data-testid="picked">{selectedClass.id}</output>
    </Picked>
  );
}

function open(path = '/app/forms/review') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Shell>
        <ClassRouteGuard>
          <Routes>
            <Route path="/app/forms/review" element={<FormBuilderPage />} />
            <Route path="/app/forms/project" element={<FormBuilderPage use="project_description" />} />
            <Route path="/app/forms/assignment/:assignmentId" element={<FormBuilderPage use="assignment" />} />
            <Route path="*" element={null} />
          </Routes>
        </ClassRouteGuard>
      </Shell>
      <Link to="/app/home">Home</Link>
      <Where />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
type User = ReturnType<typeof open>;
const at = () => screen.getByTestId('where').textContent;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const ready = () => screen.findByRole('button', { name: 'Edit Scope' });
const confirm = async (user: User, name: string) => user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name }));
/** Writes the question of the block that is open, or opens it first. */
async function ask(user: User, name: string, question: string) {
  await user.click(button(`Edit ${name}`));
  await user.type(screen.getByRole('textbox', { name: 'Question' }), question);
  await user.click(button('Done'));
}

beforeEach(() => {
  ctx.role = 'instructor';
  Object.values(mocked).forEach((fn) => vi.mocked(fn as () => unknown).mockReset());
  mocked.getClassProjectsOverview.mockResolvedValue({ projects: [], students: [] });
  mocked.getEvidence.mockResolvedValue({ evidence: {} });
  mocked.getFormStarts.mockResolvedValue({ starts: [START] });
  mocked.getAssignment.mockResolvedValue(ASSIGNMENT);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

describe('opening it', () => {
  it('shows where a form can start while the class has none, and the editor once one is picked', async () => {
    serve(form());
    mocked.getClassForms.mockResolvedValue({ forms: [] });
    mocked.createForm.mockResolvedValue(form());
    const user = open();
    await user.click(await screen.findByRole('button', { name: /Final review worksheet/ }));
    await ready();
    expect(mocked.getFormStarts).toHaveBeenCalledWith('k', 'final_review');
    expect(mocked.createForm).toHaveBeenCalledWith('k', expect.objectContaining({ use: 'final_review', start: { from: 'template', id: 'worksheet' } }));
  });

  it('opens the form another tab made first', async () => {
    serve(form());
    mocked.getClassForms.mockResolvedValueOnce({ forms: [] });
    mocked.createForm.mockRejectedValue(new ApiError(409, 'This class has a review form already', ''));
    const user = open();
    await user.click(await screen.findByRole('button', { name: /Final review worksheet/ }));
    await ready();
  });

  it('says why a form could not be made', async () => {
    mocked.getClassForms.mockResolvedValue({ forms: [] });
    mocked.createForm.mockRejectedValue(new ApiError(500, 'Try again in a moment', ''));
    const user = open();
    await user.click(await screen.findByRole('button', { name: /Final review worksheet/ }));
    expect(await screen.findByText('Try again in a moment')).toBeInTheDocument();
  });

  it('opens the class’s form at once, and asks for no starts', async () => {
    serve(form());
    open();
    await ready();
    expect(screen.getByText('CSE 115B · Winter')).toBeInTheDocument();
    expect(mocked.getFormStarts).not.toHaveBeenCalled();
  });

  it('finds an assignment’s form by the assignment', async () => {
    serve(form({ use: 'assignment', assignment_id: 'as', filled_in_by: 'each_student', title: 'Check-in' }));
    mocked.getClassForms.mockResolvedValue({ forms: [form({ id: 'review' }), form({ id: 'f', use: 'assignment', assignment_id: 'as' })] } as never);
    open('/app/forms/assignment/as');
    await ready();
    expect(mocked.getForm).toHaveBeenCalledWith('f');
    expect(screen.getByText(/^Opens Mar 1, 2027|^Opens Feb 28, 2027/)).toBeInTheDocument();
  });

  it('does not open the assignment of another class', async () => {
    mocked.getClassForms.mockResolvedValue({ forms: [] });
    mocked.getAssignment.mockResolvedValue({ ...ASSIGNMENT, class_id: 'other' });
    open('/app/forms/assignment/as');
    expect(await screen.findByText('This assignment is in another of your classes.')).toBeInTheDocument();
  });

  it('says when it could not be loaded, and tries again', async () => {
    serve(form());
    mocked.getClassForms.mockRejectedValueOnce(new ApiError(500, 'The database is busy', ''));
    const user = open();
    expect(await screen.findByText('The database is busy')).toBeInTheDocument();
    mocked.getForm.mockRejectedValueOnce(new ApiError(500, 'The form is busy', ''));
    await user.click(button(/try again|retry/i));
    expect(await screen.findByText('The form is busy')).toBeInTheDocument();
    await user.click(button(/try again|retry/i));
    await ready();
  });

  it.each([
    ['ta', '/app/forms/review', '/app/ta-meetings'],
    ['student', '/app/forms/review', '/app/my-project'],
    ['ta', '/app/forms/project', '/app/ta-meetings'],
    ['student', '/app/forms/project', '/app/my-project'],
    ['ta', '/app/forms/assignment/as', '/app/ta-meetings'],
    ['student', '/app/forms/assignment/as', '/app/my-project'],
  ] as const)('sends a %s at %s away before anything is asked for', (role, path, landing) => {
    ctx.role = role;
    open(path);
    expect(at()).toBe(landing);
    Object.values(mocked).forEach((fn) => expect(fn).not.toHaveBeenCalled());
  });
});

describe('the description template', () => {
  const P = q({ id: 'a', question: 'Scope' });
  const template = (rest: Partial<ApiForm> = {}) => form({
    use: 'project_description', title: 'Project description', blocks: [P], answers: { answered: 0, total: 0, unit: 'projects' }, ...rest,
  });
  const FROM: ApiFormStart = { ...START, id: 'project_description', title: 'Project description', questions: 4 };

  it('starts from GrepThink’s', async () => {
    serve(template());
    mocked.getClassForms.mockResolvedValue({ forms: [form()] } as never);
    mocked.getFormStarts.mockResolvedValue({ starts: [FROM] });
    mocked.createForm.mockResolvedValue(template());
    const user = open('/app/forms/project');
    expect(await screen.findByRole('heading', { name: 'Start the description template' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Project description' }));
    await ready();
    expect(mocked.getFormStarts).toHaveBeenCalledWith('k', 'project_description');
    expect(mocked.createForm).toHaveBeenCalledWith('k', {
      use: 'project_description', start: { from: 'template', id: 'project_description' }, title: 'Project description',
    });
  });

  it('opens beside the class’s review form, with no team and no scores, and asks for no team', async () => {
    serve(template());
    mocked.getClassForms.mockResolvedValue({ forms: [form({ id: 'review' }), template()] } as never);
    open('/app/forms/project');
    await ready();
    expect(mocked.getForm).toHaveBeenCalledWith('f');
    expect(mocked.getClassProjectsOverview).not.toHaveBeenCalled();
    expect(screen.queryByText('Shown with')).not.toBeInTheDocument();
    expect(screen.queryByText('Same in every class')).not.toBeInTheDocument();
    expect(screen.getByText('1 prompt')).toBeInTheDocument();
  });

  it('is published, and says what that does', async () => {
    serve(template());
    const user = open('/app/forms/project');
    await ready();
    expect(screen.getByText('Only you can see it.')).toBeInTheDocument();
    await user.click(button('Publish'));
    expect(await screen.findByRole('alertdialog', { name: 'Publish “Project description”?' })).toHaveTextContent(
      'From now on, new projects in this class are described with this template. Projects that exist keep their description.',
    );
    await confirm(user, 'Publish');
    expect(await screen.findByText('Create Project asks its prompts.')).toBeInTheDocument();
  });
});

describe('the team it is shown with', () => {
  const REPOS: Block = { id: 'r', kind: 'evidence', source: 'repositories' };
  beforeEach(() => mocked.getClassProjectsOverview.mockResolvedValue({
    projects: [{ id: 'p1', name: 'Driftwood' }, { id: 'p2', name: 'Tidepool' }],
    students: [{ id: 's1', first_name: 'Rhea', project_id: 'p1' }, { id: 's2', first_name: 'Jonah', project_id: 'p2' }],
  } as never));

  it('brings its evidence, asked again when the team changes, in the editor and the preview', async () => {
    mocked.getEvidence.mockImplementation(async (id) => ({
      evidence: { repositories: { state: 'data', repos: [{ repo_url: `https://github.com/${id}`, provider: 'github' }] } },
    }));
    serve(form({ blocks: [A, REPOS] }));
    const user = open();
    expect(await screen.findByText('github.com/p1')).toBeInTheDocument();
    await user.click(button('Shown with Driftwood'));
    await user.click(await screen.findByRole('button', { name: /^Team shown in the form/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Tidepool' }));
    expect(await screen.findByText('github.com/p2')).toBeInTheDocument();
    expect(mocked.getEvidence.mock.calls).toEqual([['p1', ['repositories']], ['p2', ['repositories']]]);
    await user.click(screen.getByRole('radio', { name: 'Preview' }));
    expect(await screen.findByText('github.com/p2')).toBeInTheDocument();
  });

  it('is asked for nothing by an assignment’s form', async () => {
    serve(form({ use: 'assignment', assignment_id: 'as', blocks: [A, REPOS] }));
    open('/app/forms/assignment/as');
    await ready();
    expect(await screen.findByText(/on Driftwood$/)).toBeInTheDocument();
    expect(mocked.getEvidence).not.toHaveBeenCalled();
  });
});

describe('publishing', () => {
  it('saves what waits, publishes it, and says so', async () => {
    serve(form());
    const user = open();
    await ready();
    await ask(user, 'Scope', '!');
    await user.click(button('Publish'));
    await confirm(user, 'Publish');
    expect(await screen.findByText('Your staff are using it.')).toBeInTheDocument();
    expect(mocked.saveFormDraft.mock.calls[0][1].blocks[0]).toMatchObject({ question: 'Scope!' });
    expect(mocked.saveFormDraft.mock.invocationCallOrder[0]).toBeLessThan(mocked.publishForm.mock.invocationCallOrder[0]);
    expect(button('Publish')).toBeDisabled();
    await waitFor(() => expect(screen.getByRole('heading', { name: /^Final review form/ })).toHaveFocus());
  });

  it('with errors opens the first block with one, and counts them', async () => {
    serve(form({ blocks: [A, EMPTY, { ...EMPTY, id: 'e2' }] }));
    const user = open();
    await ready();
    await user.click(button('Publish'));
    expect(await screen.findByText('2 blocks to fix before publishing')).toBeInTheDocument();
    const question = screen.getByRole('textbox', { name: 'Question' });
    expect(question).toHaveFocus();
    await user.type(question, 'Risks');
    expect(screen.getByText('1 block to fix before publishing')).toBeInTheDocument();
    await user.click(button('Go to the first'));
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('');
    expect(mocked.publishForm).not.toHaveBeenCalled();
  });

  it('with no question says to add one', async () => {
    serve(form({ blocks: [] }));
    const user = open();
    await screen.findByText(/This form is empty/);
    await user.click(button('Publish'));
    expect(await screen.findByText('Add at least one question before publishing')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('goes to the block the server refuses', async () => {
    serve(form());
    mocked.publishForm.mockRejectedValue(new ApiError(422, [{ block_id: 'b', field: 'question', message: 'Write it another way' }], 'Not ready'));
    const user = open();
    await ready();
    await user.click(button('Publish'));
    await confirm(user, 'Publish');
    expect(await screen.findByText('Write it another way.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('Demo');
  });

  it('publishes an assignment’s form, then the assignment, and tries the second alone again', async () => {
    serve(form({ use: 'assignment', assignment_id: 'as', filled_in_by: 'each_student', answers: { answered: 0, total: 9, unit: 'students' } }));
    mocked.updateAssignment.mockRejectedValueOnce(new ApiError(500, 'The database is busy', '')).mockResolvedValue({} as never);
    const user = open('/app/forms/assignment/as');
    await ready();
    await user.click(button('Publish'));
    await confirm(user, 'Publish');
    expect(await screen.findByText('The form is published. The assignment is not: try again.')).toBeInTheDocument();
    await user.click(button('Try again'));
    expect(await screen.findByText('Students have it while the assignment is open.')).toBeInTheDocument();
    expect(mocked.publishForm).toHaveBeenCalledOnce();
    expect(mocked.updateAssignment.mock.calls).toEqual([['as', { status: 'publish' }], ['as', { status: 'publish' }]]);
  });

  it('publishes only the assignment, when its form is out already', async () => {
    serve(form({ use: 'assignment', assignment_id: 'as', filled_in_by: 'team', ...OUT }));
    mocked.updateAssignment.mockResolvedValue({} as never);
    const user = open('/app/forms/assignment/as');
    await ready();
    await user.click(button('Publish'));
    await confirm(user, 'Publish');
    expect(await screen.findByText('Students have it while the assignment is open.')).toBeInTheDocument();
    expect(mocked.publishForm).not.toHaveBeenCalled();
  });
});

describe('a published form', () => {
  it('says what changed, and goes back to what is published', async () => {
    serve(form(OUT));
    const user = open();
    await ready();
    expect(screen.getByText('Your staff are using it.')).toBeInTheDocument();
    await ask(user, 'Scope', '!');
    expect(screen.getByText('1 block reworded.')).toBeInTheDocument();
    await user.click(button('Discard changes'));
    await confirm(user, 'Discard');
    expect(await screen.findByText('Back to the published form')).toBeInTheDocument();
    await ready();
    expect(mocked.discardFormChanges).toHaveBeenCalledOnce();
  });

  it('asks before a question with answers goes, and leaves a line to put it back', async () => {
    serve(form({ ...OUT, answers_by_block: { b: 3 } }));
    const user = open();
    await ready();
    await user.click(button('Edit Demo'));
    await user.click(button('Delete Demo'));
    await confirm(user, 'Remove');
    expect(screen.getByText(/3 teams answered it: their answers are kept/)).toBeInTheDocument();
    await waitFor(() => expect(button('Put back Demo')).toHaveFocus());
    await user.click(button('Put back Demo'));
    expect(button('Edit Demo')).toBeInTheDocument();
  });

  it('turns "Show to students" back when it could not be changed', async () => {
    serve(form(OUT));
    mocked.patchForm.mockRejectedValue(new ApiError(500, 'The database is busy', ''));
    const user = open();
    await ready();
    // At this width what stands beside the form is behind a button.
    await user.click(button('About this form'));
    const toggle = screen.getByRole('switch', { name: 'Show to students' });
    await user.click(toggle);
    expect(await screen.findByText('“Show to students” was not changed. The database is busy')).toBeInTheDocument();
    expect(toggle).toBeChecked();
  });
});

describe('saving', () => {
  it('gives the form’s name focus as a save is tried again', async () => {
    serve(form());
    mocked.saveFormDraft.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = open();
    await ready();
    await ask(user, 'Scope', '!');
    await user.click(await screen.findByRole('button', { name: 'Try again' }, { timeout: 3000 }));
    expect(screen.getByRole('heading', { name: /^Final review form/ })).toHaveFocus();
    await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument());
  });

  it('holds sixty blocks to the limit when an Undo comes after another view', async () => {
    const many = Array.from({ length: 58 }, (_, i) => q({ id: `m${i}`, question: `More ${i}`, answered_by: ['review_ta'] }));
    serve(form({ blocks: [A, B, ...many] }));
    const user = open();
    await ready();
    await user.click(button('Edit Demo'));
    await user.click(button('Delete Demo'));
    await user.click(screen.getByRole('radio', { name: 'Preview' }));
    await user.click(screen.getByRole('radio', { name: 'Edit' }));
    await user.click(button('Edit Scope'));
    await user.click(button('Duplicate Scope'));
    await user.click(button('Undo'));
    expect(await screen.findByText(/Delete one to put this one back/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Demo' })).not.toBeInTheDocument();
  }, 20_000);

  it('stops at a draft saved somewhere else, and goes on from the server’s once it is reloaded', async () => {
    serve(form());
    mocked.saveFormDraft.mockRejectedValueOnce(new ApiError(409, 'Changed', '', 'FORM_DRAFT_STALE'));
    const user = open();
    await ready();
    await ask(user, 'Scope', '!');
    expect(await screen.findByText('This form was changed somewhere else', undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(button('Publish')).toBeDisabled();
    mocked.getForm.mockResolvedValue(form({ rev: 7, blocks: [B] }));
    await user.click(button('Reload the form'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit Scope!' })).not.toBeInTheDocument());
    expect(button('Edit Demo')).toBeInTheDocument();
    expect(button('Publish')).toBeEnabled();
  });

  it('holds a navigation while a change is not saved, and lets it go once it is', async () => {
    serve(form());
    const save = deferred<{ rev: number; saved_at: string }>();
    mocked.saveFormDraft.mockReturnValue(save.promise);
    const user = open();
    await ready();
    await ask(user, 'Scope', '!');
    await user.click(screen.getByRole('link', { name: 'Home' }));
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName('Leave before your changes are saved?');
    expect(at()).toBe('/app/forms/review');
    expect(mocked.saveFormDraft).toHaveBeenCalledOnce();
    save.resolve({ rev: 2, saved_at: '2027-03-09T18:00:00Z' });
    await waitFor(() => expect(at()).toBe('/app/home'));
  });

  it('moves to another class at once when everything is saved', async () => {
    serve(form());
    const user = open();
    await ready();
    await user.click(button('Pick 115C'));
    expect(await screen.findByText('CSE 115C · Spring')).toBeInTheDocument();
    expect(mocked.getClassForms).toHaveBeenLastCalledWith('z');
  });

  it('saves a change before it moves to another class', async () => {
    serve(form());
    const save = deferred<{ rev: number; saved_at: string }>();
    mocked.saveFormDraft.mockReturnValue(save.promise);
    const user = open();
    await ready();
    await ask(user, 'Scope', '!');
    await user.click(button('Pick 115C'));
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName('Leave before your changes are saved?');
    expect(mocked.getClassForms).not.toHaveBeenCalledWith('z');
    save.resolve({ rev: 2, saved_at: '2027-03-09T18:00:00Z' });
    await waitFor(() => expect(mocked.getClassForms).toHaveBeenCalledWith('z'));
  });

  it('asks before another class takes the place of a change that could not be saved', async () => {
    serve(form());
    mocked.saveFormDraft.mockRejectedValue(new TypeError('Failed to fetch'));
    const user = open();
    await ready();
    await ask(user, 'Scope', '!');
    await user.click(button('Pick 115C'));
    await confirm(user, 'Stay');
    expect(screen.getByTestId('picked')).toHaveTextContent('k');
    expect(button('Edit Scope!')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await user.click(button('Pick 115C'));
    await confirm(user, 'Leave');
    await waitFor(() => expect(mocked.getClassForms).toHaveBeenCalledWith('z'));
    expect(await screen.findByText('CSE 115C · Spring')).toBeInTheDocument();
  });

  it('stays, or leaves, when the save does not land', async () => {
    serve(form());
    mocked.saveFormDraft.mockRejectedValue(new TypeError('Failed to fetch'));
    const user = open();
    await ready();
    await ask(user, 'Scope', '!');
    await user.click(screen.getByRole('link', { name: 'Home' }));
    await confirm(user, 'Stay');
    expect(at()).toBe('/app/forms/review');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('link', { name: 'Home' }));
    await confirm(user, 'Leave');
    expect(at()).toBe('/app/home');
  });
});

it('previews the form, and shows a review form’s page for students', async () => {
  serve(form({ blocks: [{ ...A, team_note_md: 'Bring your release plan.' } as Block, B] }));
  const user = open();
  await ready();
  await user.click(screen.getByRole('radio', { name: 'Preview' }));
  expect(screen.getByText('Try it: this is a preview, and nothing you type here is saved.', { exact: false })).toBeInTheDocument();
  await user.click(screen.getByRole('radio', { name: 'Student' }));
  expect(screen.getByRole('heading', { name: 'How you’ll be reviewed' })).toBeInTheDocument();
});

it('asks a student who answers for themself about their teammates alone', async () => {
  serve(form({ use: 'assignment', assignment_id: 'as', filled_in_by: 'each_student', blocks: [A, ...checkin()] }));
  mocked.getClassProjectsOverview.mockResolvedValue({
    projects: [{ id: 'p', name: 'Tidepool' }],
    students: [
      { id: 'u1', project_id: 'p', enrollment_role: 'student', first_name: 'Ada', last_name: 'Reef' },
      { id: 'u2', project_id: 'p', enrollment_role: 'student', first_name: 'Bo', last_name: 'Tide' },
    ],
  } as never);
  open('/app/forms/assignment/as');
  await ready();
  await waitFor(() => expect(screen.getAllByText('Bo Tide').length).toBeGreaterThan(0));
  expect(screen.queryByText('Ada Reef')).not.toBeInTheDocument();
});
