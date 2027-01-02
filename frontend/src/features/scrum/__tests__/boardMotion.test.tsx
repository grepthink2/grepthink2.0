import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, Route, Routes } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiScrumBoard, ApiTaskRef } from '@/lib/api';
import { cssRules } from '@/test/cssRules';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';
import BoardSettingsModal from '../components/BoardSettingsModal';
import BurnupChart from '../components/BurnupChart';
import ImportNudge from '../components/ImportNudge';
import ScrumBoardPage from '../pages/ScrumBoardPage';
import { makeBoard, makeBurnup, makeRef, makeSprint, makeStory, makeTask } from './fixtures';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { email: 'tony@ucsc.edu', user_metadata: {} } }) }));
vi.mock('@/lib/classContext', () => ({ useSelectedClassRole: () => 'student' }));
vi.mock('@/lib/api', () => ({
  api: {
    getScrumBoard: vi.fn(),
    refreshScrumPrStates: vi.fn(),
    getScrumComments: vi.fn(),
    getScrumRepos: vi.fn(),
    createStory: vi.fn(),
  },
}));
const { api } = await import('@/lib/api');

const SPRINTS = [
  makeSprint(),
  makeSprint({ id: 'sp2', name: 'Sprint 2', starts_at: '2026-08-24', ends_at: '2026-09-06' }),
];
const board = (over: Partial<ApiScrumBoard> = {}) => makeBoard({
  sprints: SPRINTS,
  stories: [
    makeStory({ id: 's1', key: 'US-1', title: 'Login flow', points: 8, tasks: [
      makeTask({ id: 'a', key: 'T-1', title: 'Build form', status: 'todo' }),
      makeTask({ id: 'b', key: 'T-2', title: 'Wire session', status: 'done' }),
    ] }),
    makeStory({ id: 's2', key: 'US-2', title: 'Roster import', tasks: [] }),
  ],
  ...over,
});

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getScrumBoard).mockResolvedValue(board());
  vi.mocked(api.refreshScrumPrStates).mockResolvedValue({ updated: {} });
  vi.mocked(api.getScrumComments).mockResolvedValue({ comments: [] });
  vi.mocked(api.getScrumRepos).mockResolvedValue({ repos: [] });
  motion = stubMotion();
});
afterEach(() => {
  motion.restore();
  vi.useRealTimers();
});

const open = async (search = '') => {
  render(
    <MemoryRouter initialEntries={[`/app/projects/p1/board${search}`]}>
      <Routes><Route path="/app/projects/:projectId/board" element={<ScrumBoardPage />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('tab', { name: 'Board' });
};
/** Every dialog in the page, the ones that are leaving too. */
const dialogs = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal]'));
/** The story and task cards that have arrived with the stagger, by their first line. */
const arrived = () => motion.played
  .filter(({ el }) => el.matches('.story-slot, .gt-board__drag'))
  .map(({ el }) => /(US|T)-\d/.exec(el.textContent!)?.[0]);

describe('the board while another sprint loads', () => {
  const pick = async (user: ReturnType<typeof userEvent.setup>, from: string, to: RegExp) => {
    await user.click(screen.getByRole('button', { name: `Sprint: ${from}` }));
    await user.click(screen.getByRole('menuitemradio', { name: to }));
  };

  it('stays, out of reach, with the header live, and gives way to the new one', async () => {
    const user = userEvent.setup();
    await open();
    const next = deferred<ApiScrumBoard>();
    vi.mocked(api.getScrumBoard).mockReturnValueOnce(next.promise);
    await pick(user, 'Sprint 1', /^Sprint 2/);

    const panel = screen.getByText('Login flow').closest('[role="tabpanel"]');
    expect(panel).toHaveAttribute('inert');
    expect(panel).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Sprint: Sprint 2' })).toHaveFocus();
    // The menu leaves instead of going with the board.
    expect(document.querySelector('.gt-popover--leaving')).toHaveAttribute('inert');

    await act(async () => next.resolve(board({ sprint_id: 'sp2', stories: [makeStory({ id: 's3', title: 'Sprint two story' })] })));
    expect(screen.getByText('Sprint two story').closest('[role="tabpanel"]')).not.toHaveAttribute('inert');
    expect(screen.queryByText('Login flow')).toBeNull();
  });

  it('can be sent back to the first sprint before the second is here', async () => {
    const user = userEvent.setup();
    await open();
    vi.mocked(api.getScrumBoard).mockReturnValueOnce(new Promise(() => {}));
    await pick(user, 'Sprint 1', /^Sprint 2/);
    await motion.finish();
    await pick(user, 'Sprint 2', /^Sprint 1/);
    expect(api.getScrumBoard).toHaveBeenLastCalledWith('p1', 'sp1', undefined);
    await waitFor(() => expect(screen.getByText('Login flow').closest('[role="tabpanel"]')).not.toHaveAttribute('inert'));
  });

  it('gives a new story the sprint just picked, before its board is here', async () => {
    const user = userEvent.setup();
    await open();
    vi.mocked(api.getScrumBoard).mockReturnValueOnce(new Promise(() => {}));
    await pick(user, 'Sprint 1', /^Sprint 2/);
    await user.click(screen.getByRole('button', { name: 'New Story' }));
    expect(screen.getByLabelText('Sprint')).toHaveValue('sp2');
  });

  it('keeps a toast that was on screen', async () => {
    const user = userEvent.setup();
    await open();
    vi.mocked(api.getScrumBoard).mockRejectedValueOnce(new Error('offline'));
    fireEvent.focus(window);
    const toast = await screen.findByRole('alert');
    const next = deferred<ApiScrumBoard>();
    vi.mocked(api.getScrumBoard).mockReturnValueOnce(next.promise);
    await pick(user, 'Sprint 1', /^Sprint 2/);
    expect(toast).toBeInTheDocument();
    await act(async () => next.resolve(board({ sprint_id: 'sp2' })));
    expect(toast).toBeInTheDocument();
  });

  it('gives focus back to the unit toggle, which was out of reach', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getScrumBoard).mockResolvedValue(board({ burnup: makeBurnup({ unit: 'points', units_available: ['points', 'hours'], tasks_without_points: 0 }) }));
    await open('?view=burnup');
    const next = deferred<ApiScrumBoard>();
    vi.mocked(api.getScrumBoard).mockReturnValueOnce(next.promise);
    await user.click(screen.getByRole('radio', { name: 'Hours' }));
    (document.activeElement as HTMLElement).blur();   // as a browser does to a control that turns inert
    expect(document.body).toHaveFocus();
    await act(async () => next.resolve(board({ burnup: makeBurnup({ units_available: ['points', 'hours'], tasks_without_points: 0 }) })));
    expect(screen.getByRole('radio', { name: 'Hours' })).toHaveFocus();
  });

  it('stays when a refresh fails as the tab is looked at again, and a toast says so', async () => {
    await open();
    vi.mocked(api.getScrumBoard).mockRejectedValueOnce(new Error('offline'));
    fireEvent.focus(window);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the board: offline');
    expect(screen.getByText('Login flow')).toBeInTheDocument();
  });
});

describe('the cards arriving', () => {
  it('play once, the strip and then each column, and never on a refetch, a filter, a tab or a sprint', async () => {
    const user = userEvent.setup();
    await open();
    expect(arrived()).toEqual(['US-1', 'US-2', 'T-1', 'T-2']);

    await act(async () => { fireEvent.focus(window); });
    await user.click(screen.getByRole('button', { name: /^US-1/ }));
    await user.click(screen.getByRole('button', { name: /show all/ }));
    await user.click(screen.getByRole('tab', { name: 'Backlog' }));
    await user.click(screen.getByRole('tab', { name: 'Board' }));
    vi.mocked(api.getScrumBoard).mockResolvedValueOnce(board({ sprint_id: 'sp2' }));
    await user.click(screen.getByRole('button', { name: 'Sprint: Sprint 1' }));
    await user.click(screen.getByRole('menuitemradio', { name: /^Sprint 2/ }));
    expect(arrived()).toHaveLength(4);
  });

  it('play the first time the Board tab is opened, on a page that began on another', async () => {
    const user = userEvent.setup();
    await open('?view=backlog');
    expect(arrived()).toEqual([]);
    await user.click(screen.getByRole('tab', { name: 'Board' }));
    expect(arrived()).toHaveLength(4);
  });

  it('draw their bars from 0 once, not again when the tab is opened again', async () => {
    const user = userEvent.setup();
    await open();
    const bars = () => motion.played.filter(({ el }) => el.matches('.gt-progress__fill')).length;
    expect(bars()).toBe(1);   // the other story has no tasks: an empty bar draws nothing
    await user.click(screen.getByRole('tab', { name: 'Backlog' }));
    await user.click(screen.getByRole('tab', { name: 'Board' }));
    expect(bars()).toBe(1);
  });

  it('draw their bars once when a link, not a tab, leaves the board', async () => {
    const router = createMemoryRouter(
      [{ path: '/app/projects/:projectId/board', element: <ScrumBoardPage /> }],
      { initialEntries: ['/app/projects/p1/board'] },
    );
    render(<RouterProvider router={router} />);
    await screen.findByRole('tab', { name: 'Board' });
    const bars = () => motion.played.filter(({ el }) => el.matches('.gt-progress__fill')).length;
    expect(bars()).toBe(1);
    await act(() => router.navigate('?view=backlog'));
    await act(() => router.navigate('?'));
    expect(screen.getByText('Login flow')).toBeInTheDocument();
    expect(bars()).toBe(1);
  });
});

describe('the dialogs leaving', () => {
  it('a story keeps its content, inert, until its leave is over', async () => {
    const user = userEvent.setup();
    await open('?story=s1');
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(dialogs()[0]).toHaveAttribute('inert'));
    expect(dialogs()[0]).toHaveTextContent('US-1 Login flow');
    await motion.finish();
    expect(dialogs()).toEqual([]);
  });

  it('a task takes over from its story, and its story from it, on one scrim', async () => {
    const user = userEvent.setup();
    await open('?story=s1');
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Build form' }));
    await waitFor(() => expect(dialogs()).toHaveLength(2));
    let [old, now] = dialogs();
    expect(old).not.toHaveClass('story-modal--came-back');
    expect(old).toHaveAttribute('inert');
    expect(old).toHaveTextContent('Login flow');
    expect(now).toHaveTextContent('Edit T-1');
    for (const sheet of [old, now]) expect(sheet.parentElement).toHaveAttribute('data-swap');
    await motion.finish();
    expect(dialogs()).toEqual([now]);

    await user.click(within(now).getByRole('button', { name: 'Back to US-1 Login flow' }));
    await waitFor(() => expect(dialogs()).toHaveLength(2));
    [old, now] = dialogs();
    expect(old).toHaveTextContent('Edit T-1');
    expect(old).toHaveAttribute('inert');
    expect(old).not.toHaveClass('task-editor--went-on');
    for (const sheet of [old, now]) expect(sheet.parentElement).toHaveAttribute('data-swap');
    // It went to the left for its task, and settles from there.
    expect(now).toHaveClass('story-modal--came-back');
  });

  it('a task gives way to one it depends on, each on its own sheet', async () => {
    const user = userEvent.setup();
    const task = (id: string, key: string, title: string, depends_on: ApiTaskRef[] = []) => makeTask({ id, key, title, depends_on });
    vi.mocked(api.getScrumBoard).mockResolvedValue(board({ stories: [makeStory({ id: 's1', key: 'US-1', title: 'Login flow', tasks: [
      task('a', 'T-1', 'Build form', [makeRef({ id: 'b', key: 'T-2', title: 'Wire session', sprint_id: 'sp1' })]),
      task('b', 'T-2', 'Wire session'),
    ] })] }));
    await open('?task=a');
    await user.click(within(await screen.findByRole('dialog', { name: 'Edit T-1' })).getByRole('button', { name: /^(?!Remove).*T-2/ }));
    await waitFor(() => expect(dialogs()).toHaveLength(2));
    const old = dialogs().find((sheet) => sheet.hasAttribute('inert'))!;
    expect(old).toHaveTextContent('Edit T-1');
    expect(old.parentElement).toHaveAttribute('data-swap');
    // On to the next, so it leaves to the left; back to its story, it leaves to the right.
    expect(old).toHaveClass('task-editor--went-on');
    const now = screen.getByRole('dialog', { name: 'Edit T-2' });
    expect(now).not.toHaveClass('task-editor--went-on');
    expect(now).not.toHaveAttribute('inert');
    expect(within(now).getByLabelText('Title')).toHaveValue('Wire session');
    await motion.finish();
    expect(dialogs()).toEqual([now]);
  });

  it('a story being edited leaves Esc to a dialog over it, then takes it for the edit, then closes', async () => {
    const user = userEvent.setup();
    await open('?story=s1');
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Edit' }));
    const palette = document.createElement('div');
    palette.setAttribute('role', 'dialog');
    palette.append(document.createElement('input'));
    document.body.append(palette);
    palette.querySelector('input')!.focus();
    // As the ⌘K palette hears it: on the document, in the capture phase, after the story.
    const onEsc = vi.fn((e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); });
    document.addEventListener('keydown', onEsc, true);
    await user.keyboard('{Escape}');
    expect(onEsc).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Story title')).toBeInTheDocument();
    document.removeEventListener('keydown', onEsc, true);
    palette.remove();

    await user.click(screen.getByLabelText('Story title'));
    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('Story title').closest('[inert]')).not.toBeNull();   // the form is fading
    expect(dialogs()[0]).not.toHaveAttribute('inert');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(dialogs()[0]).toHaveAttribute('inert'));
  });

  it('a new story starts empty each time it opens, and keeps what was typed as it leaves', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'New Story' }));
    await user.type(screen.getByLabelText('Title'), 'Draft');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(dialogs()[0]).toHaveAttribute('inert');
    expect(within(dialogs()[0]).getByLabelText('Title')).toHaveValue('Draft');
    await motion.finish();
    await user.click(screen.getByRole('button', { name: 'New Story' }));
    expect(screen.getByLabelText('Title')).toHaveValue('');
  });

  it('the settings read the repositories at each opening', async () => {
    const user = userEvent.setup();
    await open();
    for (let opening = 1; opening <= 2; opening++) {
      await user.click(screen.getByRole('button', { name: 'Board settings' }));
      expect(api.getScrumRepos).toHaveBeenCalledTimes(opening);
      await waitFor(() => expect(dialogs()[0]).toHaveFocus());
      await user.keyboard('{Escape}');
      expect(dialogs()[0]).toHaveAttribute('inert');
      await motion.finish();
      expect(dialogs()).toEqual([]);
    }
  });

  it('the task editor closes on a click on its scrim, not on a press that began in the sheet or made no click', async () => {
    await open('?task=a');
    const scrim = (await screen.findByRole('dialog')).parentElement!;
    fireEvent.mouseDown(scrim);                 // the scrim's own scrollbar: a press, and no click
    expect(dialogs()[0]).not.toHaveAttribute('inert');
    fireEvent.mouseDown(screen.getByLabelText('Title'));
    fireEvent.click(scrim);                     // text selected, and let go outside the sheet
    expect(dialogs()[0]).not.toHaveAttribute('inert');
    fireEvent.mouseDown(scrim);
    fireEvent.click(scrim);
    await waitFor(() => expect(dialogs()[0]).toHaveAttribute('inert'));
  });
});

describe('the repositories in the settings', () => {
  it('arrive once, when they are first read', async () => {
    const repo = (id: string) => ({ id, repo_url: `https://github.com/team/${id}`, has_token: false });
    vi.mocked(api.getScrumRepos).mockResolvedValue({ repos: [repo('one'), repo('two')] } as never);
    const props = { projectId: 'p1', scale: 'fibonacci' as const, canWrite: true, onClose: vi.fn(), onChangeScale: vi.fn(), onNotice: vi.fn() };
    const { rerender } = render(<BoardSettingsModal {...props} />);
    await screen.findByText(/team\/one/);
    const rows = () => motion.played.filter(({ el }) => el.tagName === 'LI').length;
    expect(rows()).toBe(2);
    rerender(<BoardSettingsModal {...props} scale="linear" />);
    expect(rows()).toBe(2);
  });
});

describe('the burnups', () => {
  const draws = () => motion.played.filter(({ el }) => el.matches('.gt-burnup__marks'));

  it('draw once, left to right, and not again on a refetch or when the tab is opened again', async () => {
    const user = userEvent.setup();
    await open('?view=burnup');
    const charts = document.querySelectorAll('.gt-burnup').length;
    expect(charts).toBeGreaterThan(0);
    expect(draws()).toHaveLength(charts);
    expect(draws()[0].frames).toEqual([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }]);
    expect(draws()[0].timing.duration).toBe(400);
    // The three marks draw under one clip; the gridlines are not among them.
    expect(draws()[0].el.querySelector('.gt-burnup__grid')).toBeNull();
    expect(draws()[0].el.querySelectorAll('.gt-burnup__scope, .gt-burnup__line')).toHaveLength(2);

    await act(async () => { fireEvent.focus(window); });
    await user.click(screen.getByRole('tab', { name: 'Board' }));
    await user.click(screen.getByRole('tab', { name: 'Burnup' }));
    expect(draws()).toHaveLength(charts);
  });

  it('wait, unseen, until they are on screen', () => {
    let reach = () => {};
    vi.stubGlobal('IntersectionObserver', class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        reach = () => callback([{ isIntersecting: true }]);
      }
    });
    const { container } = render(<BurnupChart labels={['M', 'T']} scope={[4, 4]} completed={[0, 2]} unit="points" />);
    const marks = container.querySelector<SVGElement>('.gt-burnup__marks')!;
    expect(marks.style.visibility).toBe('hidden');
    expect(draws()).toEqual([]);
    reach();
    expect(marks.style.visibility).toBe('');
    expect(draws()).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('are there at once under reduced motion', () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    render(<BurnupChart labels={['M', 'T']} scope={[4, 4]} completed={[0, 2]} unit="points" />);
    expect(draws()).toEqual([]);
  });
});

describe('the move-in notice', () => {
  const TITLE = 'Already running sprints somewhere else?';

  it('folds away when it is dismissed, and says so for the page to place focus', async () => {
    const onDismissed = vi.fn();
    render(<ImportNudge projectId="fold" onConnect={vi.fn()} onDismissed={onDismissed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismissed).toHaveBeenCalledOnce();
    expect(screen.getByText(TITLE).closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('leaves focus on the connector’s ⓘ', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getScrumBoard).mockResolvedValue(board({ connector_ready: true, import_window_open: true, has_imported_stories: false }));
    await open();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByRole('button', { name: 'Connect an AI assistant' })).toHaveFocus();
  });

  it('says Copied at once, then offers the copy again', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    render(<ImportNudge projectId="copy" onConnect={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy the prompt' })); });
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByRole('button', { name: 'Copy the prompt' })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe('the stylesheets', () => {
  it('ease only what a chip and a backlog button change', () => {
    for (const selector of ['.gt-pointpicker__chip', '.gt-backlog-row__restore']) {
      expect(cssRules(selector).map((rule) => rule.transition).join()).not.toMatch(/\ball\b/);
    }
  });

  it('hold the connector’s ⓘ still', () => {
    const [rule] = cssRules('.connect-assistant-trigger--highlight .gt-infopop__trigger');
    expect(rule.animation).toBe('');
  });
});
