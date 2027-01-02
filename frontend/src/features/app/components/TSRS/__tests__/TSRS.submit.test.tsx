/** Filling in a TSR and sending it: each person's answers go out whole, under that person. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAssignmentTsrEntry } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({
  getProjectMembers: vi.fn(),
  getMyAssignmentTsrs: vi.fn(),
  createProjectTsr: vi.fn(),
  updateAssignmentTsr: vi.fn(),
}));
const preview = vi.hoisted(() => ({ isPreviewing: false }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useUser: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => preview }));

import TSRS, { type TsrsAssignment } from '../TSRS';

const ASSIGNMENT: TsrsAssignment = {
  id: 'a1',
  name: 'TSR Week 3',
  dueDate: 'Oct 17, 2026 at 11:59 PM',
  projectName: 'Team Kestrel',
  projectId: 'p1',
};

/** The team in the order the API lists it, the reader not first; `asked` is who a question names. */
const TEAM = [
  { id: 'u2', first: 'Ben', asked: 'Ben', share: 30 },
  { id: 'me', first: 'Ada', asked: 'you', share: 40 },
  { id: 'u3', first: 'Cai', asked: 'Cai', share: 20 },
  { id: 'u4', first: 'Dee', asked: 'Dee', share: 10 },
];
type Person = (typeof TEAM)[number];

const email = (p: Person) => `${p.first.toLowerCase()}@ucsc.edu`;

const share = (p: Person) =>
  screen.getByRole('textbox', { name: `${email(p)} contribution percent` });
const wentWell = (p: Person) => screen.getByLabelText(new RegExp(`What did ${p.asked} do well`));
const toImprove = (p: Person) =>
  screen.getByLabelText(new RegExp(`one thing ${p.asked} can improve`));

const TICKETS = /^List user stories/;
const ASSESSMENT = /^Evidence of work completed/;
const NOTES = /^Additional notes/;
/** A scrum master box: they carry no person's name, so by the person's place in the team. */
const scrumBox = (p: Person, placeholder: RegExp) =>
  screen.getAllByPlaceholderText(placeholder)[TEAM.indexOf(p)];

function write(el: HTMLElement, value: string) {
  fireEvent.change(el, { target: { value } });
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function writeShares() {
  // The reader's 40 first: at 100% it takes from the others, who are then set to their own.
  for (const id of ['me', 'u4', 'u3', 'u2']) {
    const person = TEAM.find((p) => p.id === id)!;
    write(share(person), String(person.share));
  }
}
function writeFeedback() {
  for (const p of TEAM) {
    write(wentWell(p), `${p.first} went well`);
    write(toImprove(p), `${p.first} to improve`);
  }
}
function writeScrumAnswers() {
  for (const p of TEAM) {
    write(scrumBox(p, TICKETS), `${p.first} tickets`);
    write(scrumBox(p, ASSESSMENT), `${p.first} assessment`);
    write(scrumBox(p, NOTES), `${p.first} notes`);
  }
}

const EDITING = 'You are editing your previous submission. Save to update your answers.';

/** The answers as the API takes them, the same for a new TSR and a changed one. */
const answers = (p: Person) => ({
  percent_contribution: p.share,
  positive_feedback: `${p.first} went well`,
  constructive_feedback: `${p.first} to improve`,
});
const scrumAnswers = (p: Person) => ({
  scrum_master_tickets: `${p.first} tickets`,
  scrum_master_assessment: `${p.first} assessment`,
  scrum_master_notes: `${p.first} notes`,
});
/** What `createProjectTsr` is called with for this person. */
const created = (p: Person, extra: object = {}) => [
  'p1',
  { evaluatee_id: p.id, ...answers(p), ...extra, assignment_id: 'a1', week: 3 },
];

/** A TSR this student sent earlier, as the API answers it. */
const saved = (p: Person, percent = p.share): ApiAssignmentTsrEntry => ({
  tsr_id: `tsr-${p.first}`,
  evaluator_id: 'me',
  evaluatee_id: p.id,
  project_id: 'p1',
  ...answers(p),
  percent_contribution: percent,
});

async function renderForm(assignment: Partial<TsrsAssignment> = {}) {
  render(
    <MemoryRouter>
      <TSRS assignment={{ ...ASSIGNMENT, ...assignment }} />
    </MemoryRouter>,
  );
  await screen.findByRole('button', { name: 'Next' });
}

beforeEach(() => {
  vi.resetAllMocks();
  preview.isPreviewing = false;
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
  api.getMyAssignmentTsrs.mockResolvedValue({ tsrs: [] });
  api.getProjectMembers.mockResolvedValue({
    members: TEAM.map((p) => ({
      user_id: p.id,
      email: email(p),
      first_name: p.first,
      project_role: 'member',
    })),
  });
  api.createProjectTsr.mockImplementation(async (_project: string, data: { evaluatee_id: string }) => ({
    tsr: { id: `new-${data.evaluatee_id}` },
  }));
  api.updateAssignmentTsr.mockImplementation(async (_assignment: string, id: string) => ({ tsr_id: id }));
});

function expectNothingSent() {
  expect(api.createProjectTsr).not.toHaveBeenCalled();
  expect(api.updateAssignmentTsr).not.toHaveBeenCalled();
}

describe('submitting a TSR', () => {
  it("sends one TSR per person, and changes those same ones when it's edited", async () => {
    await renderForm();
    writeShares();
    press('Next');
    writeFeedback();
    press('Submit');

    expect(await screen.findByText('Submission Received')).toBeInTheDocument();
    expect(api.createProjectTsr.mock.calls).toEqual(TEAM.map((p) => created(p)));
    expect(api.updateAssignmentTsr).not.toHaveBeenCalled();

    const [ben, ...others] = TEAM;
    press('Edit');
    expect(screen.getByText(EDITING)).toBeInTheDocument();
    write(toImprove(ben), 'Ben, second thoughts');
    press('Submit');

    expect(await screen.findByText('Submission Received')).toBeInTheDocument();
    expect(api.updateAssignmentTsr.mock.calls).toEqual([
      ['a1', 'new-u2', { ...answers(ben), constructive_feedback: 'Ben, second thoughts' }],
      ...others.map((p) => ['a1', `new-${p.id}`, answers(p)]),
    ]);
    expect(api.createProjectTsr).toHaveBeenCalledTimes(TEAM.length);
  });

  it("sends the scrum master's three answers about each person", async () => {
    await renderForm({ scrumMasterId: 'me' });
    writeShares();
    press('Next');
    writeFeedback();
    press('Next');
    writeScrumAnswers();
    press('Submit');

    expect(await screen.findByText('Submission Received')).toBeInTheDocument();
    expect(api.createProjectTsr.mock.calls).toEqual(TEAM.map((p) => created(p, scrumAnswers(p))));
  });

  it('takes the scrum master back to the feedback they skipped', async () => {
    const cai = TEAM[2];
    await renderForm({ scrumMasterId: 'me' });
    writeShares();
    press('Next');
    writeFeedback();
    write(toImprove(cai), '');
    press('Contributions');
    press('Scrum Master');
    writeScrumAnswers();
    press('Submit');

    await waitFor(() => expect(toImprove(cai)).toHaveFocus());
    expectNothingSent();
  });

  it('holds the scrum master at the feedback step while an answer is missing', async () => {
    const cai = TEAM[2];
    await renderForm({ scrumMasterId: 'me' });
    writeShares();
    press('Next');
    writeFeedback();
    write(wentWell(cai), ' ');
    press('Scrum Master');

    await waitFor(() => expect(wentWell(cai)).toHaveFocus());
    expect(screen.queryAllByPlaceholderText(TICKETS)).toEqual([]);
  });

  it('saves when the scrum master goes straight to their step over feedback already given', async () => {
    api.getMyAssignmentTsrs.mockResolvedValue({
      tsrs: TEAM.map((p) => ({ ...saved(p), ...scrumAnswers(p) })),
    });
    await renderForm({ scrumMasterId: 'me' });
    press('Scrum Master');
    write(scrumBox(TEAM[3], NOTES), 'Dee, one more note');
    press('Submit');

    expect(await screen.findByText('Submission Received')).toBeInTheDocument();
    expect(api.updateAssignmentTsr.mock.calls).toEqual(
      TEAM.map((p) => [
        'a1',
        `tsr-${p.first}`,
        {
          ...answers(p),
          ...scrumAnswers(p),
          ...(p.id === 'u4' ? { scrum_master_notes: 'Dee, one more note' } : {}),
        },
      ]),
    );
  });

  it('opens filled in on a second visit, and adds a teammate who has no TSR yet', async () => {
    const [ben, me, cai, dee] = TEAM;
    // Sent while the team was three; a share of 0 is an answer too.
    api.getMyAssignmentTsrs.mockResolvedValue({ tsrs: [saved(me), saved(cai, 0), saved(ben, 60)] });
    await renderForm();

    expect(screen.getByText(EDITING)).toBeInTheDocument();
    expect([ben, me, cai].map((p) => (share(p) as HTMLInputElement).value)).toEqual(['60', '40', '0']);
    write(share(dee), '7'); // the others, 100% without her, make room in proportion
    press('Next');
    for (const p of [ben, me, cai]) {
      expect(wentWell(p)).toHaveValue(`${p.first} went well`);
      expect(toImprove(p)).toHaveValue(`${p.first} to improve`);
    }
    write(wentWell(dee), 'Dee went well');
    write(toImprove(dee), 'Dee to improve');
    press('Submit');

    expect(await screen.findByText('Submission Received')).toBeInTheDocument();
    expect(api.updateAssignmentTsr.mock.calls).toEqual([
      ['a1', 'tsr-Ben', { ...answers(ben), percent_contribution: 56 }],
      ['a1', 'tsr-Ada', { ...answers(me), percent_contribution: 37 }],
      ['a1', 'tsr-Cai', { ...answers(cai), percent_contribution: 0 }],
    ]);
    expect(api.createProjectTsr.mock.calls).toEqual([created({ ...dee, share: 7 })]);
  });

  describe('with a teammate who was not there at the last save', () => {
    const [ben, me, cai, dee] = TEAM;
    const SAVED_AT = '2026-10-15T20:00:00+00:00';
    const joinedNote = () => screen.queryByText(/joined the team after you last saved/);
    /** The team, where `late` joined at `joined` and the others before the save. */
    const teamWith = (late: Person[], joined: string) => api.getProjectMembers.mockResolvedValue({
      members: TEAM.map((p) => ({
        user_id: p.id, email: email(p), first_name: p.first, project_role: 'member',
        joined_at: late.includes(p) ? joined : '2026-09-28T17:00:00+00:00',
      })),
    });
    const savedFor = (shares: [Person, number][]) => api.getMyAssignmentTsrs.mockResolvedValue({
      tsrs: shares.map(([p, percent]) => ({ ...saved(p, percent), submitted_at: SAVED_AT })),
    });
    const shares = () => TEAM.map((p) => (share(p) as HTMLInputElement).value);

    it('starts them at 0%, says that they joined, and can go on as it is', async () => {
      teamWith([dee], '2026-10-16T09:00:00+00:00');
      savedFor([[ben, 33], [me, 33], [cai, 34]]);
      await renderForm();
      expect(shares()).toEqual(['33', '33', '34', '0']);
      expect(screen.queryByText(/over/)).not.toBeInTheDocument();
      expect(joinedNote()).toHaveTextContent(
        "Dee joined the team after you last saved. Their share starts at 0%: lower someone else's to give them one.",
      );

      press('Next');
      for (const p of [ben, me, cai]) expect(wentWell(p)).toHaveValue(`${p.first} went well`);
      write(wentWell(dee), 'Dee went well');
      write(toImprove(dee), 'Dee to improve');
      press('Submit');
      expect(await screen.findByText('Submission Received')).toBeInTheDocument();
      expect(api.createProjectTsr.mock.calls).toEqual([created({ ...dee, share: 0 })]);

      press('Edit');
      expect(joinedNote()).not.toBeInTheDocument();
    });

    it('asks to lower nobody while the saved shares leave room', async () => {
      teamWith([dee], '2026-10-16T09:00:00+00:00');
      savedFor([[ben, 33], [me, 33]]); // and 34 for someone who has left the team
      await renderForm();
      expect(joinedNote()).toHaveTextContent(/Their share starts at 0%\.$/);
    });

    it('names everyone who joined', async () => {
      teamWith([cai, dee], '2026-10-16T09:00:00+00:00');
      savedFor([[ben, 50], [me, 50]]);
      await renderForm();
      expect(shares()).toEqual(['50', '50', '0', '0']);
      expect(joinedNote()).toHaveTextContent('Cai and Dee joined the team after you last saved.');
    });

    it('does not say so of someone whose own answers failed to save', async () => {
      teamWith([], '');
      savedFor([[ben, 30], [me, 40], [cai, 20]]);
      await renderForm();
      expect(shares()).toEqual(['30', '40', '20', '0']);
      expect(screen.getByText('10% remaining to allocate')).toBeInTheDocument();
      expect(joinedNote()).not.toBeInTheDocument();
    });
  });

  it.each([
    [1, ['100']],
    [2, ['50', '50']],
    [3, ['34', '33', '33']],
    [4, ['25', '25', '25', '25']],
    [6, ['17', '17', '17', '17', '16', '16']],
    [7, ['15', '15', '14', '14', '14', '14', '14']],
  ])('starts a new TSR for a team of %i at 100%%', async (size, expected) => {
    api.getProjectMembers.mockResolvedValue({
      members: Array.from({ length: size }, (_, i) => ({
        user_id: `p${i}`, email: `p${i}@ucsc.edu`, first_name: `P${i}`, project_role: 'member',
      })),
    });
    await renderForm();
    const boxes = screen.getAllByRole('textbox', { name: /contribution percent$/ }) as HTMLInputElement[];
    expect(boxes.map((box) => box.value)).toEqual(expected);
    expect(screen.queryByText(/remaining to allocate/)).not.toBeInTheDocument();
  });

  it("starts afresh on a new team, whatever was sent from the student's last one", async () => {
    api.getMyAssignmentTsrs.mockResolvedValue({
      tsrs: TEAM.map((p) => ({ ...saved(p, 25), project_id: 'p-last', positive_feedback: 'From the last team' })),
    });
    await renderForm();
    expect(screen.queryByText(EDITING)).not.toBeInTheDocument();
    writeShares();
    press('Next');
    for (const p of TEAM) expect(wentWell(p)).toHaveValue('');
    writeFeedback();
    press('Submit');

    expect(await screen.findByText('Submission Received')).toBeInTheDocument();
    expect(api.createProjectTsr.mock.calls).toEqual(TEAM.map((p) => created(p)));
    expect(api.updateAssignmentTsr).not.toHaveBeenCalled();
  });

  it("shows the API's message and no form when the team cannot be read", async () => {
    api.getProjectMembers.mockRejectedValue(new Error('Not a member of this project'));
    render(
      <MemoryRouter>
        <TSRS assignment={ASSIGNMENT} />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Not a member of this project')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it.each([
    ["the API's message", new Error('The server is busy'), 'The server is busy'],
    ['its own message for an error without one', new Error(''), 'Failed to load your previous submission'],
    ['its own message for a failure that is no error', 'offline', 'Failed to load your previous submission'],
  ])('shows no form when the earlier answers cannot be read, but %s', async (_, failure, message) => {
    api.getMyAssignmentTsrs.mockRejectedValue(failure);
    render(
      <MemoryRouter>
        <TSRS assignment={ASSIGNMENT} />
      </MemoryRouter>,
    );

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('stays on the contributions until they add up to 100%', async () => {
    await renderForm();
    write(share(TEAM[0]), '15');
    press('Next');

    expect(screen.getByText('Team contributions must add up to exactly 100%.')).toBeInTheDocument();
    expect(share(TEAM[0])).toHaveValue('15');

    write(share(TEAM[1]), '35');
    press('Next');
    expect(wentWell(TEAM[0])).toBeInTheDocument();
  });

  it.each([
    ['Went well', TEAM[3], wentWell],
    ['To improve', TEAM[1], toImprove],
  ])('sends nothing with one "%s" answer empty, and goes to it', async (_, person, box) => {
    await renderForm();
    press('Next');
    writeFeedback();
    write(box(person), ' ');
    press('Submit');

    await waitFor(() => expect(box(person)).toHaveFocus());
    expectNothingSent();
  });

  it('sends each TSR once when Submit is pressed again before the answer', async () => {
    const answered = deferred<{ tsr: { id: string } }>();
    api.createProjectTsr.mockReturnValue(answered.promise);
    await renderForm();
    writeShares();
    press('Next');
    writeFeedback();
    press('Submit');
    press('Submit');
    answered.resolve({ tsr: { id: 'new' } });

    expect(await screen.findByText('Submission Received')).toBeInTheDocument();
    expect(api.createProjectTsr.mock.calls).toEqual(TEAM.map((p) => created(p)));
  });

  it('takes no second Submit while others are still being sent after one fails', async () => {
    const answered = deferred<{ tsr: { id: string } }>();
    api.createProjectTsr.mockImplementation((_project: string, data: { evaluatee_id: string }) =>
      data.evaluatee_id === 'u3'
        ? Promise.reject(new Error('That person is not on this team'))
        : answered.promise,
    );
    await renderForm();
    writeShares();
    press('Next');
    writeFeedback();
    press('Submit');
    await act(async () => {}); // the failure is in, the other three are not
    press('Submit');
    expect(api.createProjectTsr.mock.calls).toEqual(TEAM.map((p) => created(p)));

    answered.resolve({ tsr: { id: 'new' } });
    expect(await screen.findByText('That person is not on this team')).toBeInTheDocument();
    expect(screen.queryByText('Submission Received')).not.toBeInTheDocument();
  });

  it('keeps every answer when one of them fails, and sends all of them again', async () => {
    await renderForm();
    writeShares();
    press('Next');
    writeFeedback();
    const answer = api.createProjectTsr.getMockImplementation()!;
    api.createProjectTsr.mockImplementation(async (project: string, data: { evaluatee_id: string }) => {
      if (data.evaluatee_id === 'u3') throw new Error('That person is not on this team');
      return answer(project, data);
    });
    press('Submit');

    expect(await screen.findByText('That person is not on this team')).toBeInTheDocument();
    expect(screen.queryByText('Submission Received')).not.toBeInTheDocument();
    for (const p of TEAM) {
      expect(wentWell(p)).toHaveValue(`${p.first} went well`);
      expect(toImprove(p)).toHaveValue(`${p.first} to improve`);
    }

    api.createProjectTsr.mockClear();
    api.createProjectTsr.mockImplementation(answer);
    press('Submit');
    expect(await screen.findByText('Submission Received')).toBeInTheDocument();
    expect(api.createProjectTsr.mock.calls).toEqual(TEAM.map((p) => created(p)));
  });

  it('folds the error in as an alert, and out again with its words, and then draws the check', async () => {
    const motion = stubMotion();
    try {
      await renderForm();
      writeShares();
      press('Next');
      writeFeedback();
      const answer = api.createProjectTsr.getMockImplementation()!;
      api.createProjectTsr.mockRejectedValue(new Error('Too late'));
      press('Submit');
      expect(await screen.findByRole('alert')).toHaveTextContent('Too late');
      expect(screen.getByRole('alert').closest('.gt-fold')).toHaveAttribute('data-folding');
      await motion.finish();

      const answered = deferred<void>();
      api.createProjectTsr.mockImplementation(async (...sent: unknown[]) => {
        await answered.promise;
        return answer(...sent);
      });
      press('Submit');
      expect(screen.getByText('Too late').closest('.gt-fold')).toHaveClass('gt-fold--shut');
      await motion.finish();
      expect(screen.queryByText('Too late')).not.toBeInTheDocument();
      answered.resolve();
      expect(await screen.findByText('Submission Received')).toBeInTheDocument();
      expect(document.querySelector('.tsrs__submitted-icon .gt-drawn-check')).toHaveClass('gt-drawn-check--draws');
    } finally {
      motion.restore();
    }
  });

  it('shows an instructor previewing with no team four sample members, and sends nothing', async () => {
    preview.isPreviewing = true;
    await renderForm({ projectId: '' });
    const boxes = screen.getAllByRole('textbox');
    expect(boxes).toHaveLength(4);
    boxes.forEach((el, i) => expect(el).toHaveAccessibleName(`Team Member ${i + 1} contribution percent`));
    press('Next');
    for (const el of screen.getAllByRole('textbox')) write(el, 'Sample answer');
    press('Submit');

    // A send would have started before the click returned.
    expectNothingSent();
    expect(api.getProjectMembers).not.toHaveBeenCalled();
    expect(screen.getAllByRole('textbox')).toHaveLength(8);
  });
});
