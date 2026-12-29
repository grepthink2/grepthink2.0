/** TA Management: a person moves from one list to the other, and removing a TA asks first. */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClassTA, ApiStudent } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const ctx = vi.hoisted(() => ({ selectedClass: { id: 'c1' } }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ selectedClass: ctx.selectedClass }) }));
vi.mock('@/lib/api', () => ({
  api: {
    getClassStudents: vi.fn(),
    getClassProjects: vi.fn(),
    getClassTAs: vi.fn(),
    promoteToTA: vi.fn(),
    demoteTA: vi.fn(),
    setTALateWindowPermission: vi.fn(),
    assignProjectTA: vi.fn(),
  },
}));

import { api } from '@/lib/api';
import TAManagement from '../TAManagement';

const student = (id: string, first: string): ApiStudent =>
  ({ id, first_name: first, last_name: 'Lee', email: `${id}@ucsc.edu` }) as ApiStudent;
const PEOPLE = [student('u1', 'Tara'), student('u2', 'Ann'), student('u3', 'Bo')];
const ta = ({ id, first_name }: ApiStudent): ApiClassTA => ({
  id,
  name: `${first_name} Lee`,
  email: `${id}@ucsc.edu`,
  projects: teams.get(id) ?? [],
  can_extend_deadlines: false,
  late_windows_opened: 0,
});
/** What the API holds. */
let tas: string[];
let teams: Map<string, ApiClassTA['projects']>;

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
  // Rows take 40px each, and the second list is 200px to the right: jsdom lays nothing out.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (!this.dataset.reorderId) return { left: 0, top: 0, bottom: 0 } as DOMRect;
    const top = Array.from(this.parentElement!.children).indexOf(this) * 40;
    return { left: this.classList.contains('ta-card') ? 0 : 200, top, bottom: top + 40 } as DOMRect;
  });
  ctx.selectedClass = { id: 'c1' };
  tas = ['u1'];
  teams = new Map([['u1', [{ id: 'p1', name: 'Trailhead' }, { id: 'p2', name: 'Lumen' }]]]);
  vi.mocked(api.getClassStudents).mockResolvedValue({ students: PEOPLE });
  vi.mocked(api.getClassProjects).mockResolvedValue({ projects: [] });
  vi.mocked(api.getClassTAs).mockImplementation(async () => ({
    tas: tas.map((id) => ta(PEOPLE.find((s) => s.id === id)!)),
  }));
  vi.mocked(api.promoteToTA).mockImplementation(async (_class, id) => {
    tas = [...tas, id];
    return {} as never;
  });
  vi.mocked(api.demoteTA).mockImplementation(async (_class, id) => {
    tas = tas.filter((other) => other !== id);
    return {} as never;
  });
});
afterEach(() => {
  motion.restore();
  vi.restoreAllMocks();
});

async function open() {
  const view = render(<TAManagement />);
  await screen.findByText('Tara Lee');
  return { user: userEvent.setup(), ...view };
}
const row = (name: string) => screen.getByText(`${name} Lee`).closest('li')!;
const isTa = (name: string) => row(name).classList.contains('ta-card');
const make = (name: string) => within(row(name)).getByRole('button', { name: 'Make TA' });
const remove = (name: string) => within(row(name)).getByRole('button', { name: 'Remove TA' });
const arrivals = () => motion.played.filter(({ el, frames }) => el.matches('li') && frames[0]?.opacity === 0);
const dialog = () => screen.queryByRole('alertdialog');

describe('TA Management: the lists', () => {
  it('arrive once: not again after a promotion, and not for a search', async () => {
    const { user } = await open();
    expect(arrivals()).toHaveLength(3);
    await user.click(make('Ann'));
    await waitFor(() => expect(isTa('Ann')).toBe(true));
    await user.type(screen.getByPlaceholderText('Search students'), 'b');
    expect(arrivals()).toHaveLength(3);
  });

  it('never show the last class’s people under another class', async () => {
    const { rerender } = await open();
    const next = deferred<{ tas: ApiClassTA[] }>();
    vi.mocked(api.getClassTAs).mockReturnValue(next.promise);
    ctx.selectedClass = { id: 'c2' };
    rerender(<TAManagement />);
    expect(screen.queryByText('Tara Lee')).toBeNull();
    next.resolve({ tas: [] });
    await screen.findByText('Tara Lee');
  });

  it('stay on screen while a promotion is read back, and then ring only the one who moved', async () => {
    const { user } = await open();
    const reload = deferred<{ tas: ApiClassTA[] }>();
    vi.mocked(api.getClassTAs).mockReturnValueOnce(reload.promise);
    await user.click(make('Ann'));
    await waitFor(() => expect(api.getClassTAs).toHaveBeenCalledTimes(2));
    expect(row('Tara')).toBeInTheDocument();
    expect(make('Ann')).toBeDisabled();
    expect(make('Bo')).toBeEnabled();

    reload.resolve({ tas: [ta(PEOPLE[0]), ta(PEOPLE[1])] });
    await waitFor(() => expect(isTa('Ann')).toBe(true));
    expect(Array.from(document.querySelectorAll('.gt-moved'))).toEqual([row('Ann')]);
    // From where Ann's row was, and after Bo's has started to close the gap.
    const played = (name: string) => motion.played.filter(({ el }) => el === row(name)).at(-1)!;
    expect(played('Ann').frames).toEqual([{ offset: 0, translate: '200px -40px' }]);
    expect(played('Bo').frames).toEqual([{ offset: 0, translate: '0px 40px' }]);
    expect(played('Ann').timing.delay).toBeGreaterThan(0);
    await motion.finish();
    expect(document.querySelector('.gt-moved')).toBeNull();
    expect(remove('Ann')).toBeEnabled();
  });

  it('fades an unassigned team out in its place', async () => {
    const { user } = await open();
    vi.mocked(api.assignProjectTA).mockImplementation(async () => {
      teams.set('u1', [{ id: 'p2', name: 'Lumen' }]);
      return {} as never;
    });
    await user.click(screen.getByRole('button', { name: 'Unassign from Trailhead' }));
    await waitFor(() => expect(screen.getByText('Trailhead').closest('[inert]')).not.toBeNull());
    expect(screen.getByText('Lumen').closest('[inert]')).toBeNull();
    await motion.finish();
    expect(screen.queryByText('Trailhead')).toBeNull();
  });
});

describe('TA Management: a promotion and a removal in flight', () => {
  it('offers no removal until the promotion has been read back, whatever else is answered first', async () => {
    const { user } = await open();
    const [ann, bo] = [deferred<never>(), deferred<never>()];
    vi.mocked(api.promoteToTA).mockReturnValueOnce(ann.promise).mockReturnValueOnce(bo.promise);
    await user.click(make('Ann'));
    await user.click(make('Bo'));

    // Bo is answered first: its load knows nothing of Ann, whose own answer is still out.
    tas = ['u1', 'u3'];
    bo.resolve({} as never);
    await waitFor(() => expect(isTa('Bo')).toBe(true));
    expect(isTa('Ann')).toBe(false);
    expect(make('Ann')).toBeDisabled();

    tas = ['u1', 'u3', 'u2'];
    ann.resolve({} as never);
    await waitFor(() => expect(isTa('Ann')).toBe(true));
    await waitFor(() => expect(remove('Ann')).toBeEnabled());
  });

  it('shows the lists of the last answer when a removal follows a promotion', async () => {
    const { user } = await open();
    const slow = deferred<{ tas: ApiClassTA[] }>();
    vi.mocked(api.getClassTAs).mockReturnValueOnce(slow.promise);
    await user.click(make('Ann'));
    await waitFor(() => expect(api.getClassTAs).toHaveBeenCalledTimes(2));
    await user.click(remove('Tara'));
    await user.click(within(dialog()!).getByRole('button', { name: 'Remove' }));
    await motion.finish();
    await waitFor(() => expect(isTa('Tara')).toBe(false));
    slow.resolve({ tas: [ta(PEOPLE[0])] });
    await motion.finish();
    expect(isTa('Tara')).toBe(false);
    expect(isTa('Ann')).toBe(true);
  });
});

describe('TA Management: a late-window switch flipped while the lists are read again', () => {
  it('keeps the new value: the load that may have read the old one is replaced', async () => {
    const { user } = await open();
    const stale = deferred<{ tas: ApiClassTA[] }>();
    vi.mocked(api.getClassTAs).mockReturnValueOnce(stale.promise);
    await user.click(make('Ann'));
    await waitFor(() => expect(api.getClassTAs).toHaveBeenCalledTimes(2));

    vi.mocked(api.getClassTAs).mockResolvedValue({
      tas: [{ ...ta(PEOPLE[0]), can_extend_deadlines: true }, ta(PEOPLE[1])],
    });
    vi.mocked(api.setTALateWindowPermission).mockResolvedValue({ user_id: 'u1', can_extend_deadlines: true });
    const flip = () => within(row('Tara')).getByRole('switch');
    await user.click(flip());
    await waitFor(() => expect(flip()).toBeChecked());
    await act(async () => stale.resolve({ tas: [ta(PEOPLE[0]), ta(PEOPLE[1])] }));
    await waitFor(() => expect(isTa('Ann')).toBe(true));
    expect(flip()).toBeChecked();
    expect(flip()).toBeEnabled();
  });
});

describe('TA Management: removing a TA asks first', () => {
  it('says what goes with them, and Cancel and Escape remove nobody', async () => {
    const { user } = await open();
    await user.click(remove('Tara'));
    expect(dialog()).toHaveAccessibleName('Remove Tara Lee as a TA?');
    expect(dialog()).toHaveTextContent(
      'Their teams are left without a meeting TA, and their final review sign-ups and office hours in this class are removed.',
    );
    await user.click(within(dialog()!).getByRole('button', { name: 'Cancel' }));
    await motion.finish();
    expect(dialog()).toBeNull();
    expect(remove('Tara')).toHaveFocus();

    await user.click(remove('Tara'));
    await user.keyboard('{Escape}');
    await motion.finish();
    expect(dialog()).toBeNull();
    expect(api.demoteTA).not.toHaveBeenCalled();
    expect(isTa('Tara')).toBe(true);
  });

  it('removes once, and moves the row only when the dialog has gone', async () => {
    const { user } = await open();
    const answer = deferred<never>();
    vi.mocked(api.demoteTA).mockImplementation(() => answer.promise);
    await user.click(remove('Tara'));
    await user.dblClick(within(dialog()!).getByRole('button', { name: 'Remove' }));
    expect(api.demoteTA).toHaveBeenCalledTimes(1);
    expect(api.demoteTA).toHaveBeenCalledWith('c1', 'u1');

    tas = [];
    answer.resolve({} as never);
    await waitFor(() => expect(document.querySelector('[role="alertdialog"]')?.closest('[inert]')).not.toBeNull());
    expect(api.getClassTAs).toHaveBeenCalledTimes(1);
    await motion.finish();
    await waitFor(() => expect(isTa('Tara')).toBe(false));
    expect(dialog()).toBeNull();
    expect(row('Tara')).toHaveClass('gt-moved');
    expect(make('Tara')).toHaveFocus();
  });

  it('stays open with the reason when it is refused, and can be tried again', async () => {
    const { user } = await open();
    vi.mocked(api.demoteTA).mockRejectedValueOnce(new Error('Only the class instructor can do this'));
    await user.click(remove('Tara'));
    await user.click(within(dialog()!).getByRole('button', { name: 'Remove' }));
    expect(await within(dialog()!).findByText('Only the class instructor can do this')).toBeInTheDocument();
    expect(isTa('Tara')).toBe(true);
    await user.click(within(dialog()!).getByRole('button', { name: 'Remove' }));
    await motion.finish();
    await waitFor(() => expect(isTa('Tara')).toBe(false));
    expect(api.demoteTA).toHaveBeenCalledTimes(2);
  });
});
