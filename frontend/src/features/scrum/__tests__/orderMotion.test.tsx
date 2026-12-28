import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiScrumBoard, ApiScrumTask } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';
import BoardSettingsModal from '../components/BoardSettingsModal';
import CommentThread from '../components/CommentThread';
import CriteriaEditor from '../components/CriteriaEditor';
import ScrumBoardPage from '../pages/ScrumBoardPage';
import { makeBoard, makeRef, makeSprint, makeStory, makeTask } from './fixtures';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { email: 'tony@ucsc.edu', user_metadata: {} } }) }));
vi.mock('@/lib/classContext', () => ({ useSelectedClassRole: () => 'student' }));
vi.mock('@/lib/api', () => ({
  api: {
    getScrumBoard: vi.fn(), refreshScrumPrStates: vi.fn(), getScrumComments: vi.fn(), createScrumComment: vi.fn(),
    getScrumRepos: vi.fn(), addScrumRepo: vi.fn(), deleteScrumRepo: vi.fn(), moveScrumTask: vi.fn(), setStoryOrder: vi.fn(),
    updateStory: vi.fn(), updateScrumTask: vi.fn(), deleteScrumTask: vi.fn(), addTaskDependency: vi.fn(),
  },
}));
const { api } = await import('@/lib/api');

const T1 = makeTask({ id: 'a', key: 'T-1', title: 'Build form' });
const T2 = makeTask({ id: 'b', key: 'T-2', title: 'Wire session' });
const T3 = makeTask({ id: 'c', key: 'T-3', title: 'Ship it', status: 'done' });
const board = (tasks: ApiScrumTask[] = [T1, T2, T3], over: Partial<ApiScrumBoard> = {}) => makeBoard({
  sprints: [makeSprint()],
  stories: [
    makeStory({ id: 's1', key: 'US-1', title: 'Login flow', points: 8, tasks }),
    makeStory({ id: 's2', key: 'US-2', title: 'Roster import' }),
    makeStory({ id: 's3', key: 'US-3', title: 'Search' }),
  ],
  backlog: [
    makeStory({ id: 's8', key: 'US-8', title: 'Old idea', sprint_id: null }),
    makeStory({ id: 's9', key: 'US-9', title: 'Newer idea', sprint_id: null }),
  ],
  ...over,
});

/** Added to where every element is drawn: a glide under way. */
let drift: Record<string, number> = {};
let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  drift = {};
  vi.mocked(api.getScrumBoard).mockResolvedValue(board());
  vi.mocked(api.refreshScrumPrStates).mockResolvedValue({ updated: {} });
  vi.mocked(api.getScrumComments).mockResolvedValue({ comments: [] });
  motion = stubMotion();
  // Each thing that moves is 40px under the one before it in its list, and each column 200px right of the last.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const id = this.dataset.reorderId;
    if (!id) return { left: 0, top: 0, bottom: 0, height: 0 } as DOMRect;
    const list = this.closest('.gt-board__cards, .scrum-board__stories, .scrum-board__backlog, ol')!;
    const top = [...list.querySelectorAll('[data-reorder-id]')].indexOf(this) * 40 + (drift[id] ?? 0);
    const left = Math.max(0, [...document.querySelectorAll('.gt-board__cards')].indexOf(list)) * 200;
    return { left, top, bottom: top + 40, height: 40 } as DOMRect;
  });
});
afterEach(() => {
  motion.restore();
  vi.restoreAllMocks();
});

const open = async (search = '') => {
  render(
    <MemoryRouter initialEntries={[`/app/projects/p1/board${search}`]}>
      <Routes><Route path="/app/projects/:projectId/board" element={<ScrumBoardPage />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('tab', { name: 'Board' });
  await motion.finish();
  motion.played.length = 0;
};
const card = (id: string) => document.querySelector<HTMLElement>(`[data-reorder-id="${id}"]`)!;
const glides = () => Object.fromEntries(motion.played
  .filter(({ el }) => el instanceof HTMLElement && el.dataset.reorderId)
  .map(({ el, frames }) => [(el as HTMLElement).dataset.reorderId, frames[0]?.translate]));
const ringed = () => [...document.querySelectorAll<HTMLElement>('.gt-moved, .gt-board__drag--moved')].map((el) => el.dataset.reorderId);
const refetch = () => act(async () => { fireEvent.focus(window); });

function drag(id: string, to: string) {
  const store: Record<string, string> = {};
  const dataTransfer = { setData: (k: string, v: string) => { store[k] = v; }, getData: (k: string) => store[k] ?? '', effectAllowed: '' };
  fireEvent.dragStart(card(id), { dataTransfer });
  return () => fireEvent.drop(screen.getByRole('region', { name: `${to} column` }), { dataTransfer });
}

describe('a task moved on the board', () => {
  it('glides from its old column, ringed until it rests, and the card under the gap comes up', async () => {
    vi.mocked(api.moveScrumTask).mockResolvedValue({ ...T1, status: 'done' });
    await open();
    await act(async () => { drag('a', 'Done')(); });
    // Story order puts it first in Done, so the card there goes down.
    expect(glides()).toEqual({ a: '-400px 0px', b: '0px 40px', c: '0px -40px' });
    expect(ringed()).toEqual(['a']);
    await motion.finish();
    expect(ringed()).toEqual([]);
    motion.played.length = 0;
    await refetch();                                              // the board as it was loaded: T-1 is back in To do
    expect(ringed()).toEqual([]);
  });

  it('turns round from where it is when the move is refused mid-glide', async () => {
    const answer = deferred<ApiScrumTask>();
    vi.mocked(api.moveScrumTask).mockReturnValue(answer.promise);
    await open();
    await act(async () => { drag('a', 'Done')(); });
    motion.played.length = 0;
    drift = { a: 25 };
    const measured = vi.mocked(HTMLElement.prototype.getBoundingClientRect).getMockImplementation()!;
    // A new element takes the old one's place, and it has no glide of its own yet.
    const before = card('a');
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (this: HTMLElement) {
      const box = measured.call(this) as DOMRect;
      return this.dataset.reorderId === 'a' && this !== before ? { ...box, top: box.top - 25 } as DOMRect : box;
    });
    await act(async () => { answer.reject(new Error('No')); });
    expect(glides().a).toBe('400px 25px');
    expect(ringed()).toEqual(['a']);
    expect(await screen.findByText('No')).toBeInTheDocument();
  });

  it('moves with one story’s filter on, and the filter itself moves no card', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([T1, T2, T3], {
      stories: [
        makeStory({ id: 's0', key: 'US-0', title: 'Other', tasks: [makeTask({ id: 'z', key: 'T-9', story_id: 's0' })] }),
        makeStory({ id: 's1', key: 'US-1', title: 'Login flow', tasks: [T1, T2, T3] }),
      ],
    }));
    vi.mocked(api.moveScrumTask).mockResolvedValue({ ...T1, status: 'done' });
    await open();
    await user.click(screen.getByRole('button', { name: /^US-1/ }));
    expect(glides()).toEqual({});
    await act(async () => { drag('a', 'Done')(); });
    expect(glides()).toEqual({ a: '-400px 0px', b: '0px 40px', c: '0px -40px' });
  });

  it('takes its place at once under its dialog, ringed until the dialog has left', async () => {
    const user = userEvent.setup();
    vi.mocked(api.moveScrumTask).mockResolvedValue({ ...T1, status: 'done' });
    await open('?task=a');
    await user.selectOptions(await screen.findByLabelText('Status'), 'done');
    expect(glides()).toEqual({});
    expect(ringed()).toEqual(['a']);
    await motion.finish();
    expect(ringed()).toEqual(['a']);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(ringed()).toEqual(['a']);
    await motion.finish();
    expect(ringed()).toEqual([]);
    expect(glides()).toEqual({});
  });

  it('a teammate’s change during a drag glides with no ring, and the drag still ends in its drop', async () => {
    vi.mocked(api.moveScrumTask).mockResolvedValue({ ...T1, status: 'in_progress' });
    await open();
    const drop = drag('a', 'In Progress');
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([T1, { ...T2, status: 'done' }, T3]));
    await refetch();
    expect(glides()).toEqual({ b: '-400px 40px', c: '0px -40px' });
    expect(ringed()).toEqual([]);
    await act(async () => { drop(); });
    expect(api.moveScrumTask).toHaveBeenCalledWith('a', 'in_progress');
    expect(ringed()).toEqual(['a']);
  });

  it('only fades its blocked neighbour’s chip away', async () => {
    const blockedTask = { ...T2, depends_on: [makeRef({ id: 'a', key: 'T-1' })] };
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([T1, blockedTask]));
    vi.mocked(api.moveScrumTask).mockResolvedValue({ ...T1, status: 'done' });
    await open();
    await act(async () => { drag('a', 'Done')(); });
    expect(screen.getByText('Blocked').closest('[inert]')).toHaveClass('scrum-fade--out');
    await motion.finish();
    expect(screen.queryByText('Blocked')).toBeNull();
  });
});

describe('the order of stories', () => {
  it('moves a card of the strip, and keeps the keyboard with it through three quick presses', async () => {
    const user = userEvent.setup();
    const saved = deferred<{ story_ids: string[] }>();
    vi.mocked(api.setStoryOrder).mockReturnValue(saved.promise);
    await open();
    screen.getByRole('button', { name: 'Move US-3 up' }).focus();
    await user.keyboard('{Enter}{Enter}{Enter}');
    expect(api.setStoryOrder).toHaveBeenCalledTimes(1);
    expect(glides()).toEqual({ s2: '0px -40px', s3: '0px 40px' });
    expect(ringed()).toEqual(['s3']);
    expect(screen.getByRole('button', { name: 'Move US-3 up' })).toHaveFocus();
    await act(async () => saved.resolve({ story_ids: [] }));
    expect(screen.getByRole('button', { name: 'Move US-3 up' })).toHaveFocus();
  });

  it('moves a row of the backlog', async () => {
    vi.mocked(api.setStoryOrder).mockResolvedValue({ story_ids: [] });
    await open('?view=backlog');
    await userEvent.click(screen.getByRole('button', { name: 'Move US-9 up' }));
    expect(glides()).toEqual({ s8: '0px -40px', s9: '0px 40px' });
    expect(ringed()).toEqual(['s9']);
  });

  it('folds the row that went to the sprint, and says the backlog is empty after the last', async () => {
    await open('?view=backlog');
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([], { backlog: [] }));
    await userEvent.click(screen.getByRole('button', { name: 'Move US-8 to Sprint 1' }));
    await waitFor(() => expect(screen.getByText('Old idea').closest('[inert]')).not.toBeNull());
    expect(screen.queryByText('Backlog is empty')).toBeNull();
    await motion.finish();
    expect(screen.queryByText('Old idea')).toBeNull();
    expect(screen.getByText('Backlog is empty')).toBeInTheDocument();
  });

  it('fades a card out of the strip and then glides the others, and fades a new one in', async () => {
    await open();
    const all = board().stories;
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([], { stories: all.slice(1) }));
    await refetch();
    expect(card('s1')).toHaveAttribute('inert');
    expect(glides()).not.toHaveProperty('s2');
    await motion.finish();
    expect(card('s1')).toBeNull();
    expect(glides()).toMatchObject({ s2: '0px 40px', s3: '0px 40px' });
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([], { stories: all }));
    await refetch();
    expect(card('s1')).toHaveClass('story-strip__cell--added');
  });

  it('folds the filter’s button both ways, and leaves focus on the card that was picked', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: /^US-1/ }));
    const all = screen.getByRole('button', { name: /show all/ });
    await motion.finish();
    await user.click(all);
    expect(all.closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /^US-1/ })).toHaveFocus();
    await motion.finish();
    expect(all).not.toBeInTheDocument();
  });
});

describe('acceptance criteria', () => {
  function Form({ initial }: { initial: string[] }) {
    const [rows, setRows] = useState(initial);
    return <><CriteriaEditor value={rows} onChange={setRows} /><output>{rows.join('|')}</output></>;
  }
  const saved = () => screen.getByRole('status').textContent;

  it('move as rows, each input with its own text', async () => {
    render(<Form initial={['One', 'Two', 'Three']} />);
    const three = screen.getByDisplayValue('Three');
    await userEvent.click(screen.getByRole('button', { name: 'Move criterion 3 up' }));
    expect(screen.getByRole('textbox', { name: 'Criterion 2' })).toBe(three);
    expect(Object.values(glides())).toEqual(['0px 40px', '0px -40px']);
    expect(three.closest('.gt-moved')).not.toBeNull();
    expect(saved()).toBe('One|Three|Two');
  });

  it('fold the one removed, and what its input says on the way out changes nothing', async () => {
    render(<Form initial={['One', 'Two ', 'Three']} />);
    const two = screen.getByDisplayValue('Two');
    fireEvent.click(screen.getByRole('button', { name: 'Remove criterion 2' }));
    expect(two.closest('[inert]')).not.toBeNull();
    fireEvent.blur(two);
    expect(saved()).toBe('One|Three');
    expect(screen.getByDisplayValue('Three')).toHaveFocus();
    await motion.finish();
    expect(two).not.toBeInTheDocument();
    expect(glides()).toEqual({});
  });

  it('crossfade their limit hint, in a live region that stays', async () => {
    const rows = Array.from({ length: 20 }, (_, i) => (i < 19 ? `Row ${i + 1}` : ''));
    const { container } = render(<Form initial={rows} />);
    const live = container.querySelector('.criteria-editor [aria-live]');
    expect(live).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Criterion 20' }), 'x');
    expect(container.querySelector('.criteria-editor [aria-live]')).toBe(live);
    expect(live).toHaveTextContent(/20/);
    await userEvent.click(screen.getByRole('button', { name: 'Remove criterion 20' }));
    const last = within(live as HTMLElement).getByText(/20/);     // over the new, empty one, until it has faded
    expect(last.closest('[aria-hidden="true"], [inert]')).not.toBeNull();
    await motion.finish();
    expect(live).toHaveTextContent('');
  });

  it('take focus in a new row at once', async () => {
    render(<Form initial={['One']} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add criterion' }));
    expect(screen.getByRole('textbox', { name: 'Criterion 2' })).toHaveFocus();
  });
});

describe('inside a story', () => {
  const dialog = () => screen.findByRole('dialog', { name: /US-1/ });

  it('the text and its form crossfade, and the edit takes focus at once', async () => {
    const user = userEvent.setup();
    await open('?story=s1');
    await user.click(within(await dialog()).getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Story title')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Add a description' }).closest('[inert]')).toHaveClass('scrum-fade--over');
    await motion.finish();
    expect(screen.queryByRole('button', { name: 'Add a description' })).toBeNull();
    expect(await dialog()).toHaveAccessibleName(/US-1/);
  });

  it('the question stays, busy, until its task has gone, and the row folds', async () => {
    const user = userEvent.setup();
    const gone = deferred<void>();
    vi.mocked(api.deleteScrumTask).mockReturnValue(gone.promise);
    await open('?story=s1');
    await user.click(within(await dialog()).getByRole('button', { name: 'Delete T-1' }));
    const question = screen.getByRole('group', { name: /^Delete T-1/ });
    expect(within(question).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(question).getByRole('button', { name: 'Delete task' }));
    expect(within(question).getByRole('button', { name: 'Deleting…' })).toHaveAttribute('aria-busy', 'true');
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([T2, T3]));
    await act(async () => gone.resolve());
    const row = within(await dialog()).getByText('Build form');
    expect(row.closest('[inert]')).not.toBeNull();
    expect(question.closest('[inert]')).not.toBeNull();
    expect(await dialog()).toHaveFocus();
    await motion.finish();
    expect(row).not.toBeInTheDocument();
    expect(question).not.toBeInTheDocument();
  });

  it('a delete under way lets the person go on: it takes no focus back, and no other question', async () => {
    const user = userEvent.setup();
    const gone = deferred<void>();
    vi.mocked(api.deleteScrumTask).mockReturnValue(gone.promise);
    await open('?story=s1');
    await user.click(within(await dialog()).getByRole('button', { name: 'Delete T-1' }));
    await user.click(screen.getByRole('button', { name: 'Delete task' }));
    await user.click(screen.getByRole('button', { name: 'Delete T-2' }));
    expect(screen.queryByRole('group', { name: /^Delete T-2/ })).toBeNull();
    const box = screen.getByLabelText('Comment on US-1');
    await user.type(box, 'hel');
    await act(async () => gone.resolve());
    await motion.finish();
    expect(screen.queryByRole('group', { name: /^Delete T-1/ })).toBeNull();
    await user.keyboard('lo');
    expect(box).toHaveValue('hello');
  });

  it('an edit started while the last one fades has its own rows, and focus', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([], {
      stories: [makeStory({ id: 's1', key: 'US-1', title: 'Login flow', acceptance_criteria: ['One', 'Two', 'Three'] })],
    }));
    await open('?story=s1');
    await user.click(within(await dialog()).getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Remove criterion 1' }));
    await motion.finish();
    await user.click(screen.getByRole('button', { name: 'Remove criterion 1' }));
    await motion.finish();
    await user.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);
    expect(screen.getByLabelText('Story title').closest('[inert]')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getAllByRole('textbox', { name: /^Criterion/ }).map((el) => (el as HTMLInputElement).value))
      .toEqual(['One', 'Two', 'Three']);
    expect(screen.getByLabelText('Story title')).toHaveFocus();
  });

  it('the points note folds in when the last points are given out, and out when they are not', async () => {
    const story = (points: number) => board([], { stories: [
      makeStory({ id: 's1', key: 'US-1', title: 'Login flow', points: 8, tasks: [{ ...T1, points }] })] });
    vi.mocked(api.getScrumBoard).mockResolvedValue(story(5));
    await open('?story=s1');
    vi.mocked(api.getScrumBoard).mockResolvedValue(story(8));
    await refetch();
    const note = screen.getByText(/^All 8 points are assigned/);
    expect(note.closest('.gt-fold')).toHaveAttribute('data-folding');
    await motion.finish();
    vi.mocked(api.getScrumBoard).mockResolvedValue(story(5));
    await refetch();
    expect(note.closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(note).not.toBeInTheDocument();
  });

  it('Delete story fades in once the story is in the backlog', async () => {
    const user = userEvent.setup();
    const [story, ...rest] = board().stories;
    vi.mocked(api.updateStory).mockResolvedValue({ ...story, sprint_id: null });
    await open('?story=s1');
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([], { stories: rest, backlog: [{ ...story, sprint_id: null }] }));
    await user.selectOptions(within(await dialog()).getByRole('combobox', { name: 'Sprint' }), '');
    expect((await screen.findByRole('button', { name: 'Delete story' })).closest('.scrum-fade')).toHaveClass('scrum-fade--in');
  });

  it('another question replaces the first at once, with focus on its Cancel', async () => {
    const user = userEvent.setup();
    await open('?story=s1');
    await user.click(within(await dialog()).getByRole('button', { name: 'Delete T-1' }));
    await user.click(screen.getByRole('button', { name: 'Delete T-2' }));
    expect(screen.queryByRole('group', { name: /^Delete T-1/ })).toBeNull();
    expect(within(screen.getByRole('group', { name: /^Delete T-2/ })).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });
});

describe('a thread', () => {
  const comment = (id: string) => ({ id, author_id: 'u1', author_name: 'Tony Wu', body_md: `Says ${id}`, created_at: new Date().toISOString() });
  const arrived = () => motion.played.filter(({ el }) => el.matches('.gt-comments__item')).length;

  it('arrives once, and a comment posted then folds in under it', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getScrumComments).mockResolvedValue({ comments: [comment('one'), comment('two')] });
    vi.mocked(api.createScrumComment).mockResolvedValue(comment('three'));
    render(<CommentThread parent={{ kind: 'tasks', id: 'a', key: 'T-1' }} members={{}} onError={vi.fn()} />);
    await screen.findByText('Says two');
    expect(arrived()).toBe(2);
    const box = screen.getByLabelText('Comment on T-1');
    await user.type(box, 'three{Control>}{Enter}{/Control}');
    expect((await screen.findByText('Says three')).closest('.gt-fold')).toHaveAttribute('data-folding');
    expect(box).toHaveFocus();
    expect(arrived()).toBe(2);
  });
});

describe('inside a task', () => {
  it('a label fades as it comes and goes, and the menu stays open', async () => {
    const user = userEvent.setup();
    await open('?task=a');
    await user.click(await screen.findByRole('button', { name: 'Add label' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'bug' }));
    const chip = screen.getByRole('button', { name: 'Remove tag bug' }).closest('.scrum-fade');
    expect(chip).toHaveClass('scrum-fade--in');
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'bug' }));
    expect(chip).toHaveClass('scrum-fade--out');
    expect(screen.getByRole('menu', { name: 'Labels' })).toBeInTheDocument();
    await motion.finish();
    expect(chip).not.toBeInTheDocument();
  });

  const hourly = () => board(undefined, { project: { id: 'p1', name: 'GrepThink', estimate_scale: 'fibonacci', progress_unit: 'hours' } });

  it('the request for an estimate folds in for the Status select, with focus in the hours', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getScrumBoard).mockResolvedValue(hourly());
    await open('?task=a');
    await user.selectOptions(await screen.findByLabelText('Status'), 'in_progress');
    expect(screen.getByText('Estimate this task before it starts').closest('.gt-fold')).toHaveAttribute('data-folding');
    expect(screen.getByLabelText('Time estimate')).toHaveFocus();
  });

  it('is there from the start when a drag opened the editor', async () => {
    vi.mocked(api.getScrumBoard).mockResolvedValue(hourly());
    await open();
    await act(async () => { drag('a', 'In Progress')(); });
    expect((await screen.findByText('Estimate this task before it starts')).closest('.gt-fold')).not.toHaveAttribute('data-folding');
  });

  it('a hint crossfades to its error, which describes the field at once', async () => {
    const user = userEvent.setup();
    await open('?task=a');
    const hours = await screen.findByLabelText('Time estimate');
    await user.type(hours, '99');
    expect(hours).toHaveAccessibleDescription('Enter whole hours, 1 to 15.');
    expect(screen.getByText('Whole hours, up to 15.').closest('[inert]')).not.toBeNull();
  });

  it('a dependency folds in once the board has it', async () => {
    const user = userEvent.setup();
    const ref = makeRef({ id: 'b', key: 'T-2', title: 'Wire session' });
    vi.mocked(api.getScrumBoard).mockResolvedValue(board(undefined, { task_index: [ref] }));
    await open('?task=a');
    await user.selectOptions(await screen.findByLabelText('Add a dependency'), 'b');
    vi.mocked(api.getScrumBoard).mockResolvedValue(board([{ ...T1, depends_on: [ref] }, T2, T3], { task_index: [ref] }));
    await user.click(screen.getByRole('button', { name: 'Add' }));
    const row = await screen.findByRole('button', { name: 'Remove dependency on T-2' });
    expect(row.closest('.gt-fold')).toHaveAttribute('data-folding');
    expect(screen.queryByText('No dependencies.')).toBeNull();
  });
});

describe('the repositories', () => {
  it('fold as they come and go, and one saved again keeps its place', async () => {
    const user = userEvent.setup();
    const repo = (id: string, has_token = false) => ({ id, repo_url: `https://github.com/team/${id}`, has_token });
    vi.mocked(api.getScrumRepos).mockResolvedValue({ repos: [repo('one'), repo('two')] } as never);
    render(<BoardSettingsModal projectId="p1" scale="fibonacci" canWrite onClose={vi.fn()} onChangeScale={vi.fn()} onNotice={vi.fn()} />);
    await screen.findByText(/team\/one/);
    const urls = () => screen.getAllByText(/github\.com\/team/).map((el) => el.textContent!.split('/').at(-1));
    const add = async (saved: ReturnType<typeof repo>) => {
      vi.mocked(api.addScrumRepo).mockResolvedValue({ repo: saved } as never);
      await user.type(screen.getByLabelText('Repository URL'), saved.repo_url);
      await user.click(screen.getByRole('button', { name: 'Add repository' }));
    };
    await add(repo('one', true));
    expect(urls()).toEqual(['one', 'two']);
    expect(screen.getByText('Token set')).toBeInTheDocument();
    await add(repo('three'));
    expect(screen.getByText(/team\/three/).closest('.gt-fold')).toHaveAttribute('data-folding');
    await user.click(screen.getByRole('button', { name: /^Remove .*two$/ }));
    expect(screen.getByText(/team\/two/).closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(urls()).toEqual(['one', 'three']);
  });
});
