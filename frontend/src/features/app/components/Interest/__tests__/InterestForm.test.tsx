/** InterestForm: a student ranks the class's projects and names who they would work with, or not. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ApiStaffingSubmission, ApiStudent } from '@/lib/api';

const api = vi.hoisted(() => ({
  getClassProjects: vi.fn(),
  getClassStudents: vi.fn(),
  getMyInterestSubmission: vi.fn(),
  submitInterestForm: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useUser: () => ({ user: { id: 'me' } }) }));

import InterestForm from '../InterestForm';
import { saveDraft } from '../draftStorage';
import type { ProjectSlots } from '../interestTypes';

const enrolled = (id: string, role: ApiStudent['enrollment_role'] = 'student'): ApiStudent => ({
  id,
  email: `${id}@ucsc.edu`,
  role: 'student',
  enrollment_role: role,
});

const PROJECTS = ['p1', 'p2', 'p3', 'p4', 'p5'];

/** Teammates picked earlier: tara has since become a TA, and lee has left the class. */
const SAVED = { workWith: ['tara', 'casey'], dontWorkWith: ['drew', 'lee'] };

function saveAsDraft() {
  const people = (ids: string[]) => ids.map((id) => ({ id, name: id }));
  saveDraft('a1', {
    projectSlots: PROJECTS.map((id) => ({ projectId: id, projectName: id, reasoning: 'Maps' })) as ProjectSlots,
    previousProject: 'Trailhead',
    previousProjectLink: '',
    taking115c: true,
    workWith: people(SAVED.workWith),
    dontWorkWith: people(SAVED.dontWorkWith),
    notes: '',
  });
}

function saveAsSubmission() {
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
  };
  api.getMyInterestSubmission.mockResolvedValue({ submission });
}

const DRAFT_KEY = 'interest-form-draft-a1';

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

const emptySlots = () => screen.findAllByPlaceholderText('Select a project…');
/** Who would you like to work with, then who would you prefer not to. */
const pickers = () => screen.findAllByPlaceholderText('Search classmates…');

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
