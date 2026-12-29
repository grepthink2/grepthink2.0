import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiStaffingAssignmentRow, ApiStaffingProjectRank, ApiStaffingStudent } from '@/lib/api';
import { stubMotion } from '@/test/motion';
import Assign from '../Assign';

const classState = vi.hoisted(() => ({ selectedClass: { id: 'class-1', name: 'CSE 115C' } }));
vi.mock('@/lib/classContext', () => ({ useClass: () => classState }));
vi.mock('@/lib/api', () => ({
  api: {
    getStaffingProjectRank: vi.fn(),
    getStaffingStudents: vi.fn(),
    getStaffingAssignments: vi.fn(),
    updateProject: vi.fn(),
    staffingAssign: vi.fn(),
    staffingUnassign: vi.fn(),
  },
}));
import { api } from '@/lib/api';

const rank = (id: string, name: string, team_size: number, num_staff: number): ApiStaffingProjectRank => ({
  project_id: id, project_name: name, team_size, num_staff, availability: team_size - num_staff,
  breadth: 1, depth: 1, strength: 1, breadth_rank: 1, depth_rank: 1, strength_rank: 1, sum_of_ranks: 3, total_rank: 1,
});
const NAMES = ['Ada', 'Ben', 'Cy', 'Zed'];
const student = (name: string): ApiStaffingStudent => ({
  user_id: name.toLowerCase(), user_name: name, user_email: `${name.toLowerCase()}@example.edu`, submitted_at: null,
  taking_115c: true, previous_project_name: null, previous_project_link: null, notes: null, preferences: [],
  work_with: [], dont_work_with: [], assigned_project: null,
});
/** The server's teams: every student, in Robot Arm if they are named. */
const teams = (...inArm: string[]): ApiStaffingAssignmentRow[] => NAMES.map((name) => ({
  user_id: name.toLowerCase(), user_name: name, user_email: null, role: null,
  assigned_project_id: inArm.includes(name) ? 'arm' : null, assigned_project_name: inArm.includes(name) ? 'Robot Arm' : null,
}));

const ROW = 70;
let motion: ReturnType<typeof stubMotion>;
/** Rows are 70px high and seats too, in two columns: jsdom lays nothing out. `scrolledAway` has no row in sight. */
let scrolledAway: string[] = [];

function layOut(this: Element): DOMRect {
  const seat = this.closest('.assignment-panel__seat');
  if (this.matches('.drop-slot__assigned') && seat) {
    return new DOMRect(500, 100 + ROW * Array.from(document.querySelectorAll('.assignment-panel__seat')).indexOf(seat), 400, 60);
  }
  if (this.matches('.returning-student, .assign-page__drop-point')) {
    const { left, top } = (this as HTMLElement).style;
    return new DOMRect(parseFloat(left), parseFloat(top), 400, 60);
  }
  const row = this.closest('.student-item');
  if (row) {
    const id = row.querySelector<HTMLElement>('[data-student-row]')?.dataset.studentRow ?? '';
    const top = scrolledAway.includes(id) ? 5000 : 100 + ROW * NAMES.findIndex((name) => name.toLowerCase() === id);
    return new DOMRect(0, top, 400, 60);
  }
  if (this.matches('.students-panel__list')) return new DOMRect(0, 100, 400, 560);
  return new DOMRect(0, 0, 1000, 768);
}

beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
  scrolledAway = [];
  classState.selectedClass = { id: 'class-1', name: 'CSE 115C' };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(layOut);
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(() => [new DOMRect(0, 0, 1, 1)] as unknown as DOMRectList);
  vi.mocked(api.getStaffingProjectRank).mockResolvedValue({ projects: [rank('arm', 'Robot Arm', 4, 2), rank('pool', 'Tide Pool', 2, 0)] });
  vi.mocked(api.getStaffingStudents).mockResolvedValue({ students: NAMES.map(student) });
  vi.mocked(api.getStaffingAssignments).mockResolvedValue({ assignments: teams('Ada', 'Zed') });
});
afterEach(() => {
  motion.restore();
  vi.restoreAllMocks();
});

const page = () => <MemoryRouter><Assign /></MemoryRouter>;
async function open() {
  const view = render(page());
  await screen.findByRole('button', { name: 'Add a seat' });
  await motion.finish();
  motion.played.length = 0;
  return view;
}
/** Who sits where: a leaving seat is not one. */
const seats = () => Array.from(document.querySelectorAll('.assignment-panel__seat'))
  .filter((seat) => !seat.closest('[inert]'))
  .map((seat) => seat.querySelector('.drop-slot__name')?.textContent ?? null);
const seatOf = (name: string) => screen.getByRole('button', { name: `Remove ${name} from this slot` }).closest<HTMLElement>('.drop-slot__assigned')!;
const rowOf = (name: string) => document.querySelector<HTMLElement>(`[data-student-row="${name.toLowerCase()}"]`)!.closest<HTMLElement>('.student-item')!;
const returning = () => Array.from(document.querySelectorAll<HTMLElement>('.returning-student'));
const add = (name: string) => screen.getByRole('button', { name: `Add ${name} to focused project` });
const take = (name: string) => screen.getByRole('button', { name: `Remove ${name} from this slot` });
/** The glides since the last look, by the text of what moved. */
const glides = () => motion.played.splice(0).map(({ el, frames }) => [el.querySelector('.drop-slot__name, .student-item__name')?.textContent, frames[0]?.translate]);

/** A drag from `card` let go at x, y over `target`, held at its top left corner. */
function dragTo(card: HTMLElement, target: Element, x: number, y: number) {
  const data = new Map<string, string>();
  const dataTransfer = { setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? '' };
  const from = card.getBoundingClientRect();
  const fire = (type: 'dragStart' | 'dragOver' | 'drop', el: Element, clientX: number, clientY: number) => {
    const event = createEvent[type](el, { dataTransfer });
    Object.defineProperties(event, { clientX: { value: clientX }, clientY: { value: clientY } });
    fireEvent(el, event);
  };
  fire('dragStart', card, from.left, from.top);
  fire('dragOver', target, x, y);
  fire('drop', target, x, y);
}

describe('Assign: a student between the list and a seat', () => {
  it('glides from their row to the seat, ringed, and then rests', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(add('Ben'));
    expect(seats()).toEqual(['Ada', 'Zed', 'Ben', null]);
    expect(glides()).toEqual([['Ben', '-500px -70px']]);
    expect(seatOf('Ben')).toHaveClass('gt-moved');
    await motion.finish();
    expect(seatOf('Ben')).not.toHaveClass('gt-moved');
  });

  it('keeps the seat they were dropped on, and comes from the pointer', async () => {
    await open();
    const last = document.querySelectorAll('.drop-slot__placeholder')[1];
    dragTo(rowOf('Ben'), last, 520, 330);
    expect(seats()).toEqual(['Ada', 'Zed', null, 'Ben']);
    expect(glides()).toEqual([['Ben', '20px 20px']]);
    expect(document.querySelector('.assign-page__drop-point')).toBeNull();
  });

  it('goes back to their row over the list, and the seats below glide up', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(take('Ada'));
    expect(seats()).toEqual(['Zed', null, null, null]);
    expect(glides()).toEqual([['Zed', '0px 70px'], ['Ada', '500px 0px']]);
    expect(returning()[0]).toHaveClass('gt-moved');
    expect(returning()[0]).toHaveAttribute('aria-hidden', 'true');
    await motion.finish(); // the glide
    expect(returning()[0]).toHaveAttribute('inert');
    await motion.finish(); // the fade
    expect(returning()).toEqual([]);
    expect(rowOf('Ada')).toHaveAttribute('data-reorder-id', 'ada');
  });

  it('fades where they sat when their row is out of sight, and the rest glide', async () => {
    const user = userEvent.setup();
    await open();
    scrolledAway = ['ada'];
    await user.click(take('Ada'));
    expect(glides()).toEqual([['Zed', '0px 70px']]);
    expect(returning()[0]).toHaveStyle({ left: '500px', top: '100px' });
    await waitFor(() => expect(returning()[0]).toHaveClass('returning-student--leaving'));
    await motion.finish();
    expect(returning()).toEqual([]);
  });

  it('takes a second student while the first is still moving, and one on the way back again', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(add('Ben'));
    await user.click(add('Cy'));
    expect(seats()).toEqual(['Ada', 'Zed', 'Ben', 'Cy']);
    expect(seatOf('Cy')).toHaveClass('gt-moved');
    expect(seatOf('Ben')).not.toHaveClass('gt-moved');
    await user.click(take('Ben'));
    expect(returning()).toHaveLength(1);
    expect(screen.getByText('3 / 4')).toBeInTheDocument();
    await user.click(add('Ben'));
    expect(returning()).toEqual([]);
    expect(seats()).toEqual(['Ada', 'Zed', 'Cy', 'Ben']);
  });

  it('moves nothing on another project', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByPlaceholderText('Search projects...'));
    await user.click(screen.getByRole('button', { name: /Tide Pool/ }));
    expect(seats()).toEqual([null, null]);
    expect(motion.played).toEqual([]);
  });

  it('puts every student back where the server has them when a save is refused half-way', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(add('Ben'));
    await user.click(add('Cy'));
    await motion.finish();
    vi.mocked(api.staffingAssign).mockResolvedValueOnce({ project_id: 'arm', user_id: 'ben', role: 'member', previous_project_ids: [] })
      .mockRejectedValueOnce(new Error('The team is full'));
    vi.mocked(api.getStaffingAssignments).mockResolvedValue({ assignments: teams('Ada', 'Ben', 'Zed') });
    motion.played.length = 0;
    await user.click(screen.getByRole('button', { name: 'Save assignments' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The team is full');
    await waitFor(() => expect(seats()).toEqual(['Ada', 'Ben', 'Zed', null]));
    expect(glides()).toEqual(expect.arrayContaining([['Ben', '0px 70px'], ['Zed', '0px -70px'], ['Cy', '500px 70px']]));
    expect(document.querySelector('.gt-moved')).toBeNull();
  });
});

describe('Assign: what is left behind', () => {
  it('moves focus to the student who takes the place of a removed one, and to Add Seat after the last', async () => {
    const user = userEvent.setup();
    await open();
    take('Ada').focus();
    await user.keyboard('{Enter}');
    expect(take('Zed')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Add a seat' })).toHaveFocus();
  });

  it('keeps no returning card for a class that was left', async () => {
    const user = userEvent.setup();
    const { rerender } = await open();
    await user.click(take('Ada'));
    expect(returning()).toHaveLength(1);
    for (const id of ['class-2', 'class-1']) {
      classState.selectedClass = { id, name: id };
      rerender(page());
      await screen.findByRole('button', { name: 'Add a seat' });
      expect(returning()).toEqual([]);
    }
  });

  it('drops the card of a student the server has put back in a seat', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(take('Ada'));
    vi.mocked(api.staffingUnassign).mockRejectedValue(new Error('Not now'));
    await user.click(screen.getByRole('button', { name: 'Save assignments' }));
    await waitFor(() => expect(seats()).toEqual(['Ada', 'Zed', null, null]));
    expect(returning()).toEqual([]);
    expect(document.querySelectorAll('[data-reorder-id="ada"]')).toHaveLength(1);
  });

  it('leaves another class alone when a save ends after the switch', async () => {
    const user = userEvent.setup();
    const { rerender } = await open();
    await user.click(add('Ben'));
    let saved = (): void => undefined;
    vi.mocked(api.staffingAssign).mockReturnValue(new Promise((resolve) => {
      saved = () => resolve({ project_id: 'arm', user_id: 'ben', role: 'member', previous_project_ids: [] });
    }));
    await user.click(screen.getByRole('button', { name: 'Save assignments' }));
    vi.mocked(api.getStaffingAssignments).mockResolvedValue({ assignments: teams('Cy') });
    classState.selectedClass = { id: 'class-2', name: 'CSE 115D' };
    rerender(page());
    await waitFor(() => expect(seats()).toEqual(['Cy', null, null, null]));
    const reads = vi.mocked(api.getStaffingAssignments).mock.calls.length;
    await act(async () => saved());
    expect(api.getStaffingAssignments).toHaveBeenCalledTimes(reads);
    expect(screen.queryByText('Assignments saved and applied.')).not.toBeInTheDocument();
  });

  it('shows no students of the last class when the next one fails to load', async () => {
    const { rerender } = await open();
    vi.mocked(api.getStaffingStudents).mockRejectedValue(new Error('No answer'));
    classState.selectedClass = { id: 'class-2', name: 'CSE 115D' };
    rerender(page());
    expect(await screen.findByRole('alert')).toHaveTextContent('No answer');
    expect(document.querySelector('.student-item')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save assignments' })).toBeDisabled();
  });
});

describe('Assign: seats', () => {
  it('folds a seat in and out at the end, and turns round when pressed quickly', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateProject).mockResolvedValue({ message: '', project: { id: 'arm', class_id: 'class-1', name: 'Robot Arm', created_by: 'i', created_at: '' } });
    await open();
    const folds = () => Array.from(document.querySelectorAll('.assignment-panel__seats > *'));
    const last = folds()[3];
    await user.click(screen.getByRole('button', { name: 'Remove a seat' }));
    expect(seats()).toEqual(['Ada', 'Zed', null]);
    expect(folds()[3]).toBe(last);
    await user.click(screen.getByRole('button', { name: 'Add a seat' }));
    expect(seats()).toEqual(['Ada', 'Zed', null, null]);
    expect(folds()).toHaveLength(4);
    expect(folds()[3]).toBe(last);
    await user.click(screen.getByRole('button', { name: 'Remove a seat' }));
    await motion.finish();
    expect(folds()).toHaveLength(3);
  });

  it('shows every student of a team made smaller than them', async () => {
    vi.mocked(api.getStaffingProjectRank).mockResolvedValue({ projects: [rank('arm', 'Robot Arm', 1, 2)] });
    await open();
    expect(seats()).toEqual(['Ada', 'Zed']);
    expect(screen.getByRole('button', { name: 'Remove a seat' })).toBeDisabled();
  });
});

describe('Assign: a row', () => {
  it('fades the quick-add buttons as the team fills up, and keeps their place', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(add('Ben'));
    await motion.finish();
    const button = add('Cy');
    vi.mocked(api.updateProject).mockResolvedValue({ message: '', project: { id: 'arm', class_id: 'class-1', name: 'Robot Arm', created_by: 'i', created_at: '' } });
    await user.click(screen.getByRole('button', { name: 'Remove a seat' }));
    expect(button).toBeInTheDocument();
    expect(button).toHaveClass('student-item__quick-add--leaving');
    expect(button).toHaveAttribute('inert');
    const place = button.parentElement;
    await motion.finish();
    expect(button).not.toBeInTheDocument();
    expect(place).toBeInTheDocument();
  });

  it('names the project at once, over the figures as they fade', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(add('Ben'));
    const row = within(rowOf('Ben'));
    expect(row.getByRole('button', { name: /Ben ben@example.edu Robot Arm/ })).toBeInTheDocument();
    expect(row.getByText('0/5')).toBeInTheDocument();
    await motion.finish();
    expect(row.queryByText('0/5')).not.toBeInTheDocument();
  });

  it('folds its details', async () => {
    const user = userEvent.setup();
    await open();
    const button = within(rowOf('Ben')).getByRole('button', { name: /ben@example.edu/ });
    await user.click(button);
    expect(rowOf('Ben').querySelector('.gt-fold')).toHaveAttribute('data-folding');
    await motion.finish();
    await user.click(button);
    expect(within(rowOf('Ben')).getByText('Taking CSE 115C', { selector: 'h4' })).toBeInTheDocument();
    await motion.finish();
    expect(within(rowOf('Ben')).queryByText('Taking CSE 115C', { selector: 'h4' })).not.toBeInTheDocument();
  });
});

describe('Assign: arriving', () => {
  const arrivals = () => motion.played.splice(0).filter(({ el, frames }) => el.matches('.student-item') && frames[0]?.opacity === 0).length;

  it('plays the list once: not for a search or a save, and again for another class', async () => {
    const user = userEvent.setup();
    const { rerender } = render(page());
    await screen.findByRole('button', { name: 'Add a seat' });
    expect(arrivals()).toBe(4);

    await user.type(screen.getByPlaceholderText('Search students...'), 'be');
    await user.clear(screen.getByPlaceholderText('Search students...'));
    await user.click(screen.getByRole('button', { name: 'Save assignments' }));
    await screen.findByText('Assignments are already up to date with the server.');
    expect(arrivals()).toBe(0);

    classState.selectedClass = { id: 'class-2', name: 'CSE 115D' };
    rerender(page());
    expect(arrivals()).toBe(0);
    await screen.findByRole('button', { name: 'Add a seat' });
    expect(arrivals()).toBe(4);
  });
});

describe('Assign: messages', () => {
  it('says the draft, then the save, in one alert that never folds between them', async () => {
    const user = userEvent.setup();
    await open();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await user.click(add('Ben'));
    const alert = screen.getByRole('status');
    expect(alert).toHaveTextContent('You have unsaved placements.');

    let saved = (): void => undefined;
    vi.mocked(api.staffingAssign).mockReturnValue(new Promise((resolve) => {
      saved = () => resolve({ project_id: 'arm', user_id: 'ben', role: 'member', previous_project_ids: [] });
    }));
    vi.mocked(api.getStaffingAssignments).mockResolvedValue({ assignments: teams('Ada', 'Ben', 'Zed') });
    await user.click(screen.getByRole('button', { name: 'Save assignments' }));
    expect(screen.getByRole('status')).toBe(alert);
    await act(async () => saved());
    await waitFor(() => expect(alert).toHaveTextContent('Assignments saved and applied.'));
    expect(alert).toBeInTheDocument();
    expect(alert.closest('[inert]')).toBeNull();
  });
});

describe('Assign: the project search', () => {
  it('stays while it is filtered, and goes on showing what was found as it leaves', async () => {
    const user = userEvent.setup();
    await open();
    const field = screen.getByPlaceholderText('Search projects...');
    await user.click(field);
    const panel = screen.getByRole('listbox').parentElement;
    await user.type(field, 'tide');
    expect(screen.getByRole('listbox').parentElement).toBe(panel);
    expect(field).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(panel).toHaveAttribute('inert');
    expect(panel).toHaveTextContent('Tide Pool');
    expect(panel).not.toHaveTextContent('Robot Arm');
    await motion.finish();
    expect(panel).not.toBeInTheDocument();
  });

  it('closes on Esc', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByPlaceholderText('Search projects...'));
    await user.keyboard('{Escape}');
    await motion.finish();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
