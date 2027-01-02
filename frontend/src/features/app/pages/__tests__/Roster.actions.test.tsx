/** What an instructor does on the roster: invites, unsends, removes, deletes, adds and uploads. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRosterStudent } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { uploadAnswer } from '@/test/rosterUpload';

const selected = vi.hoisted(() => ({ id: 'c1' }));
const CLASSES: Record<string, { id: string; name: string; course_code: string }> = {
  c1: { id: 'c1', name: 'CSE 115C', course_code: 'ABC123' },
  c2: { id: 'c2', name: 'CSE 115A', course_code: 'XYZ789' },
};
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: CLASSES[selected.id] }),
  useSelectedClassRole: () => 'instructor',
}));
vi.mock('@/lib/api', async () => {
  const { ApiError } = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return {
    ApiError,
    api: {
      getClassRoster: vi.fn(),
      queueInvite: vi.fn(),
      cancelInvite: vi.fn(),
      removeStudentFromClass: vi.fn(),
      deleteManualRosterEntry: vi.fn(),
      addManualRosterStudent: vi.fn(),
      previewClassRoster: vi.fn(),
      uploadClassRoster: vi.fn(),
    },
  };
});
// Charts are not what is under test, and recharts needs a layout engine.
vi.mock('@features/app/components/Roster/PieCharts', () => ({ default: () => null }));

import { api, ApiError, type ApiRosterUploadResult } from '@/lib/api';
import Roster from '../Roster';

const person = (id: string, name: string, rest: Partial<ApiRosterStudent> = {}): ApiRosterStudent => ({
  id,
  name,
  email: `${id}@ucsc.edu`,
  class_status: 'enrolled',
  grepthink_status: 'not_registered',
  enrollment_role: 'student',
  projects: [],
  ...rest,
});

const ADA = person('ada', 'Ada Lovelace');
const BO = person('bo', 'Bo Ng', { class_status: 'manual', roster_entry_id: 'entry-7' });
const CY = person('cy', 'Cy Young', { grepthink_status: 'registered' });
const DEE = person('dee', 'Dee Dropped', { class_status: 'dropped' });
const TARA = person('tara', 'Tara Singh', { enrollment_role: 'ta' });
const EVE = person('eve', 'Eve Torres', { grepthink_status: 'registered' });

/** What the API answers for each class; a test changes it to what a later read finds. */
let rosters: Record<string, ApiRosterStudent[]>;

/** Runs the clock, and lets what it starts settle. */
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const click = async (el: HTMLElement) => {
  fireEvent.click(el);
  await pass(0);
};

const table = () => screen.getByRole('table', { name: 'Students' });
const names = () => within(table()).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent);
const row = (name: string) => within(within(table()).getByText(name).closest('tr')!);
const inviteDialog = () => screen.getByRole('dialog', { name: 'Send Invitation Emails' });
const question = () => screen.getByRole('alertdialog');
/** Answers the question on screen with its own button. */
const answer = (button: string) => click(within(question()).getByRole('button', { name: button }));
/** The banner that says what was done. */
const banner = () => screen.getByRole('status');
const unsend = () => screen.queryByRole('button', { name: /^Unsend/ });

/** A roster read that answers when the test says. */
const lateRoster = () => deferred<{ students: ApiRosterStudent[]; uploaded_at: string | null }>();

async function openRoster() {
  const view = render(<Roster />, { wrapper: MemoryRouter });
  await pass(0);
  const openClass = async (id: string) => {
    selected.id = id;
    view.rerender(<Roster />);
    await pass(0);
  };
  return { ...view, openClass };
}

async function inviteAll() {
  await click(screen.getByRole('button', { name: /Invite All Not Registered/ }));
  await click(within(inviteDialog()).getByRole('button', { name: 'Send 2 invitations' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  localStorage.clear();
  selected.id = 'c1';
  rosters = { c1: [ADA, BO, CY, DEE, TARA], c2: [EVE] };
  vi.mocked(api.getClassRoster).mockImplementation(async (id) => ({ students: rosters[id], uploaded_at: null }));
  vi.mocked(api.queueInvite).mockResolvedValue({ job_id: 'job-4', send_at: '2026-09-30T12:01:00Z' });
  vi.mocked(api.cancelInvite).mockResolvedValue({ cancelled: true });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Roster — opening a class', () => {
  it("shows the API's message when the roster can't be read, and nothing of it in the next class", async () => {
    vi.mocked(api.getClassRoster).mockRejectedValueOnce(new Error('Roster unavailable'));
    const { openClass } = await openRoster();
    expect(within(screen.getByRole('tabpanel')).getByText(/Roster unavailable/)).toBeInTheDocument();

    await openClass('c2');
    expect(screen.queryByText(/Roster unavailable/)).not.toBeInTheDocument();
    expect(names()).toEqual(['Eve Torres']);
  });

  it('shows every student, whatever was searched or filtered in the last class', async () => {
    const { openClass } = await openRoster();
    const search = () => screen.getByRole('searchbox', { name: 'Search students by name or email' });
    fireEvent.change(search(), { target: { value: 'ada' } });
    await click(screen.getByRole('button', { name: 'Status filter: All Students' }));
    await click(screen.getByRole('menuitemradio', { name: 'Not On Roster' }));

    await openClass('c2');
    expect(search()).toHaveValue('');
    expect(names()).toEqual(['Eve Torres']);
  });
});

describe('Roster — inviting', () => {
  it('opens the window for one student from their row', async () => {
    await openRoster();
    await click(row('Ada Lovelace').getByRole('button', { name: 'Invite' }));

    const chips = within(inviteDialog()).getAllByRole('button', { name: /^Remove / });
    expect(chips.map((chip) => chip.textContent)).toEqual(['ada@ucsc.edu']);
  });

  it('sends the invitations once when Send is pressed twice', async () => {
    const queued = deferred<{ job_id: string; send_at: string }>();
    vi.mocked(api.queueInvite).mockReturnValue(queued.promise);
    await openRoster();
    await inviteAll();
    for (const button of within(inviteDialog()).getAllByRole('button', { name: /Send/ })) await click(button);
    expect(api.queueInvite).toHaveBeenCalledTimes(1);

    queued.resolve({ job_id: 'job-4', send_at: '2026-09-30T12:01:00Z' });
    await pass(0);
    expect(banner()).toHaveTextContent('2 invitations queued.');
  });
});

describe('Roster — inviting everyone who has not registered', () => {
  it('invites students only, and none who dropped', async () => {
    await openRoster();
    await click(screen.getByRole('button', { name: /Invite All Not Registered/ }));

    const chips = within(inviteDialog()).getAllByRole('button', { name: /^Remove / });
    expect(chips.map((chip) => chip.textContent)).toEqual(['ada@ucsc.edu', 'bo@ucsc.edu']);
    await click(within(inviteDialog()).getByRole('button', { name: 'Send 2 invitations' }));

    expect(api.queueInvite).toHaveBeenCalledExactlyOnceWith(
      'c1',
      ['ada@ucsc.edu', 'bo@ucsc.edu'],
      'Join CSE 115C on GrepThink',
      expect.stringContaining('ABC123'),
      expect.stringContaining('data-token="ACCESS_CODE"'),
      [],
      [],
    );
  });

  it('offers Unsend for a minute, then reads the roster again', async () => {
    await openRoster();
    await inviteAll();

    expect(banner()).toHaveTextContent('2 invitations queued.');
    expect(unsend()).toHaveTextContent('Unsend (1:00)');
    await pass(1000);
    expect(unsend()).toHaveTextContent('Unsend (0:59)');
    await pass(58_000);
    expect(unsend()).toHaveTextContent('Unsend (0:01)');
    expect(names()).toContain('Ada Lovelace');

    rosters.c1 = [BO, CY];
    await pass(1000);
    expect(unsend()).toBeNull();
    expect(screen.queryByText('2 invitations queued.')).not.toBeInTheDocument();
    expect(names()).toEqual(['Bo Ng', 'Cy Young']);
  });

  it('takes the invitations back on Unsend', async () => {
    await openRoster();
    await inviteAll();
    await pass(20_000);
    await click(unsend()!);

    expect(api.cancelInvite).toHaveBeenCalledExactlyOnceWith('c1', 'job-4');
    expect(banner()).toHaveTextContent('Invitations cancelled.');
    expect(unsend()).toBeNull();
  });

  it('says why when the invitations could not be taken back', async () => {
    vi.mocked(api.cancelInvite).mockRejectedValue(new ApiError(409, 'Already sent', 'Request failed'));
    await openRoster();
    await inviteAll();
    await click(unsend()!);

    expect(screen.getByRole('alert')).toHaveTextContent('Already sent');
  });

  it('keeps Unsend for its minute while another action says what it did', async () => {
    vi.mocked(api.removeStudentFromClass).mockResolvedValue({ message: 'ok', student_id: 'cy' });
    await openRoster();
    await inviteAll();
    await click(row('Cy Young').getByRole('button', { name: 'Remove' }));
    await answer('Remove');
    expect(screen.getByText('Cy Young removed from the class.')).toBeInTheDocument();
    expect(screen.getByText('2 invitations queued.')).toBeInTheDocument();

    await pass(4000); // the removal's own message has gone
    expect(screen.queryByText('Cy Young removed from the class.')).not.toBeInTheDocument();
    expect(unsend()).toHaveTextContent('Unsend (0:56)');
    await click(unsend()!);
    expect(api.cancelInvite).toHaveBeenCalledExactlyOnceWith('c1', 'job-4');
  });

  it('gives each batch of invitations its own minute and its own Unsend', async () => {
    await openRoster();
    await inviteAll();
    await pass(20_000);
    vi.mocked(api.queueInvite).mockResolvedValueOnce({ job_id: 'job-5' } as Awaited<ReturnType<typeof api.queueInvite>>);
    await inviteAll();
    const buttons = () => screen.getAllByRole('button', { name: /^Unsend/ });
    expect(buttons().map((button) => button.textContent)).toEqual(['Unsend (0:40)', 'Unsend (1:00)']);

    await click(buttons()[0]);
    expect(api.cancelInvite).toHaveBeenCalledExactlyOnceWith('c1', 'job-4');
    expect(buttons().map((button) => button.textContent)).toEqual(['Unsend (1:00)']);
    await pass(60_000);
    expect(unsend()).toBeNull();
  });

  it("unsends the first class's invitations from another class", async () => {
    const { openClass } = await openRoster();
    await inviteAll();
    await openClass('c2');
    await click(unsend()!);

    expect(api.cancelInvite).toHaveBeenCalledExactlyOnceWith('c1', 'job-4');
  });
});

describe('Roster — a reload that ends after another class is opened', () => {
  it("keeps the open class's roster when the other class's invitations go out", async () => {
    const { openClass } = await openRoster();
    await inviteAll();
    await openClass('c2');
    expect(names()).toEqual(['Eve Torres']);

    await pass(60_000);
    expect(unsend()).toBeNull();
    expect(names()).toEqual(['Eve Torres']);
  });

  it.each([
    ['answers', (late: ReturnType<typeof lateRoster>) => late.resolve({ students: [ADA, BO], uploaded_at: null })],
    ['fails', (late: ReturnType<typeof lateRoster>) => late.reject(new Error('Roster unavailable'))],
  ])("keeps the open class's roster when a removal's reload %s late", async (_case, settle) => {
    vi.mocked(api.removeStudentFromClass).mockResolvedValue({ message: 'ok', student_id: 'cy' });
    const { openClass } = await openRoster();
    const late = lateRoster();
    vi.mocked(api.getClassRoster).mockReturnValueOnce(late.promise);
    await click(row('Cy Young').getByRole('button', { name: 'Remove' }));
    await answer('Remove');
    await openClass('c2');
    expect(names()).toEqual(['Eve Torres']);

    settle(late);
    await pass(0);
    expect(screen.queryByText(/Roster unavailable/)).not.toBeInTheDocument();
    expect(names()).toEqual(['Eve Torres']);
  });
});

describe("Roster — a message about a class that is no longer open", () => {
  it('says nothing in another class about a removal whose reload answers late', async () => {
    vi.mocked(api.removeStudentFromClass).mockResolvedValue({ message: 'ok', student_id: 'cy' });
    const { openClass } = await openRoster();
    const late = lateRoster();
    vi.mocked(api.getClassRoster).mockReturnValueOnce(late.promise);
    await click(row('Cy Young').getByRole('button', { name: 'Remove' }));
    await answer('Remove');
    await openClass('c2');
    late.resolve({ students: [ADA, BO], uploaded_at: null });
    await pass(0);

    expect(names()).toEqual(['Eve Torres']);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says nothing in another class about a removal refused late', async () => {
    const refused = deferred<never>();
    vi.mocked(api.removeStudentFromClass).mockReturnValue(refused.promise);
    const { openClass } = await openRoster();
    await click(row('Cy Young').getByRole('button', { name: 'Remove' }));
    await answer('Remove');
    await openClass('c2');
    refused.reject(new ApiError(403, 'Not your class', 'Request failed'));
    await pass(0);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('takes down an error already shown when another class is opened', async () => {
    vi.mocked(api.removeStudentFromClass).mockRejectedValue(new ApiError(403, 'Not your class', 'Request failed'));
    const { openClass } = await openRoster();
    await click(row('Cy Young').getByRole('button', { name: 'Remove' }));
    await answer('Remove');
    expect(within(question()).getByRole('alert')).toHaveTextContent('Not your class');

    await openClass('c2');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Roster — while another class loads', () => {
  it("doesn't offer to invite the last class's students to it", async () => {
    const { openClass } = await openRoster();
    const late = lateRoster();
    vi.mocked(api.getClassRoster).mockReturnValueOnce(late.promise);
    await openClass('c2');
    const invite = () => screen.getByRole('button', { name: /Invite All Not Registered/ });
    expect(invite()).toBeDisabled();

    late.resolve({ students: [EVE, person('fay', 'Fay Wu')], uploaded_at: null });
    await pass(0);
    await click(invite());
    const chips = within(inviteDialog()).getAllByRole('button', { name: /^Remove / });
    expect(chips.map((chip) => chip.textContent)).toEqual(['fay@ucsc.edu']);
  });
});

describe('Roster — taking someone off', () => {
  it.each([
    ['Cancel', () => answer('Cancel')],
    ['Esc', async () => { fireEvent.keyDown(document.activeElement!, { key: 'Escape' }); await pass(0); }],
  ])('asks before removing a student, and sends nothing on %s', async (_how, leave) => {
    await openRoster();
    await click(row('Cy Young').getByRole('button', { name: 'Remove' }));
    expect(question()).toHaveAccessibleName('Remove Cy Young from this class?');
    expect(question()).toHaveAccessibleDescription('They leave their team, and their requests to join one are cancelled.');
    await leave();

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.removeStudentFromClass).not.toHaveBeenCalled();
    expect(names()).toContain('Cy Young');
  });

  it('removes the student, reads the roster again and says who', async () => {
    vi.mocked(api.removeStudentFromClass).mockImplementation(async () => {
      rosters.c1 = [ADA, BO];
      return { message: 'ok', student_id: 'cy' };
    });
    await openRoster();
    await click(row('Cy Young').getByRole('button', { name: 'Remove' }));
    await answer('Remove');

    expect(api.removeStudentFromClass).toHaveBeenCalledExactlyOnceWith('c1', 'cy');
    expect(names()).toEqual(['Ada Lovelace', 'Bo Ng']);
    expect(banner()).toHaveTextContent('Cy Young removed from the class.');
  });

  it.each([
    ['removal', 'removeStudentFromClass', 'Cy Young', 'Remove', 'Remove'],
    ['deletion', 'deleteManualRosterEntry', 'Bo Ng', 'Delete Bo Ng from the roster', 'Delete'],
  ] as const)('keeps the student and the question, and says why, when the %s is refused', async (_what, method, name, button, confirm) => {
    vi.mocked(api[method]).mockRejectedValue(new ApiError(403, 'Not your class', 'Request failed'));
    await openRoster();
    await click(row(name).getByRole('button', { name: button }));
    await answer(confirm);

    expect(within(question()).getByRole('alert')).toHaveTextContent('Not your class');
    expect(api[method]).toHaveBeenCalledTimes(1);
    await answer('Cancel');
    expect(names()).toContain(name);

    // The next question starts without it.
    await click(row(name).getByRole('button', { name: button }));
    expect(within(question()).queryByRole('alert')).toBeNull();
  });

  it("says so, not that the class is empty, when the roster can't be read again", async () => {
    vi.mocked(api.removeStudentFromClass).mockResolvedValue({ message: 'ok', student_id: 'cy' });
    await openRoster();
    vi.mocked(api.getClassRoster).mockRejectedValueOnce(new Error('Roster unavailable'));
    await click(row('Cy Young').getByRole('button', { name: 'Remove' }));
    await answer('Remove');

    expect(within(screen.getByRole('tabpanel')).getByText(/Roster unavailable/)).toBeInTheDocument();
  });

  it('deletes a row added by hand, reads the roster again and says who', async () => {
    vi.mocked(api.deleteManualRosterEntry).mockImplementation(async () => {
      rosters.c1 = [ADA, CY];
      return { message: 'ok', entry_id: 'entry-7' };
    });
    await openRoster();
    await click(row('Bo Ng').getByRole('button', { name: 'Delete Bo Ng from the roster' }));
    expect(question()).toHaveAccessibleName('Delete Bo Ng from the roster?');
    expect(question()).toHaveAccessibleDescription('This cannot be undone.');
    await answer('Delete');

    expect(api.deleteManualRosterEntry).toHaveBeenCalledExactlyOnceWith('c1', 'entry-7');
    expect(names()).toEqual(['Ada Lovelace', 'Cy Young']);
    expect(banner()).toHaveTextContent('Bo Ng removed from the roster.');
  });
});

describe('Roster — adding a student', () => {
  const addDialog = () => screen.queryByRole('dialog', { name: 'Add Student' });

  async function addJane() {
    await openRoster();
    await click(screen.getByRole('button', { name: 'Add Student' }));
    const fill = (label: string, value: string) =>
      fireEvent.change(within(addDialog()!).getByRole('textbox', { name: label }), { target: { value } });
    fill('First Name', 'Jane');
    fill('Last Name', 'Doe');
    fill('Email', 'jdoe@ucsc.edu');
    await click(within(addDialog()!).getByRole('button', { name: 'Add Student' }));
  }

  it('closes the window, lists the student and names them', async () => {
    vi.mocked(api.addManualRosterStudent).mockImplementation(async () => {
      rosters.c1 = [ADA, person('jdoe', 'Jane Doe', { class_status: 'manual' })];
      return { message: 'ok' };
    });
    await addJane();

    expect(api.addManualRosterStudent).toHaveBeenCalledExactlyOnceWith('c1', {
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jdoe@ucsc.edu',
    });
    expect(addDialog()).toBeNull();
    expect(names()).toEqual(['Ada Lovelace', 'Jane Doe']);
    expect(banner()).toHaveTextContent('Jane Doe added to the roster.');
  });

  it('adds the student once when the button is pressed twice', async () => {
    const added = deferred<{ message: string }>();
    vi.mocked(api.addManualRosterStudent).mockReturnValue(added.promise);
    await addJane();
    for (const button of within(addDialog()!).getAllByRole('button', { name: /Add/ })) await click(button);

    expect(api.addManualRosterStudent).toHaveBeenCalledTimes(1);
  });

  it('stays open with what the API said when it refuses, can try again, and opens clean the next time', async () => {
    vi.mocked(api.addManualRosterStudent).mockRejectedValue(
      new ApiError(409, 'Already on this roster', 'Request failed'),
    );
    await addJane();
    expect(within(addDialog()!).getByRole('alert')).toHaveTextContent('Already on this roster');

    await click(within(addDialog()!).getByRole('button', { name: 'Add Student' }));
    expect(api.addManualRosterStudent).toHaveBeenCalledTimes(2);
    await click(within(addDialog()!).getByRole('button', { name: 'Cancel' }));
    await click(screen.getByRole('button', { name: 'Add Student' }));
    expect(within(addDialog()!).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Roster — uploading a file', () => {
  const file = new File(['x'], 'roster.csv', { type: 'text/csv' });
  const ONE_STUDENT = uploadAnswer({ inserted_count: 1, sections: [{ name: null, students: 1 }], replaced: [{ name: null, students: 2 }] });
  const uploadDialog = () => screen.queryByRole('dialog', { name: 'Upload roster.csv?' });
  const press = (button: string) => click(within(uploadDialog()!).getByRole('button', { name: button }));
  const uploads = () => vi.mocked(api.uploadClassRoster).mock.calls;

  const choose = async (container: HTMLElement) => {
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await pass(0);
  };

  async function upload() {
    const view = await openRoster();
    await choose(view.container);
    return view;
  }

  beforeEach(() => {
    vi.mocked(api.previewClassRoster).mockResolvedValue(ONE_STUDENT);
    vi.mocked(api.uploadClassRoster).mockImplementation(async () => {
      rosters.c1 = [EVE];
      return ONE_STUDENT;
    });
  });

  it('asks before it replaces the roster, and shows the new one once the file is in', async () => {
    await upload();
    expect(uploadDialog()).toHaveTextContent('1 student. They replace the current roster (2 students).');
    expect(uploads()).toEqual([]);

    await press('Upload');
    expect(uploads()).toEqual([['c1', file, { removeSections: [] }]]);
    expect(names()).toEqual(['Eve Torres']);
    expect(uploadDialog()).not.toBeInTheDocument();
    expect(banner()).toHaveTextContent('Roster uploaded: 1 student.');
  });

  it('uploads nothing on Cancel, and keeps the roster', async () => {
    await upload();
    await press('Cancel');
    expect(uploads()).toEqual([]);
    expect(names()).toContain('Ada Lovelace');
  });

  it('asks afresh about a file chosen after another one', async () => {
    vi.mocked(api.previewClassRoster).mockRejectedValueOnce(new ApiError(400, 'The file has no email column', 'Request failed'));
    const { container } = await upload();
    expect(within(uploadDialog()!).getByRole('alert')).toHaveTextContent('The file has no email column');
    await press('Cancel');

    await choose(container);
    expect(within(uploadDialog()!).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(uploadDialog()!).getByRole('button', { name: 'Upload' })).toBeEnabled();
  });

  it('closes when another class is opened while the file is being read, and uploads nothing', async () => {
    const asked = deferred<ApiRosterUploadResult>();
    vi.mocked(api.previewClassRoster).mockReturnValue(asked.promise);
    const { openClass } = await upload();
    await openClass('c2');
    expect(uploadDialog()).not.toBeInTheDocument();

    asked.resolve(ONE_STUDENT);
    await pass(0);
    expect(uploadDialog()).not.toBeInTheDocument();
    expect(api.previewClassRoster).toHaveBeenCalledExactlyOnceWith('c1', file, { removeSections: [] });
    expect(uploads()).toEqual([]);
  });

  it("leaves another class's question and roster alone when an upload finishes after it was opened", async () => {
    const { container, openClass } = await upload();
    const uploaded = deferred<ApiRosterUploadResult>();
    vi.mocked(api.uploadClassRoster).mockReturnValueOnce(uploaded.promise);
    await press('Upload');
    await openClass('c2');
    await choose(container);

    uploaded.resolve(ONE_STUDENT);
    await pass(0);
    expect(uploadDialog()).toBeInTheDocument();
    expect(names()).toEqual(['Eve Torres']);
    expect(screen.queryByText(/^Roster uploaded/)).not.toBeInTheDocument();
  });
});
