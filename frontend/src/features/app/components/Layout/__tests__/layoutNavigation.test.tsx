/**
 * The layout with its real providers: PreviewProvider, ClassProvider, ClassRouteGuard, the Header,
 * the preview banner and the Sidebar. React Router navigates in a transition, so a preview or class
 * change must commit together with its navigation; committed first, it meets the class route guard
 * on the old page, which redirects from there.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { lazy, Suspense, useLayoutEffect, type ComponentType } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiMyClass, ApiNotification } from '@/lib/api';
import { deferred } from '@/test/deferred';

const api = vi.hoisted(() => ({ getClasses: vi.fn(), updateClassStatus: vi.fn() }));
const apiRequest = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  canCreateClasses: true,
  notifications: [] as unknown[],
}));
vi.mock('@/lib/api', () => ({ api, apiRequest }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'me', user_metadata: {} },
    canCreateClasses: state.canCreateClasses,
    signOut: vi.fn(),
  }),
}));
const noop = vi.hoisted(() => () => Promise.resolve());
vi.mock('@features/notifications/hooks/useNotifications', () => ({
  useNotifications: () => {
    const items = state.notifications as ApiNotification[];
    const list = (rows: ApiNotification[]) => ({ items: rows, status: 'ready', nextCursor: null, loadingMore: false, moreFailed: false });
    return {
      unreadCount: items.length,
      readCount: items.length,
      views: { unread: list(items), all: list(items) },
      refetch: noop, loadView: noop, loadMore: noop, markRead: noop, markAllRead: noop,
      toasts: [],
      dismissToast: noop,
    };
  },
}));
vi.mock('@features/messages/hooks/useUnreadTotal', () => ({ useUnreadTotal: () => 0 }));

import { PreviewProvider } from '@/lib/previewContext';
import { ClassProvider, useClass } from '@/lib/classContext';
import ClassRouteGuard from '../ClassRouteGuard';
import Header from '../Header';
import PreviewBanner from '../PreviewBanner';
import Sidebar from '../Sidebar';

const UCSC = { id: 'ucsc', name: 'UC Santa Cruz', slug: 'ucsc' };
const IST = { id: 'ist', name: 'İstinye University', slug: 'istinye' };

function cls(id: string, name: string, my_role: ApiMyClass['my_role'], extra: Partial<ApiMyClass> = {}): ApiMyClass {
  return {
    id,
    name,
    course_code: `${id}-CODE`,
    created_by: my_role === 'instructor' ? 'me' : 'prof',
    created_at: '2026-01-01',
    status: 'active',
    my_role,
    institution: null,
    ...extra,
  };
}

/** Every page and selected class the page area committed with, in order. */
const commits: string[] = [];

function Page() {
  const { pathname } = useLocation();
  const classId = useClass().selectedClass?.id ?? 'none';
  useLayoutEffect(() => {
    commits.push(`${pathname} ${classId}`);
  }, [pathname, classId]);
  return <output data-testid="page">{pathname}</output>;
}

function App({ initial }: { initial: string }) {
  return (
    <MemoryRouter initialEntries={[initial]}>
      <PreviewProvider>
        <ClassProvider>
          <PreviewBanner />
          <Sidebar />
          <Header onOpenSettings={() => {}} onToggleNav={() => {}} onOpenSearch={() => {}} onPrefetchSearch={() => {}} />
          <ClassRouteGuard>
            <Routes>
              <Route path="*" element={<Page />} />
            </Routes>
          </ClassRouteGuard>
        </ClassProvider>
      </PreviewProvider>
    </MemoryRouter>
  );
}

const page = () => screen.queryByTestId('page')?.textContent;
const pagesVisited = () => commits.map((c) => c.split(' ')[0]);

/**
 * Renders the app on `initial` and waits for that page to commit with a class selected. Home and an
 * assignment's page don't wait for the class list (the class route guard lets them through), so the
 * page alone can show while the sidebar still reads "No class selected".
 */
async function start(initial: string, classes: ApiMyClass[]) {
  api.getClasses.mockResolvedValue({ classes });
  render(<App initial={initial} />);
  await waitFor(() => {
    expect(page()).toBe(initial);
    expect(commits.at(-1)).not.toBe(`${initial} none`);
  });
  commits.length = 0;
}

/** Open the profile menu and pick a row: an action row, or a school's radio row. */
function pickFromProfileMenu(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Profile menu' }));
  const row = screen.queryByRole('menuitem', { name }) ?? screen.getByRole('menuitemradio', { name });
  fireEvent.click(row);
}

/**
 * Waits for `path`, then lets anything still queued land before the caller checks the history: act
 * flushes React's queued work, and the work that work queues, until none is left.
 */
async function landsOn(path: string) {
  await waitFor(() => expect(page()).toBe(path));
  await act(async () => {});
  expect(page()).toBe(path);
}

beforeAll(() => {
  // jsdom has no matchMedia; the sidebar reads it for the mobile breakpoint.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  commits.length = 0;
  state.canCreateClasses = true;
  state.notifications = [];
  apiRequest.mockResolvedValue({});
});
afterEach(() => vi.resetAllMocks());

describe('"View class as student"', () => {
  const taught = cls('A', 'Alpha', 'instructor');

  it('starts from the Dashboard and lands on Home', async () => {
    await start('/app/dashboard', [taught]);
    pickFromProfileMenu('View class as student');
    await landsOn('/app/home');
    expect(screen.getByText('Previewing as student')).toBeInTheDocument();
    expect(pagesVisited()).not.toContain('/app/my-project');
  });

  it('starts from Home and stays there', async () => {
    await start('/app/home', [taught]);
    pickFromProfileMenu('View class as student');
    await landsOn('/app/home');
    expect(screen.getByText('Previewing as student')).toBeInTheDocument();
  });

  it('ends with "Instructor view" on My Project and lands on Home', async () => {
    await start('/app/home', [taught]);
    pickFromProfileMenu('View class as student');
    await landsOn('/app/home');
    fireEvent.click(screen.getByRole('button', { name: 'Team' }));
    fireEvent.click(screen.getByText('My Project')); // the sidebar shows the student items
    await landsOn('/app/my-project');
    commits.length = 0;
    pickFromProfileMenu('Instructor view');
    await landsOn('/app/home');
    expect(screen.queryByText('Previewing as student')).not.toBeInTheDocument();
    expect(pagesVisited()).not.toContain('/app/dashboard');
  });

  it("ends with the banner's Exit preview on My Project and lands on Home", async () => {
    await start('/app/home', [taught]);
    pickFromProfileMenu('View class as student');
    await landsOn('/app/home');
    fireEvent.click(screen.getByRole('button', { name: 'Team' }));
    fireEvent.click(screen.getByText('My Project'));
    await landsOn('/app/my-project');
    commits.length = 0;
    fireEvent.click(screen.getByRole('button', { name: /exit preview/i }));
    await landsOn('/app/home');
    expect(screen.queryByText('Previewing as student')).not.toBeInTheDocument();
    expect(pagesVisited()).not.toContain('/app/dashboard');
  });
});

describe('switching class on a detail page', () => {
  it('never shows the detail page with the new class (sidebar class switcher)', async () => {
    state.canCreateClasses = false;
    await start('/app/assignments/asgA', [cls('A', 'Alpha', 'student'), cls('B', 'Beta', 'student')]);
    fireEvent.click(screen.getByRole('button', { name: /^Alpha/ }));
    fireEvent.click(screen.getByText('Beta'));
    await landsOn('/app/assignments');
    expect(commits).toEqual(['/app/assignments B']);
  });

  it('never shows the detail page with the new class (profile-menu school switcher)', async () => {
    await start('/app/modules/tsr/t1', [
      cls('A', 'Alpha', 'instructor', { institution: IST }),
      cls('B', 'Beta', 'ta', { institution: UCSC }),
    ]);
    pickFromProfileMenu('UC Santa Cruz');
    await landsOn('/app/ta-meetings');
    expect(commits).toEqual(['/app/ta-meetings B']);
  });
});

describe('a class list refresh while a class switch waits for its page', () => {
  function RefreshButton() {
    const { refreshClasses } = useClass();
    return <button onClick={() => void refreshClasses(false)}>refresh classes</button>;
  }

  it('never shows the page being left with the new class', async () => {
    state.canCreateClasses = false;
    // The list page's code is not loaded yet, so the switch's transition waits for it.
    const chunk = deferred<{ default: ComponentType }>();
    const LazyListPage = lazy(() => chunk.promise);
    const classes = [cls('A', 'Alpha', 'student'), cls('B', 'Beta', 'student')];
    api.getClasses.mockResolvedValue({ classes });
    render(
      <MemoryRouter initialEntries={['/app/assignments/asgA']}>
        <PreviewProvider>
          <ClassProvider>
            <Sidebar />
            <RefreshButton />
            <ClassRouteGuard>
              <Suspense fallback={<p>loading page</p>}>
                <Routes>
                  <Route path="/app/assignments/:id" element={<Page />} />
                  <Route path="/app/assignments" element={<LazyListPage />} />
                </Routes>
              </Suspense>
            </ClassRouteGuard>
          </ClassProvider>
        </PreviewProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(page()).toBe('/app/assignments/asgA'));
    await waitFor(() => expect(commits).toContain('/app/assignments/asgA A'));
    commits.length = 0;

    fireEvent.click(screen.getByRole('button', { name: /^Alpha/ }));
    fireEvent.click(screen.getByText('Beta')); // goes to the list, whose code is still loading
    expect(page()).toBe('/app/assignments/asgA');

    const refresh = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(refresh.promise);
    fireEvent.click(screen.getByText('refresh classes')); // My Classes' timer, say
    // act lets the answer land, and whatever it queues in turn, before the checks.
    await act(async () => refresh.resolve({ classes }));
    expect(page()).toBe('/app/assignments/asgA');
    expect(commits).not.toContain('/app/assignments/asgA B');

    await act(async () => chunk.resolve({ default: Page }));
    await landsOn('/app/assignments');
    expect(commits).toEqual(['/app/assignments B']);
  });
});

describe('opening a notification for another class', () => {
  it('lands on the page it links to, not where the guard would send the old page', async () => {
    // A TA in one class (on TA Review there) who teaches another is asked to upload its roster.
    state.notifications = [
      {
        id: 'n1',
        type: 'upload_roster',
        title: 'Upload your roster',
        body: 'Beta has no roster yet.',
        entity_type: 'class',
        entity_id: 'B',
        read_at: null,
        created_at: '2026-09-25T10:00:00Z',
        class: null,
        team: null,
        actor: null,
        conversation: null,
        message_count: 1,
      } as unknown as ApiNotification,
    ];
    await start('/app/ta-review', [cls('A', 'Alpha', 'ta'), cls('B', 'Beta', 'instructor')]);
    fireEvent.click(screen.getByRole('button', { name: /^Notifications/ }));
    fireEvent.click(await screen.findByText('Upload your roster'));
    await landsOn('/app/roster');
    expect(pagesVisited()).not.toContain('/app/dashboard');
  });

  it('opens the Roster of the class an undeliverable invite was for, with that class selected', async () => {
    // The same account: a TA in Alpha whose invite to a student of Beta, which they teach, bounced.
    state.notifications = [
      {
        id: 'n2',
        type: 'email_undeliverable',
        title: "An email couldn't be delivered",
        body: "Your invite to ann@example.com couldn't be delivered (mailbox full).",
        entity_type: 'class',
        entity_id: 'B',
        read_at: null,
        created_at: '2026-09-30T10:00:00Z',
        class: null,
        team: null,
        actor: null,
        conversation: null,
        message_count: 1,
      } satisfies ApiNotification,
    ];
    await start('/app/ta-review', [cls('A', 'Alpha', 'ta'), cls('B', 'Beta', 'instructor')]);
    fireEvent.click(screen.getByRole('button', { name: /^Notifications/ }));
    fireEvent.click(await screen.findByText("An email couldn't be delivered"));
    await landsOn('/app/roster');
    // The page and the class commit together, and the page never shows under the old class.
    expect(commits).toEqual(['/app/roster B']);
    expect(pagesVisited()).not.toContain('/app/dashboard');
  });
});

describe("the sidebar's groups", () => {
  it('are as they were left after a reload, in another class and back', async () => {
    state.canCreateClasses = false;
    const classes = [cls('A', 'Alpha', 'student'), cls('B', 'Beta', 'ta')];
    const group = (title: string) => screen.getByRole('button', { name: title });
    await start('/app/home', classes);
    fireEvent.click(group('Team'));

    cleanup(); // the tab reloads, on another page
    await start('/app/assignments', classes);
    expect(group('Team')).toHaveAttribute('aria-expanded', 'true');
    expect(group('Coursework')).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByRole('button', { name: /^Alpha/ }));
    fireEvent.click(screen.getByText('Beta'));
    await waitFor(() => expect(group('TA Duties')).toHaveAttribute('aria-expanded', 'false'));
    expect(group('Team')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(group('TA Duties'));

    fireEvent.click(screen.getByRole('button', { name: /^Beta/ }));
    fireEvent.click(screen.getByText('Alpha'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'TA Duties' })).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Alpha/ }));
    fireEvent.click(screen.getByText('Beta'));
    await waitFor(() => expect(group('TA Duties')).toHaveAttribute('aria-expanded', 'true'));
  });

  it('start from the page once the classes load, after a first load that failed', async () => {
    state.canCreateClasses = false;
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {}); // the failed load is logged
    api.getClasses.mockRejectedValueOnce(new Error('offline'));
    api.getClasses.mockResolvedValue({ classes: [cls('B', 'Beta', 'ta')] });
    const group = (title: string) => screen.getByRole('button', { name: title });
    render(<App initial="/app/assignments/asgB" />); // a page that stays while there is no class
    await waitFor(() => expect(logged).toHaveBeenCalledWith('Failed to fetch classes:', expect.any(Error)));
    await act(async () => {}); // the load has settled: a focus before that starts no other
    expect(group('Classes')).toHaveAttribute('aria-expanded', 'true');

    fireEvent.focus(window); // back in the tab, the classes load again
    await waitFor(() => expect(group('Coursework')).toHaveAttribute('aria-expanded', 'true'));
    expect(group('Classes')).toHaveAttribute('aria-expanded', 'false');
  });
});
