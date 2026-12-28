/** InterestForm: a student ranks the class's projects and names who they would work with, or not. */
import { cleanup, render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiStaffingSubmission, ApiStudent } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({
  getClassProjects: vi.fn(),
  getClassStudents: vi.fn(),
  getMyInterestSubmission: vi.fn(),
  submitInterestForm: vi.fn(),
}));
const me = vi.hoisted(() => ({ id: 'me' as string | null }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useUser: () => ({ user: me.id ? { id: me.id } : null }) }));

import InterestForm from '../InterestForm';
import { loadDraft, saveDraft } from '../draftStorage';
import type { InterestFormState, ProjectSlots } from '../interestTypes';

const enrolled = (id: string, role: ApiStudent['enrollment_role'] = 'student'): ApiStudent => ({
  id,
  email: `${id}@ucsc.edu`,
  role: 'student',
  enrollment_role: role,
});

const PROJECTS = ['p1', 'p2', 'p3', 'p4', 'p5'];

/** Teammates picked earlier: tara has since become a TA, and lee has left the class. */
const SAVED = { workWith: ['tara', 'casey'], dontWorkWith: ['drew', 'lee'] };

function saveAsDraft(changes: Partial<InterestFormState> = {}) {
  const people = (ids: string[]) => ids.map((id) => ({ id, name: id }));
  saveDraft('me', 'a1', {
    projectSlots: PROJECTS.map((id) => ({ projectId: id, projectName: id, reasoning: 'Maps' })) as ProjectSlots,
    previousProject: 'Trailhead',
    previousProjectLink: '',
    taking115c: true,
    workWith: people(SAVED.workWith),
    dontWorkWith: people(SAVED.dontWorkWith),
    notes: '',
    ...changes,
  });
}

function saveAsSubmission(changes: Partial<ApiStaffingSubmission> = {}) {
  const people = (ids: string[]) => ids.map((id) => ({ user_id: id, name: id, email: null }));
  const submission: ApiStaffingSubmission = {
    user_id: 'me',
    class_id: 'c1',
    taking_115c: true,
    previous_project_name: 'Trailhead',
    previous_project_link: null,
    notes: null,
    submitted_at: '2026-10-05T18:00:00+00:00',
    ranked_projects: PROJECTS.map((id, n) => ({
      project_id: id,
      project_name: id,
      interest_value: 5 - n,
      interest_reason: 'Maps',
    })),
    work_with: people(SAVED.workWith),
    dont_work_with: people(SAVED.dontWorkWith),
    ...changes,
  };
  api.getMyInterestSubmission.mockResolvedValue({ submission });
}

const DRAFT_KEY = 'interest-form-draft-me-a1';
/** Where drafts were kept before they had an owner. */
const OLD_KEY = 'interest-form-draft-a1';

function renderForm() {
  render(
    <MemoryRouter>
      <InterestForm assignment={{ id: 'a1', name: 'Project interests', classId: 'c1' }} />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  me.id = 'me';
  api.getClassProjects.mockResolvedValue({ projects: PROJECTS.map((id) => ({ id, name: id })) });
  api.getClassStudents.mockResolvedValue({
    students: [enrolled('me'), enrolled('casey'), enrolled('tara', 'ta'), enrolled('drew')],
  });
  api.getMyInterestSubmission.mockResolvedValue({ submission: null });
  api.submitInterestForm.mockResolvedValue({});
});

it('offers classmates as teammates, and not the class TAs', async () => {
  const user = renderForm();
  for (const picker of await screen.findAllByPlaceholderText('Search classmates…')) {
    await user.click(picker);
    expect(screen.getByRole('button', { name: /casey@/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tara@/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /me@/ })).not.toBeInTheDocument();
  }
});

// The API refuses the whole form over one teammate who is a TA or has left the class.
it.each([
  { saved: 'a draft', save: saveAsDraft, clicks: ['Submit'] },
  { saved: 'a submission', save: saveAsSubmission, clicks: ['Edit submission', 'Submit'] },
])('sends only the teammates in $saved who are still classmates', async ({ save, clicks }) => {
  save();
  const user = renderForm();
  for (const name of clicks) await user.click(await screen.findByRole('button', { name }));
  expect(api.submitInterestForm).toHaveBeenCalledWith(
    'c1',
    expect.objectContaining({ work_with: ['casey'], dont_work_with: ['drew'] }),
  );
});

/** Six projects, so one is always left over, and in no ranking's order. */
function offerNamedProjects() {
  api.getClassProjects.mockResolvedValue({
    projects: ['Atlas', 'Beacon', 'Cedar', 'Delta', 'Ember', 'Fjord'].map((name) => ({ id: `id-${name}`, name })),
  });
}

const emptySlots = () => screen.findAllByPlaceholderText('Select a project…');
const reasons = () => screen.getAllByPlaceholderText(/^Why are you interested/);
const previousProject = () => screen.getByPlaceholderText('e.g., Shopping Cart App');
const previousLink = () => screen.getByPlaceholderText('https://github.com/you/project');
const notes = () => screen.getByPlaceholderText(/^Feel free to share/);
const submitButton = () => screen.findByRole('button', { name: 'Submit' });
/** Who would you like to work with, then who would you prefer not to. */
const pickers = () => screen.findAllByPlaceholderText('Search classmates…');

/** Chooses `name` in the nth slot that is still empty. */
async function choose(user: UserEvent, nth: number, name: string) {
  await user.click((await emptySlots())[nth]);
  await user.click(screen.getByRole('button', { name }));
}

it('sends the first choice as 5 down to the last as 1, with every answer trimmed', async () => {
  offerNamedProjects();
  const user = renderForm();
  const ranking = ['Ember', 'Atlas', 'Fjord', 'Cedar', 'Beacon'];
  for (const [n, name] of ranking.entries()) {
    await choose(user, 0, name);
    await user.type(reasons()[n], `  I like ${name} `);
  }
  await user.type(previousProject(), ' Trailhead ');
  await user.type(previousLink(), 'https://example.com/trailhead');
  await user.click(screen.getByRole('button', { name: 'No' }));
  await user.click((await pickers())[0]);
  await user.click(screen.getByRole('button', { name: /^casey@/ }));
  await user.click((await pickers())[1]);
  await user.click(screen.getByRole('button', { name: /^drew@/ }));
  await user.type(notes(), ' Evenings only ');
  expect(localStorage.getItem(DRAFT_KEY)).toContain('Evenings only');

  await user.click(await submitButton());

  expect(await screen.findByRole('heading', { name: 'Interest Form Submitted' })).toBeInTheDocument();
  expect(api.submitInterestForm).toHaveBeenCalledExactlyOnceWith('c1', {
    taking_115c: false,
    previous_project_name: 'Trailhead',
    previous_project_link: 'https://example.com/trailhead',
    notes: 'Evenings only',
    ranked_projects: [
      { project_id: 'id-Ember', interest_value: 5, interest_reason: 'I like Ember' },
      { project_id: 'id-Atlas', interest_value: 4, interest_reason: 'I like Atlas' },
      { project_id: 'id-Fjord', interest_value: 3, interest_reason: 'I like Fjord' },
      { project_id: 'id-Cedar', interest_value: 2, interest_reason: 'I like Cedar' },
      { project_id: 'id-Beacon', interest_value: 1, interest_reason: 'I like Beacon' },
    ],
    work_with: ['casey'],
    dont_work_with: ['drew'],
    submitted: true,
  });
  expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
});

const slotsWith = (fourth: ProjectSlots[number]) =>
  PROJECTS.map((id, n) => (n === 3 ? fourth : { projectId: id, projectName: id, reasoning: 'Maps' })) as ProjectSlots;

it.each<{ missing: string; draft: Partial<InterestFormState>; finish: (user: UserEvent) => Promise<void> }>([
  {
    missing: 'a fifth project',
    draft: { projectSlots: slotsWith(null) },
    finish: async (user) => {
      await choose(user, 0, 'p4');
      await user.type(reasons()[3], 'Trails');
    },
  },
  {
    missing: 'a reason',
    draft: { projectSlots: slotsWith({ projectId: 'p4', projectName: 'p4', reasoning: '  ' }) },
    finish: (user) => user.type(reasons()[3], 'Trails'),
  },
  {
    missing: 'the previous project',
    draft: { previousProject: '  ' },
    finish: (user) => user.type(previousProject(), 'Trailhead'),
  },
  {
    missing: 'the 115C answer',
    draft: { taking115c: null },
    finish: (user) => user.click(screen.getByRole('button', { name: 'No' })),
  },
])('keeps Submit off while $missing is missing', async ({ draft, finish }) => {
  saveAsDraft(draft);
  const user = renderForm();
  expect(await submitButton()).toBeDisabled();
  await finish(user);
  expect(await submitButton()).toBeEnabled();
});

it('offers a project in one slot at a time, and again once it is cleared', async () => {
  offerNamedProjects();
  const user = renderForm();
  await choose(user, 0, 'Cedar');

  // The first of the four slots still empty is the second choice.
  await user.click((await emptySlots())[0]);
  expect(screen.getByRole('button', { name: 'Beacon' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cedar' })).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Clear project for rank 1' }));
  await user.click((await emptySlots())[1]);
  expect(screen.getByRole('button', { name: 'Cedar' })).toBeInTheDocument();
});

it.each([
  { list: 'work with', from: 0, other: 1 },
  { list: 'not work with', from: 1, other: 0 },
])('does not offer a classmate picked in "$list" in the other list', async ({ from, other }) => {
  const user = renderForm();
  await user.click((await pickers())[from]);
  await user.click(screen.getByRole('button', { name: /^casey@/ }));

  await user.click((await pickers())[other]);
  expect(screen.getByRole('button', { name: /^drew@/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^casey@/ })).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /^Remove casey@/ }));
  await user.click((await pickers())[other]);
  expect(screen.getByRole('button', { name: /^casey@/ })).toBeInTheDocument();
});

it('narrows the projects and the classmates to what is typed, whatever the case', async () => {
  offerNamedProjects();
  const user = renderForm();
  const [firstSlot] = await emptySlots();
  await user.type(firstSlot, 'cED');
  expect(screen.getByRole('button', { name: 'Cedar' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Atlas' })).not.toBeInTheDocument();
  await user.type(firstSlot, 'x');
  expect(screen.getByText('No projects match your search')).toBeInTheDocument();

  await user.type((await pickers())[0], 'DRE');
  expect(screen.getByRole('button', { name: /^drew@/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^casey@/ })).not.toBeInTheDocument();
});

it('takes five classmates to work with, and no sixth until one is removed', async () => {
  const classmates = ['casey', 'drew', 'eli', 'fay', 'gus', 'hal'];
  api.getClassStudents.mockResolvedValue({ students: ['me', ...classmates].map((id) => enrolled(id)) });
  const user = renderForm();
  for (const id of classmates.slice(0, 5)) {
    await user.click((await pickers())[0]);
    await user.click(screen.getByRole('button', { name: new RegExp(`^${id}@`) }));
  }
  expect(screen.getByPlaceholderText('Max 5 selected')).toBeDisabled();
  // Only the other list still takes someone.
  expect(await pickers()).toHaveLength(1);

  await user.click(screen.getByRole('button', { name: /^Remove casey@/ }));
  await user.click((await pickers())[0]);
  expect(screen.getByRole('button', { name: /^hal@/ })).toBeInTheDocument();
});

it('keeps a draft for the next visit', async () => {
  offerNamedProjects();
  const user = renderForm();
  await choose(user, 2, 'Fjord');
  await user.type(reasons()[2], 'Boats');
  await user.type(previousProject(), 'Trailhead');
  await user.type(previousLink(), 'https://example.com/trailhead');
  await user.click(screen.getByRole('button', { name: 'No' }));
  await user.click((await pickers())[1]);
  await user.click(screen.getByRole('button', { name: /^drew@/ }));
  await user.type(notes(), 'Evenings only');

  cleanup();
  renderForm();

  expect(await emptySlots()).toHaveLength(4);
  expect(screen.getByText('Fjord')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Clear project for rank 3' })).toBeInTheDocument();
  expect(reasons().map((box) => (box as HTMLTextAreaElement).value)).toEqual(['', '', 'Boats', '', '']);
  expect(previousProject()).toHaveValue('Trailhead');
  expect(previousLink()).toHaveValue('https://example.com/trailhead');
  expect(screen.getByRole('button', { name: 'No' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Remove drew@ucsc.edu' })).toBeInTheDocument();
  expect(notes()).toHaveValue('Evenings only');
});

it("shows the API's message when the form can't load, and keeps the draft", async () => {
  saveAsDraft({ notes: 'Evenings only' });
  api.getClassProjects.mockRejectedValueOnce(new Error('Class not found'));
  renderForm();
  expect(await screen.findByText('Class not found')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();

  cleanup();
  renderForm();
  expect(await submitButton()).toBeEnabled();
  expect(notes()).toHaveValue('Evenings only');
});

it('sends the form once when Submit is pressed twice', async () => {
  saveAsDraft();
  const answer = deferred();
  api.submitInterestForm.mockReturnValueOnce(answer.promise);
  const user = renderForm();
  await user.click(await submitButton());
  await user.click(screen.getByRole('button', { name: /^Submit/ }));
  expect(api.submitInterestForm).toHaveBeenCalledTimes(1);

  answer.resolve();
  expect(await screen.findByRole('heading', { name: 'Interest Form Submitted' })).toBeInTheDocument();
});

it("shows the API's message when a submit is refused, and keeps the answers", async () => {
  saveAsDraft({ notes: 'Evenings only' });
  api.submitInterestForm.mockRejectedValueOnce(new Error('Project not found'));
  const user = renderForm();
  await user.click(await submitButton());

  expect(await screen.findByText('Project not found')).toBeInTheDocument();
  expect(screen.queryByText('Interest Form Submitted')).not.toBeInTheDocument();
  expect(previousProject()).toHaveValue('Trailhead');
  expect(notes()).toHaveValue('Evenings only');
  expect(localStorage.getItem(DRAFT_KEY)).toContain('Evenings only');
  expect(await submitButton()).toBeEnabled();
});

it('opens a submission for editing with each answer where it was', async () => {
  const ranking = ['p3', 'p5', 'p1', 'p4', 'p2'].map((id, n) => ({
    project_id: id, project_name: id, interest_value: 5 - n, interest_reason: `I like ${id}`,
  }));
  saveAsSubmission({
    taking_115c: false,
    previous_project_link: 'https://example.com/trailhead',
    ranked_projects: ranking,
  });
  const user = renderForm();
  await user.click(await screen.findByRole('button', { name: 'Edit submission' }));
  await user.click(await submitButton());

  expect(api.submitInterestForm).toHaveBeenCalledExactlyOnceWith('c1', {
    taking_115c: false,
    previous_project_name: 'Trailhead',
    previous_project_link: 'https://example.com/trailhead',
    notes: null,
    ranked_projects: ranking.map(({ project_id, interest_value, interest_reason }) => ({
      project_id, interest_value, interest_reason,
    })),
    work_with: ['casey'],
    dont_work_with: ['drew'],
    submitted: true,
  });
});

const NO_SLOTS = [null, null, null, null, null];

it.each([
  '{',
  '{}',
  '[]',
  'null',
  '{"projectSlots":null}',
  JSON.stringify({ projectSlots: 'five!', workWith: [], dontWorkWith: [] }),
  JSON.stringify({ projectSlots: NO_SLOTS.slice(1), workWith: [], dontWorkWith: [] }),
  JSON.stringify({ projectSlots: NO_SLOTS, dontWorkWith: [] }),
  JSON.stringify({ projectSlots: NO_SLOTS, workWith: [] }),
])('opens empty over a draft it cannot read: %s', async (draft) => {
  localStorage.setItem(DRAFT_KEY, draft);
  renderForm();
  expect(await emptySlots()).toHaveLength(5);
});

it('offers classmates again when a second name is typed after a pick', async () => {
  const user = renderForm();
  const [workWith] = await pickers();
  await user.click(workWith);
  await user.click(screen.getByRole('button', { name: /^casey@/ }));
  expect(workWith).toHaveFocus();

  await user.keyboard('dre');
  expect(screen.getByRole('button', { name: /^drew@/ })).toBeInTheDocument();
});

it('keeps the drafts of two students on one browser apart', async () => {
  const user = renderForm();
  await user.type(await screen.findByPlaceholderText(/^Feel free to share/), 'Evenings only');

  cleanup();
  me.id = 'casey';
  renderForm();
  expect(await screen.findByPlaceholderText(/^Feel free to share/)).toHaveValue('');

  cleanup();
  me.id = 'me';
  renderForm();
  expect(await screen.findByPlaceholderText(/^Feel free to share/)).toHaveValue('Evenings only');
});

it('neither shows nor keeps a draft from before drafts had an owner', async () => {
  saveAsDraft({ notes: 'Evenings only' });
  localStorage.setItem(OLD_KEY, localStorage.getItem(DRAFT_KEY)!);
  localStorage.removeItem(DRAFT_KEY);
  renderForm();
  await submitButton();
  expect(notes()).toHaveValue('');
  expect(localStorage.getItem(OLD_KEY)).toBeNull();
});

it('neither reads nor saves a draft without a signed-in student', async () => {
  saveDraft(undefined, 'a1', { notes: 'Evenings only' } as InterestFormState);
  expect(localStorage).toHaveLength(0);

  saveAsDraft({ notes: 'Evenings only' });
  localStorage.setItem('interest-form-draft-undefined-a1', localStorage.getItem(DRAFT_KEY)!);
  expect(loadDraft(undefined, 'a1')).toBeNull();
});

it("shows the API's message and no form when an earlier submission can't be read", async () => {
  api.getMyInterestSubmission.mockRejectedValue(new Error('The database did not answer'));
  renderForm();
  expect(await screen.findByText('The database did not answer')).toBeInTheDocument();
  expect(screen.queryByPlaceholderText('Select a project…')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
});

/** p1 to p5, first to last, each with a reason of its own. */
const RANKED = PROJECTS.map((id) => ({ projectId: id, projectName: id, reasoning: `I like ${id}` })) as ProjectSlots;
const rankedRows = RANKED.map((slot, n) => ({
  project_id: slot!.projectId, project_name: slot!.projectName, interest_value: 5 - n, interest_reason: slot!.reasoning,
}));

// Deleting a project deletes its row from every submission, so the API answers with four.
it.each([
  { saved: 'a draft', save: () => saveAsDraft({ projectSlots: RANKED }), edit: false },
  { saved: 'a submission', save: () => saveAsSubmission({ ranked_projects: rankedRows }), edit: true },
  {
    saved: 'a submission that lost the row',
    save: () => saveAsSubmission({ ranked_projects: rankedRows.filter((row) => row.project_id !== 'p2') }),
    edit: true,
  },
])('empties the slot of a deleted project in $saved, and leaves the others in place', async ({ save, edit }) => {
  save();
  api.getClassProjects.mockResolvedValue({
    projects: ['p1', 'p3', 'p4', 'p5', 'p6'].map((id) => ({ id, name: id })),
  });
  const user = renderForm();
  if (edit) await user.click(await screen.findByRole('button', { name: 'Edit submission' }));
  expect(await submitButton()).toBeDisabled();
  expect(reasons().map((box) => (box as HTMLTextAreaElement).value)).toEqual([
    'I like p1', '', 'I like p3', 'I like p4', 'I like p5',
  ]);

  await choose(user, 0, 'p6');
  await user.type(reasons()[1], 'I like p6');
  await user.click(await submitButton());
  expect(api.submitInterestForm).toHaveBeenCalledExactlyOnceWith('c1', expect.objectContaining({
    ranked_projects: ['p1', 'p6', 'p3', 'p4', 'p5'].map((id, n) => ({
      project_id: id, interest_value: 5 - n, interest_reason: `I like ${id}`,
    })),
  }));
});

describe('what moves', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());
  const check = () => document.querySelector('.gt-drawn-check');

  it('lets a list leave with what it showed, once a project is chosen from it', async () => {
    offerNamedProjects();
    const user = renderForm();
    await user.type((await emptySlots())[0], 'ced');
    const choice = screen.getByRole('button', { name: 'Cedar' });
    await user.click(choice);
    expect(screen.getByRole('button', { name: 'Clear project for rank 1' })).toBeInTheDocument();
    expect(choice.closest('[inert]')).toHaveTextContent(/^Cedar$/);
    await motion.finish();
    expect(choice).not.toBeInTheDocument();
  });

  it('closes a list on Esc and empties its search', async () => {
    const user = renderForm();
    const [picker] = await pickers();
    await user.type(picker, 'cas');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /^casey@/, hidden: true }).closest('[inert]')).not.toBeNull();
    expect(picker).toHaveValue('');
    expect(picker).toHaveFocus();
  });

  it('fades in the classmate just picked, not the ones there before, and fades one out where it stood', async () => {
    saveAsDraft({ workWith: [{ id: 'casey', name: 'casey' }], dontWorkWith: [] });
    const user = renderForm();
    await user.click((await pickers())[0]);
    await user.click(screen.getByRole('button', { name: /^drew@/ }));
    const pill = (name: RegExp) => screen.getByRole('button', { name }).parentElement;
    expect(pill(/^Remove casey/)).not.toHaveClass('if-pill--added');
    expect(pill(/^Remove drew/)).toHaveClass('if-pill--added');

    const casey = pill(/^Remove casey/);
    await user.click(screen.getByRole('button', { name: /^Remove casey/ }));
    expect(casey).toHaveAttribute('inert');
    await motion.finish();
    expect(casey).not.toBeInTheDocument();
    expect(pill(/^Remove drew/)).toBeInTheDocument();
  });

  it('draws the check right after submitting, and not for a form sent before', async () => {
    saveAsDraft();
    const user = renderForm();
    await user.click(await submitButton());
    await screen.findByRole('heading', { name: 'Interest Form Submitted' });
    expect(check()).toHaveClass('gt-drawn-check--draws');

    cleanup();
    saveAsSubmission();
    renderForm();
    await screen.findByRole('heading', { name: 'Interest Form Submitted' });
    expect(check()).not.toHaveClass('gt-drawn-check--draws');
    expect(document.querySelector('.interest-form__submitted--arrives')).not.toBeInTheDocument();
  });

  it('folds a refusal in above Submit', async () => {
    saveAsDraft();
    api.submitInterestForm.mockRejectedValue(new Error('The form is closed'));
    const user = renderForm();
    await user.click(await submitButton());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The form is closed');
    expect(alert.closest('.gt-fold')).toHaveAttribute('data-folding');
  });
});
