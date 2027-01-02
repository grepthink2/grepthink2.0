/** What moves on the Roster page: rows that arrive, join and leave, the banner's fold, the questions and the row's menu. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRosterStudent } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';
import { uploadAnswer } from '@/test/rosterUpload';

const selected = vi.hoisted(() => ({ id: 'c1' }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: { id: selected.id, name: 'CSE 115C', course_code: 'ABC123' } }),
  useSelectedClassRole: () => 'instructor',
}));
vi.mock('@/lib/api', () => ({
  ApiError: class extends Error {},
  api: {
    getClassRoster: vi.fn(),
    removeStudentFromClass: vi.fn(),
    deleteManualRosterEntry: vi.fn(),
    addManualRosterStudent: vi.fn(),
    previewClassRoster: vi.fn(),
    uploadClassRoster: vi.fn(),
    queueInvite: vi.fn(),
  },
}));
// Charts are not what is under test, and recharts needs a layout engine.
vi.mock('@features/app/components/Roster/PieCharts', () => ({ default: () => null }));

import { api } from '@/lib/api';
import Roster from '../Roster';

const person = (n: number, rest: Partial<ApiRosterStudent> = {}): ApiRosterStudent => ({
  id: `u${n}`,
  name: `Student ${String(n).padStart(2, '0')}`,
  email: `s${n}@example.edu`,
  class_status: 'enrolled',
  grepthink_status: 'registered',
  enrollment_role: 'student',
  projects: [],
  ...rest,
});
const manual = (n: number) => person(n, { class_status: 'manual', grepthink_status: 'not_registered', roster_entry_id: `e${n}` });
const people = (count: number) => Array.from({ length: count }, (_, i) => person(i + 1));

let roster: ApiRosterStudent[];
let motion: ReturnType<typeof stubMotion>;

const table = () => screen.getByRole('table', { name: 'Students' });
const rows = () => Array.from(table().querySelectorAll('tbody tr'));
const row = (name: string) => within(table()).getByText(name).closest('tr')!;
/** The rows that have moved so far, by name, and then none. */
const played = () => {
  const names = motion.played.filter(({ el }) => el.matches('tbody tr')).map(({ el }) => el.querySelector('td')!.textContent);
  motion.played.length = 0;
  return names;
};
/** Lets what has been answered reach the page. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const click = async (el: HTMLElement) => {
  fireEvent.click(el);
  await settle();
};
const answer = (button: string) => click(within(screen.getByRole('alertdialog')).getByRole('button', { name: button }));

/** Chooses a file, and uploads it once it has been read. */
async function upload(container: HTMLElement) {
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File(['x'], 'r.csv')] } });
  await settle();
  await click(within(screen.getByRole('dialog', { name: 'Upload r.csv?' })).getByRole('button', { name: 'Upload' }));
}

async function openRoster() {
  const view = render(<Roster />, { wrapper: MemoryRouter });
  await settle();
  return view;
}

/** Opens the page, with its rows' arrival over. */
async function openAtRest() {
  const view = await openRoster();
  await motion.finish();
  motion.played.length = 0;
  return view;
}

async function remove(name: string) {
  await click(within(row(name)).getByRole('button', { name: 'Remove' }));
  await answer('Remove');
}

beforeEach(() => {
  motion = stubMotion();
  selected.id = 'c1';
  localStorage.clear();
  roster = people(3);
  // Every element has a box, 40px under the last row's.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box(this: Element) {
    const at = this.matches('tbody tr') ? Array.from(this.parentElement!.children).indexOf(this) : 0;
    return new DOMRect(0, at * 40, 100, 40);
  });
  vi.mocked(api.getClassRoster).mockImplementation(async () => ({ students: roster, uploaded_at: null }));
  vi.mocked(api.removeStudentFromClass).mockImplementation(async (_class, id) => {
    roster = roster.filter((student) => student.id !== id);
    return { message: 'ok', student_id: id };
  });
  vi.mocked(api.deleteManualRosterEntry).mockImplementation(async (_class, id) => {
    roster = roster.filter((student) => student.roster_entry_id !== id);
    return { message: 'ok', entry_id: id };
  });
});
afterEach(() => {
  motion.restore();
  vi.restoreAllMocks();
});

describe('Roster — the rows arriving', () => {
  it('play once when a class opens, and not on a search, a filter or a page', async () => {
    roster = people(30);
    await openRoster();
    // Those in or near the window (768px): the rest of the page of 25 is there without moving.
    const first = played();
    expect(first[0]).toBe('Student 01');
    expect(first.length).toBeGreaterThan(15);
    expect(first.length).toBeLessThan(25);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Student 0' } });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    await click(screen.getByRole('button', { name: /^Status filter/ }));
    await click(screen.getByRole('menuitemradio', { name: 'Not On Roster' }));
    await click(screen.getByRole('button', { name: /^Status filter/ }));
    await click(screen.getByRole('menuitemradio', { name: 'All Students' }));
    await click(screen.getByRole('button', { name: /Next/ }));
    expect(played()).toEqual([]);
    expect(rows()).toHaveLength(5);
  });

  it('glide to their new places on a sort, and fade in when they were not in view', async () => {
    roster = people(30);
    await openAtRest();
    await click(within(table()).getByRole('button', { name: /Email/ }));

    // By email the order is s1, s10 to s19, s2, s20 to s29, s3: the window held the first 22 rows.
    const frames = (name: string) => motion.played.filter(({ el }) => el === row(name)).map((move) => move.frames);
    expect(frames('Student 01')).toEqual([]);
    expect(frames('Student 10')).toEqual([[{ offset: 0, translate: '0px 320px' }]]);
    expect(frames('Student 02')).toEqual([[{ offset: 0, translate: '0px -400px' }]]);
    expect(frames('Student 26')).toEqual([[{ offset: 0, opacity: 0 }]]);
    // The last row on the page is far below the window: it is there without moving.
    expect(frames('Student 04')).toEqual([]);
  });

  it("plays the next class's rows, not the last one's while it loads", async () => {
    const view = await openAtRest();
    const late = deferred<{ students: ApiRosterStudent[]; uploaded_at: string | null }>();
    vi.mocked(api.getClassRoster).mockReturnValueOnce(late.promise);
    selected.id = 'c2';
    view.rerender(<Roster />);
    await settle();
    expect(played()).toEqual([]);

    late.resolve({ students: [person(40), person(41)], uploaded_at: null });
    await settle();
    expect(played()).toEqual(['Student 40', 'Student 41']);
  });
});

describe('Roster — a row that leaves or joins', () => {
  it('stays in its place, inert, until it has faded, and then the rows under it glide', async () => {
    await openAtRest();
    await remove('Student 02');

    expect(rows()).toHaveLength(3);
    expect(row('Student 02')).toHaveAttribute('inert');
    expect(played()).toEqual([]);

    await motion.finish();
    expect(rows().map((el) => el.querySelector('td')!.textContent)).toEqual(['Student 01', 'Student 03']);
    expect(motion.played.find(({ el }) => el === row('Student 03'))?.frames).toEqual([{ offset: 0, translate: '0px 40px' }]);
  });

  it('fades in alone when a student is added', async () => {
    vi.mocked(api.addManualRosterStudent).mockImplementation(async () => {
      roster = [...roster, manual(4)];
      return { message: 'ok' };
    });
    await openAtRest();
    await click(screen.getByRole('button', { name: 'Add Student' }));
    const dialog = screen.getByRole('dialog', { name: 'Add Student' });
    for (const [label, value] of [['First Name', 'Student'], ['Last Name', '04'], ['Email', 's4@example.edu']]) {
      fireEvent.change(within(dialog).getByRole('textbox', { name: label }), { target: { value } });
    }
    await click(within(dialog).getByRole('button', { name: 'Add Student' }));

    expect(motion.played.filter(({ el }) => el.matches('tbody tr')).map(({ el, frames }) => [el, frames]))
      .toEqual([[row('Student 04'), [{ offset: 0, opacity: 0 }]]]);
    // The window leaves with its words in it.
    expect(dialog).toHaveAttribute('inert');
    expect(within(dialog).getByLabelText('Last Name')).toHaveValue('04');
  });

  it("keeps the row of someone removed who is still on the registrar's list", async () => {
    vi.mocked(api.removeStudentFromClass).mockImplementation(async (_class, id) => {
      roster = roster.map((student) => (student.id === id
        ? { ...student, id: student.email, grepthink_status: 'not_registered' } : student));
      return { message: 'ok', student_id: id };
    });
    await openAtRest();
    const before = row('Student 02');
    await remove('Student 02');

    expect(row('Student 02')).toBe(before);
    expect(before).not.toHaveAttribute('inert');
    expect(within(before).getByRole('button', { name: 'Invite' })).toBeInTheDocument();
  });

  it('shows the page before, at once, when the last page has lost its only row', async () => {
    roster = people(26);
    await openAtRest();
    await click(screen.getByRole('button', { name: /Next/ }));
    expect(rows()).toHaveLength(1);
    await remove('Student 26');

    expect(rows()).toHaveLength(25);
    expect(screen.queryByRole('row', { name: /Student 26/ })).toBeNull();
    expect(played()).toEqual([]);
  });

  it('says the list is empty only once the last row has gone', async () => {
    roster = [person(1)];
    await openAtRest();
    await remove('Student 01');
    const panel = within(screen.getByRole('tabpanel'));
    expect(within(table()).getByText('Student 01')).toBeInTheDocument();

    await motion.finish();
    expect(panel.queryByRole('table')).toBeNull();
    expect(panel.getAllByText('No students match the current filter.').length).toBeGreaterThan(0);
  });
});

describe('Roster — the cards on a phone, and lists that change under the rows', () => {
  const cards = () => Array.from(document.querySelectorAll('[role="tabpanel"]:not([hidden]) .roster-list__mobile-card'));

  it('keeps a row added by hand and a listed one of the same person apart, in both lists', async () => {
    roster = [person(1), { ...manual(2), name: 'Dana Manual' }, { ...person(2), name: 'Dana Registrar' }];
    await openAtRest();
    expect(rows()).toHaveLength(3);
    expect(cards().map((card) => card.querySelector('.roster-list__td-name')!.textContent))
      .toEqual(['Dana Manual', 'Dana Registrar', 'Student 01']);
    expect(cards()[0].querySelector('[data-delete]')).not.toBeNull();

    await click(within(row('Dana Manual')).getByRole('button', { name: /^Delete/ }));
    await answer('Delete');
    expect(row('Dana Manual')).toHaveAttribute('inert');
    expect(row('Dana Registrar')).not.toHaveAttribute('inert');
    await motion.finish();
    expect(rows()).toHaveLength(2);
    expect(cards()).toHaveLength(2);
  });

  it("folds a removed card with the gap under it", async () => {
    await openAtRest();
    const card = cards()[1];
    await remove('Student 02');
    const gap = card.closest('.roster-list__mobile-row')!;
    expect(gap.closest('.gt-fold__content')).toHaveAttribute('inert');
    await motion.finish();
    expect(card).not.toBeInTheDocument();
  });

  it('swaps the rows at once, with nothing gliding, when a file replaces most of them', async () => {
    roster = people(24);
    const answer = uploadAnswer({ sections: [{ name: null, students: 2 }] });
    vi.mocked(api.previewClassRoster).mockResolvedValue(answer);
    vi.mocked(api.uploadClassRoster).mockImplementation(async () => {
      roster = [person(24), person(25)];
      return answer;
    });
    const { container } = await openAtRest();
    await upload(container);
    expect(rows()).toHaveLength(2);
    expect(played()).toEqual([]);
  });

  it('says there are no TAs only once the last one has gone', async () => {
    roster = [person(1), person(9, { enrollment_role: 'ta', name: 'Tara Singh' })];
    await openAtRest();
    await click(screen.getByRole('tab', { name: /TAs/ }));
    await click(within(screen.getByRole('table', { name: 'TAs' })).getByRole('button', { name: 'Remove' }));
    await answer('Remove');
    expect(screen.getByRole('table', { name: 'TAs' })).toHaveTextContent('Tara Singh');
    expect(screen.queryByText('No TAs yet')).toBeNull();
    await motion.finish();
    expect(screen.queryByRole('table', { name: 'TAs' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'No TAs yet' })).toBeInTheDocument();
  });
});

describe('Roster — the question before a change', () => {
  it('keeps the name while it leaves', async () => {
    await openAtRest();
    await click(within(row('Student 02')).getByRole('button', { name: 'Remove' }));
    const dialog = screen.getByRole('alertdialog');
    await answer('Cancel');

    expect(dialog).toHaveAttribute('inert');
    expect(dialog).toHaveTextContent('Remove Student 02 from this class?');
    await motion.finish();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it("gives focus back to the row's button on Cancel, and to the heading when the row has gone", async () => {
    await openAtRest();
    const button = within(row('Student 02')).getByRole('button', { name: 'Remove' });
    button.focus();
    await click(button);
    await answer('Cancel');
    expect(button).toHaveFocus();

    // jsdom lets an inert button take focus; a browser does not.
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function guarded(this: HTMLElement, options) {
      if (!this.closest('[inert]')) focus.call(this, options);
    });
    await click(button);
    await answer('Remove');
    expect(screen.getByRole('heading', { name: 'Roster Count' })).toHaveFocus();
  });

  it('does it once when Confirm is pressed twice', async () => {
    const removed = deferred<{ message: string; student_id: string }>();
    vi.mocked(api.removeStudentFromClass).mockClear().mockReturnValue(removed.promise);
    await openAtRest();
    await remove('Student 02');
    await answer('Removing…');

    expect(api.removeStudentFromClass).toHaveBeenCalledTimes(1);
  });
});

describe("Roster — the row's menu", () => {
  const openMenu = (name: string) => {
    fireEvent.contextMenu(row(name), { clientX: 30, clientY: 50 });
    return screen.getByRole('menu', { name: `Actions for ${name}` });
  };

  it("opens where the pointer is, asks before it deletes, and goes back to the row's own button", async () => {
    roster = [person(1), manual(2)];
    await openAtRest();
    const menu = openMenu('Student 02');
    expect(menu.closest('[style]')).toHaveStyle({ top: '50px', left: '30px' });
    expect(within(menu).getByRole('menuitem', { name: 'Delete' })).toHaveFocus();

    await click(within(menu).getByRole('menuitem', { name: 'Delete' }));
    expect(menu).toBeInTheDocument();
    expect(menu.closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('alertdialog', { name: 'Delete Student 02 from the roster?' })).toBeInTheDocument();
    await answer('Cancel');
    expect(within(row('Student 02')).getByRole('button', { name: 'Delete Student 02 from the roster' })).toHaveFocus();
    expect(api.deleteManualRosterEntry).not.toHaveBeenCalled();
  });

  it('closes on Esc, which gives focus back, and when the page scrolls', async () => {
    roster = [person(1), manual(2)];
    await openAtRest();
    const search = screen.getByRole('searchbox');
    search.focus();
    openMenu('Student 02');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(search).toHaveFocus();
    await motion.finish();
    expect(screen.queryByRole('menu')).toBeNull();

    openMenu('Student 02');
    fireEvent.scroll(window);
    await motion.finish();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('is not offered for a student the registrar listed', async () => {
    await openAtRest();
    fireEvent.contextMenu(row('Student 01'));
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('Roster — the messages above the list', () => {
  it('keep their words while they fold away', async () => {
    const answer = uploadAnswer({ sections: [{ name: null, students: 3 }], skipped_rows: [{ row: 5, name: null }] });
    vi.mocked(api.previewClassRoster).mockResolvedValue(answer);
    vi.mocked(api.uploadClassRoster).mockResolvedValue(answer);
    const { container } = await openAtRest();
    await upload(container);
    await motion.finish();
    for (const words of ['Roster uploaded: 3 students.', '1 row was skipped: no email']) {
      const message = screen.getByText(words);
      await click(within(message.closest<HTMLElement>('[role="status"]')!).getByRole('button', { name: 'Dismiss' }));
      expect(message).toBeInTheDocument();
      expect(message.closest('[inert]')).not.toBeNull();
      await motion.finish();
      expect(message).not.toBeInTheDocument();
    }
  });

  it('starts to fold as the time to unsend ends, with the button in it that can no longer be pressed', async () => {
    roster = [person(1, { grepthink_status: 'not_registered' })];
    vi.mocked(api.queueInvite).mockResolvedValue({ job_id: 'j1', send_at: '2026-09-30T12:01:00Z' });
    await openAtRest();
    vi.useFakeTimers();
    try {
      const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
      fireEvent.click(screen.getByRole('button', { name: /Invite All/ }));
      await pass(0);
      fireEvent.click(screen.getByRole('button', { name: 'Send 1 invitation' }));
      await pass(59_000);
      const unsend = screen.getByRole('button', { name: 'Unsend (0:01)' });
      expect(unsend.closest('[inert]')).toBeNull();
      await pass(1000);
      expect(unsend).toBeInTheDocument();
      expect(unsend.closest('[inert]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
    await motion.finish();
    await waitFor(() => expect(screen.queryByText('1 invitation queued.')).toBeNull());
  });
});
