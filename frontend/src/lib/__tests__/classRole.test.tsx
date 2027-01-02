import { act, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiMyClass } from '@/lib/api';
import { deferred } from '@/test/deferred';

const api = vi.hoisted(() => ({
  getClasses: vi.fn(),
  updateClassStatus: vi.fn(),
  updateClassExternalTasksUrl: vi.fn(),
  updateClassEndDate: vi.fn(),
  setClassImage: vi.fn(),
  removeClassImage: vi.fn(),
  updateClassSprints: vi.fn(),
}));
const preview = vi.hoisted(() => ({ isPreviewing: false, exitPreview: vi.fn() }));

vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => preview }));

import { ClassProvider, useClass, useClassRole, useSelectedClassRole } from '../classContext';

const SELECTED_KEY = 'grepthink-selected-class-id';
const UCSC = { id: 'ucsc', name: 'UC Santa Cruz', slug: 'ucsc' };
const IST = { id: 'ist', name: 'İstinye University', slug: 'istinye' };

function cls(id: string, extra: Partial<ApiMyClass> & Pick<ApiMyClass, 'my_role'>): ApiMyClass {
  return { id, name: id, created_by: 'someone', created_at: '2026-01-01', status: 'active', institution: null, ...extra };
}

/** A failed load logs; keep the expected error out of the test output. */
const quietErrors = () => vi.spyOn(console, 'error').mockImplementation(() => {});

function Probe() {
  const {
    selectedClass,
    setSelectedClass,
    classes,
    sidebarClasses,
    schools,
    showSchoolSwitcher,
    selectSchool,
    previewClassId,
    loading,
    hideClassFromUI,
  } = useClass();
  const selectedRole = useSelectedClassRole();
  const taughtRole = useClassRole('taught');
  const [picked, setPicked] = useState('');
  return (
    <>
      <output data-testid="loading">{String(loading)}</output>
      <output data-testid="selected">{selectedClass?.id ?? 'none'}</output>
      <output data-testid="selected-role">{String(selectedRole)}</output>
      <output data-testid="taught-role">{String(taughtRole)}</output>
      <output data-testid="sidebar">{sidebarClasses.map((c) => c.id).join(',')}</output>
      <output data-testid="schools">{schools.map((s) => s.id).join(',')}</output>
      <output data-testid="switcher">{String(showSchoolSwitcher)}</output>
      <output data-testid="preview-class">{String(previewClassId)}</output>
      <output data-testid="picked">{picked}</output>
      <output data-testid="statuses">{classes.map((c) => `${c.id}:${c.status}`).join(',')}</output>
      <output data-testid="links">{classes.map((c) => `${c.id}:${c.external_tasks_url ?? '-'}`).join(',')}</output>
      <output data-testid="selected-link">{selectedClass?.external_tasks_url ?? '-'}</output>
      <output data-testid="end-dates">{classes.map((c) => `${c.id}:${c.end_date ?? '-'}`).join(',')}</output>
      <output data-testid="selected-end-date">{selectedClass?.end_date ?? '-'}</output>
      <output data-testid="sprints">{classes.map((c) => `${c.id}:${sprintsOf(c)}`).join(',')}</output>
      <output data-testid="selected-sprints">{selectedClass ? sprintsOf(selectedClass) : '-'}</output>
      {classes.map((c) => (
        <button key={c.id} onClick={() => setSelectedClass(c)}>{`select ${c.id}`}</button>
      ))}
      {classes.map((c) => (
        <button key={`hide-${c.id}`} onClick={() => hideClassFromUI(c.id)}>{`hide ${c.id}`}</button>
      ))}
      <button onClick={() => setPicked(selectSchool('ucsc')?.id ?? 'none')}>school ucsc</button>
    </>
  );
}

/** Where Join Class lands once `await refreshClasses(false, id)` returns: the class it opened on. */
function Landing() {
  const { selectedClass } = useClass();
  const [openedOn] = useState(selectedClass?.id ?? 'none');
  return <output data-testid="landed">{openedOn}</output>;
}

/** A class's sprint schedule as the probe shows it: "4 weekly 2026-09-28", or "-" for none. */
function sprintsOf(c: { sprint_count?: number | null; sprint_frequency?: string | null; sprints_start_on?: string | null }) {
  return c.sprint_count == null ? '-' : `${c.sprint_count} ${c.sprint_frequency} ${c.sprints_start_on}`;
}

const SPRINTS = { sprint_count: 4, sprint_frequency: 'weekly', sprints_start_on: '2026-09-28' } as const;

/** What pages do: refresh on a timer or with a spinner, join a class, change a class's status. */
function Controls() {
  const { refreshClasses, setClassLifecycleStatus, setClassExternalTasksUrl, setClassEndDate, setClassImage, setClassSprints } =
    useClass();
  const [joined, setJoined] = useState(false);
  // What the last sprint schedule change wrote, as setClassSprints answers it.
  const [written, setWritten] = useState('');
  const join = async () => {
    await refreshClasses(false, 'new'); // JoinClassModal / CreateClassModal
    setJoined(true); // ...then they navigate
  };
  return (
    <>
      <button onClick={() => void refreshClasses(false)}>refresh</button>
      <button onClick={() => void refreshClasses(true)}>refresh with spinner</button>
      <button onClick={() => void join()}>join new</button>
      <button onClick={() => void setClassLifecycleStatus('x', 'complete')}>complete x</button>
      <button onClick={() => void setClassExternalTasksUrl('x', 'https://tasks.example.org/x')}>link x</button>
      <button onClick={() => void setClassEndDate('x', '2026-12-04')}>last day x</button>
      <button onClick={() => void setClassImage('x', new Blob(['x']))}>image x</button>
      <button onClick={() => void setClassImage('x', null)}>no image x</button>
      <button
        onClick={() =>
          void setClassSprints('x', SPRINTS).then(({ teams, created, updated, deleted }) =>
            setWritten(`teams ${teams}, created ${created}, updated ${updated}, deleted ${deleted}`),
          )
        }
      >
        sprints x
      </button>
      <output data-testid="sprints-written">{written}</output>
      {joined && <Landing />}
    </>
  );
}

/** Every distinct selectedClass and classes object consumers were handed. */
const seenSelected = new Set<unknown>();
const seenLists = new Set<unknown>();
function IdentityLog() {
  const { selectedClass, classes } = useClass();
  useEffect(() => {
    if (selectedClass) seenSelected.add(selectedClass);
  }, [selectedClass]);
  useEffect(() => {
    if (classes.length > 0) seenLists.add(classes);
  }, [classes]);
  return null;
}

function renderProvider(extra?: ReactNode) {
  return render(
    <ClassProvider>
      <Probe />
      {extra}
    </ClassProvider>,
  );
}

const text = (id: string) => screen.getByTestId(id).textContent;

beforeEach(() => {
  localStorage.clear();
  preview.isPreviewing = false;
  seenSelected.clear();
  seenLists.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('class roles', () => {
  it('reads my_role per class', async () => {
    api.getClasses.mockResolvedValue({
      classes: [
        cls('taught', { my_role: 'instructor', institution: IST }),
        cls('assisted', { my_role: 'ta', institution: UCSC }),
      ],
    });
    renderProvider();
    expect(text('selected-role')).toBe('undefined'); // loading
    await waitFor(() => expect(text('selected')).toBe('taught'));
    expect(text('selected-role')).toBe('instructor');
    expect(text('taught-role')).toBe('instructor');
    act(() => screen.getByText('select assisted').click());
    expect(text('selected-role')).toBe('ta');
  });

  it('answers undefined while the classes load', () => {
    api.getClasses.mockReturnValue(new Promise(() => {}));
    renderProvider();
    expect(text('selected-role')).toBe('undefined');
    expect(text('taught-role')).toBe('undefined');
  });

  it('answers null for a class the user is not in', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('other', { my_role: 'student' })] });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('other'));
    expect(text('taught-role')).toBe('null');
  });
});

describe('view class as student', () => {
  it('reports student for the class you teach that it previews, and ends on a class switch', async () => {
    preview.isPreviewing = true;
    api.getClasses.mockResolvedValue({
      classes: [cls('taught', { my_role: 'instructor' }), cls('assisted', { my_role: 'ta' })],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('taught'));
    expect(text('selected-role')).toBe('student');
    expect(text('preview-class')).toBe('taught');
    expect(preview.exitPreview).not.toHaveBeenCalled(); // classes arriving is not a switch
    act(() => screen.getByText('select assisted').click());
    expect(preview.exitPreview).toHaveBeenCalledTimes(1);
  });

  it('leaves another class you teach as yours', async () => {
    preview.isPreviewing = true;
    api.getClasses.mockResolvedValue({
      classes: [cls('first', { my_role: 'instructor' }), cls('taught', { my_role: 'instructor' })],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('first'));
    expect(text('selected-role')).toBe('student');
    expect(text('taught-role')).toBe('instructor');
  });

  it('shows the class you switch to with its own role while the preview ends', async () => {
    preview.isPreviewing = true;
    api.getClasses.mockResolvedValue({
      classes: [cls('first', { my_role: 'instructor' }), cls('taught', { my_role: 'instructor' })],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('first'));
    act(() => screen.getByText('select taught').click());
    expect(text('selected-role')).toBe('instructor'); // never the student view of the next class
    expect(preview.exitPreview).toHaveBeenCalledTimes(1);
  });

  it('lets go of the previewed class when the preview ends', async () => {
    preview.isPreviewing = true;
    api.getClasses.mockResolvedValue({ classes: [cls('taught', { my_role: 'instructor' })] });
    const { rerender } = renderProvider();
    await waitFor(() => expect(text('preview-class')).toBe('taught'));
    preview.isPreviewing = false;
    rerender(
      <ClassProvider>
        <Probe />
      </ClassProvider>,
    );
    expect(text('preview-class')).toBe('null');
    expect(text('selected-role')).toBe('instructor');
  });
});

describe('schools', () => {
  it('hides the switcher and keeps every active class with one school', async () => {
    api.getClasses.mockResolvedValue({
      classes: [cls('a', { my_role: 'student', institution: UCSC }), cls('b', { my_role: 'student', institution: UCSC })],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('a'));
    expect(text('switcher')).toBe('false');
    expect(text('sidebar')).toBe('a,b');
  });

  it('with two schools, lists only the current school in the class switcher and returns to the last class used there', async () => {
    api.getClasses.mockResolvedValue({
      classes: [
        cls('taught', { my_role: 'instructor', institution: IST }),
        cls('assisted', { my_role: 'ta', institution: UCSC }),
        cls('second', { my_role: 'student', institution: UCSC }),
      ],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('taught'));
    expect(text('switcher')).toBe('true');
    expect(text('schools')).toBe('ist,ucsc'); // ordered by name
    expect(text('sidebar')).toBe('taught');
    act(() => screen.getByText('select second').click());
    expect(text('sidebar')).toBe('assisted,second');
    act(() => screen.getByText('select taught').click());
    act(() => screen.getByText('school ucsc').click());
    expect(text('selected')).toBe('second'); // remembered, not the first UCSC class
  });

  it("selectSchool falls back to the school's first active class and returns it", async () => {
    api.getClasses.mockResolvedValue({
      classes: [
        cls('taught', { my_role: 'instructor', institution: IST }),
        cls('assisted', { my_role: 'ta', institution: UCSC }),
        cls('second', { my_role: 'student', institution: UCSC }),
      ],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('taught'));
    act(() => screen.getByText('school ucsc').click()); // nothing used at UCSC yet
    expect(text('selected')).toBe('assisted');
    expect(text('picked')).toBe('assisted');
  });

  it('keeps classes with no school in the class switcher', async () => {
    api.getClasses.mockResolvedValue({
      classes: [
        cls('u1', { my_role: 'student', institution: UCSC }),
        cls('i1', { my_role: 'ta', institution: IST }),
        cls('n1', { my_role: 'instructor', institution: null }),
      ],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('u1'));
    expect(text('sidebar')).toBe('u1,n1');
    act(() => screen.getByText('select i1').click());
    expect(text('sidebar')).toBe('i1,n1');
    act(() => screen.getByText('select n1').click());
    expect(text('sidebar')).toBe('u1,i1,n1'); // no current school
  });

  it('never leaves the class switcher empty, and keeps the schools in name order', async () => {
    const ALPHA = { id: 'alpha', name: 'Alpha College', slug: 'alpha' };
    api.getClasses.mockResolvedValue({
      classes: [
        cls('u1', { my_role: 'student', institution: UCSC }),
        cls('i1', { my_role: 'ta', institution: IST }),
        cls('old', { my_role: 'instructor', institution: ALPHA, status: 'complete' }),
      ],
    });
    localStorage.setItem(SELECTED_KEY, 'old'); // a finished class at a third school
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('old'));
    expect(text('sidebar')).toBe('u1,i1');
    expect(text('schools')).toBe('alpha,ist,ucsc');
  });
});

describe('hiding a class', () => {
  it.each([
    ['the first active class, for someone with an older finished one', 'current', 'active'],
    ['a finished class, for someone with no other', 'old', 'complete'],
  ])('opens on %s, when nothing was chosen in this browser yet', async (_, expected, status) => {
    api.getClasses.mockResolvedValue({
      classes: [
        cls('old', { my_role: 'instructor', status: 'complete' }),
        cls('current', { my_role: 'instructor', status: status as 'active' | 'complete' }),
      ],
    });
    render(<ClassProvider><Probe /></ClassProvider>);
    await waitFor(() => expect(screen.getByTestId('selected')).toHaveTextContent(expected));
  });

  it('moves the selection off the hidden class to the first active one, and never saves the hidden id', async () => {
    api.getClasses.mockResolvedValue({
      classes: [cls('a', { my_role: 'student' }), cls('b', { my_role: 'student' }), cls('c', { my_role: 'ta' })],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('a'));
    act(() => screen.getByText('select b').click());
    expect(localStorage.getItem(SELECTED_KEY)).toBe('b');

    const saved = vi.spyOn(Storage.prototype, 'setItem');
    act(() => screen.getByText('hide b').click());
    expect(text('selected')).toBe('a');
    expect(text('sidebar')).toBe('a,c');
    expect(localStorage.getItem(SELECTED_KEY)).toBe('a');
    const selections = saved.mock.calls.filter(([key]) => key === SELECTED_KEY).map(([, id]) => id);
    expect(selections).not.toContain('b');
  });

  it('leaves the selection alone when another class is hidden', async () => {
    api.getClasses.mockResolvedValue({
      classes: [cls('a', { my_role: 'student' }), cls('b', { my_role: 'student' })],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('a'));
    act(() => screen.getByText('hide b').click());
    expect(text('selected')).toBe('a');
    expect(text('sidebar')).toBe('a');
  });
});

describe('refreshes', () => {
  const T0 = Date.parse('2026-09-25T10:00:00Z');
  const at = (seconds: number) => vi.setSystemTime(T0 + seconds * 1000);
  // Regaining focus fires both events.
  const regainFocus = () =>
    act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at(0);
  });
  afterEach(() => vi.useRealTimers());

  /** Ten minutes on, with no pick in between: a refresh that finds "new" keeps the tab's class. */
  async function laterRefreshKeeps(selected: string, classes: ApiMyClass[]) {
    api.getClasses.mockResolvedValue({ classes });
    at(600);
    await regainFocus();
    await waitFor(() => expect(screen.getByText('select new')).toBeInTheDocument());
    expect(text('selected')).toBe(selected);
  }

  it('re-reads the class list when the tab regains focus, at most every 30 s', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('a', { my_role: 'student' })] });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('a'));
    api.getClasses.mockResolvedValue({
      classes: [cls('a', { my_role: 'student' }), cls('b', { my_role: 'ta' })],
    });

    await regainFocus(); // the list was just loaded
    expect(api.getClasses).toHaveBeenCalledTimes(1);

    at(30);
    await regainFocus();
    await waitFor(() => expect(text('sidebar')).toBe('a,b'));
    expect(api.getClasses).toHaveBeenCalledTimes(2); // one request for both events
  });

  it('does not refresh a hidden tab', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('a', { my_role: 'student' })] });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('a'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try {
      at(60);
      await regainFocus();
      expect(api.getClasses).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(document, 'visibilityState');
    }
  });

  it('counts a load still in flight toward the 30 s', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('a', { my_role: 'student' })] });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('a'));
    const slow = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(slow.promise);
    at(60);
    act(() => screen.getByText('refresh').click()); // My Classes' own refresh, still in flight
    await regainFocus();
    expect(api.getClasses).toHaveBeenCalledTimes(2);
    await act(async () => slow.resolve({ classes: [cls('a', { my_role: 'student' })] }));
  });

  it("keeps this tab's class when another tab picked a different one", async () => {
    preview.isPreviewing = true;
    api.getClasses.mockResolvedValue({
      classes: [cls('x', { my_role: 'instructor' }), cls('y', { my_role: 'ta' })],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('x'));
    localStorage.setItem(SELECTED_KEY, 'y'); // another tab picks y
    api.getClasses.mockResolvedValue({
      classes: [cls('x', { my_role: 'instructor' }), cls('y', { my_role: 'ta' }), cls('z', { my_role: 'student' })],
    });
    at(60);
    await regainFocus();
    await waitFor(() => expect(screen.getByText('select z')).toBeInTheDocument()); // the refresh landed
    expect(text('selected')).toBe('x');
    expect(preview.exitPreview).not.toHaveBeenCalled();
  });

  it('keeps a class picked while a refresh is in flight', async () => {
    api.getClasses.mockResolvedValue({
      classes: [cls('x', { my_role: 'student' }), cls('y', { my_role: 'ta' })],
    });
    renderProvider();
    await waitFor(() => expect(text('selected')).toBe('x'));
    const slow = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(slow.promise);
    at(60);
    await regainFocus();
    act(() => screen.getByText('select y').click());
    await act(async () => slow.resolve({ classes: [cls('x', { my_role: 'student' }), cls('y', { my_role: 'ta' })] }));
    expect(text('selected')).toBe('y');
  });

  it('keeps the same Class objects when a refresh finds nothing changed', async () => {
    api.getClasses.mockImplementation(async () => ({
      classes: [cls('x', { my_role: 'student', institution: UCSC }), cls('y', { my_role: 'ta' })],
    }));
    renderProvider(<IdentityLog />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    localStorage.removeItem(SELECTED_KEY);
    at(60);
    await regainFocus();
    await waitFor(() => expect(localStorage.getItem(SELECTED_KEY)).toBe('x')); // landed and saved again
    expect(seenSelected.size).toBe(1);
    expect(seenLists.size).toBe(1);
  });

  it('ignores an older answer that lands after a newer one', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'student' })] });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    const stale = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(stale.promise);
    at(60);
    await regainFocus(); // a slow refresh goes out
    api.getClasses.mockResolvedValueOnce({
      classes: [cls('x', { my_role: 'student' }), cls('new', { my_role: 'instructor' })],
    });
    await act(async () => screen.getByText('join new').click());
    await waitFor(() => expect(text('selected')).toBe('new'));
    await act(async () => stale.resolve({ classes: [cls('x', { my_role: 'student' })] }));
    expect(text('selected')).toBe('new');
    expect(screen.getByText('select new')).toBeInTheDocument();
  });

  it('keeps a status change when a refresh already in flight answers the old status', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'instructor' })] });
    api.updateClassStatus.mockResolvedValue({
      message: 'Class status updated',
      class: cls('x', { my_role: 'instructor', status: 'complete' }),
    });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('statuses')).toBe('x:active'));
    const stale = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(stale.promise);
    at(60);
    await regainFocus(); // a slow refresh goes out before the change
    await act(async () => screen.getByText('complete x').click());
    await waitFor(() => expect(text('statuses')).toBe('x:complete'));
    await act(async () => stale.resolve({ classes: [cls('x', { my_role: 'instructor' })] }));
    expect(text('statuses')).toBe('x:complete');
  });

  it('shows a saved tasks link at once, and keeps it when a refresh in flight answers the old one', async () => {
    const LINK = 'https://tasks.example.org/x';
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'instructor', external_tasks_url: null })] });
    api.updateClassExternalTasksUrl.mockResolvedValue({
      message: 'Tasks link updated',
      class: cls('x', { my_role: 'instructor', external_tasks_url: LINK }),
    });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('links')).toBe('x:-'));
    const stale = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(stale.promise);
    at(60);
    await regainFocus(); // a slow refresh goes out before the save
    await act(async () => screen.getByText('link x').click());
    expect(api.updateClassExternalTasksUrl).toHaveBeenCalledWith('x', LINK);
    await waitFor(() => expect(text('links')).toBe(`x:${LINK}`));
    expect(text('selected-link')).toBe(LINK); // the sidebar reads the selected class
    await act(async () => stale.resolve({ classes: [cls('x', { my_role: 'instructor', external_tasks_url: null })] }));
    expect(text('links')).toBe(`x:${LINK}`);
    expect(text('selected-link')).toBe(LINK);
  });

  it('shows a saved last day at once, and keeps it when a refresh in flight answers the old one', async () => {
    const DAY = '2026-12-04';
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'instructor', end_date: null })] });
    // The API answers the class row itself.
    api.updateClassEndDate.mockResolvedValue(cls('x', { my_role: 'instructor', end_date: DAY }));
    renderProvider(<Controls />);
    await waitFor(() => expect(text('end-dates')).toBe('x:-'));
    const stale = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(stale.promise);
    at(60);
    await regainFocus(); // a slow refresh goes out before the save
    await act(async () => screen.getByText('last day x').click());
    expect(api.updateClassEndDate).toHaveBeenCalledWith('x', DAY);
    await waitFor(() => expect(text('end-dates')).toBe(`x:${DAY}`));
    expect(text('selected-end-date')).toBe(DAY); // the selected class gets it too
    await act(async () => stale.resolve({ classes: [cls('x', { my_role: 'instructor', end_date: null })] }));
    expect(text('end-dates')).toBe(`x:${DAY}`);
    expect(text('selected-end-date')).toBe(DAY);
  });

  it("shows a class's new image at once, and its gradient once it is removed", async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'instructor' })] });
    api.setClassImage.mockResolvedValue(cls('x', { my_role: 'instructor', image_url: 'https://x.co/a.jpg' }));
    api.removeClassImage.mockResolvedValue(cls('x', { my_role: 'instructor', image_url: null }));
    const Image = () => <output data-testid="images">{useClass().classes.map((c) => c.image_url ?? '-').join()}</output>;
    renderProvider(<><Controls /><Image /></>);
    await waitFor(() => expect(text('images')).toBe('-'));
    await act(async () => screen.getByText('image x').click());
    expect(text('images')).toBe('https://x.co/a.jpg');
    await act(async () => screen.getByText('no image x').click());
    expect(api.removeClassImage).toHaveBeenCalledWith('x');
    expect(text('images')).toBe('-');
  });

  it('shows a saved sprint schedule at once, keeps it when a refresh in flight answers the old one, and says what it wrote', async () => {
    const NONE = { sprint_count: null, sprint_frequency: null, sprints_start_on: null };
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'instructor', ...NONE })] });
    // The API answers the class row, its number of teams, and the sprints written across them.
    api.updateClassSprints.mockResolvedValue({
      class: cls('x', { my_role: 'instructor', ...SPRINTS }),
      teams: 2,
      created: 8,
      updated: 0,
      deleted: 0,
    });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('sprints')).toBe('x:-'));
    const stale = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(stale.promise);
    at(60);
    await regainFocus(); // a slow refresh goes out before the save
    await act(async () => screen.getByText('sprints x').click());
    expect(api.updateClassSprints).toHaveBeenCalledWith('x', SPRINTS);
    await waitFor(() => expect(text('sprints')).toBe('x:4 weekly 2026-09-28'));
    expect(text('selected-sprints')).toBe('4 weekly 2026-09-28'); // the selected class gets it too
    expect(text('sprints-written')).toBe('teams 2, created 8, updated 0, deleted 0');
    await act(async () => stale.resolve({ classes: [cls('x', { my_role: 'instructor', ...NONE })] }));
    expect(text('sprints')).toBe('x:4 weekly 2026-09-28');
    expect(text('selected-sprints')).toBe('4 weekly 2026-09-28');
  });

  it('still selects the class that a superseded refresh asked for', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'student' })] });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    const superseded = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(superseded.promise);
    act(() => screen.getByText('join new').click()); // Join Class asks for "new"...
    api.getClasses.mockResolvedValueOnce({
      classes: [cls('x', { my_role: 'student' }), cls('new', { my_role: 'instructor' })],
    });
    await act(async () => screen.getByText('refresh').click()); // ...while My Classes' timer refreshes
    await waitFor(() => expect(text('selected')).toBe('new'));
    await act(async () => superseded.resolve({ classes: [cls('x', { my_role: 'student' })] }));
    expect(text('selected')).toBe('new');
  });

  it('resolves a refresh only once the class it asked for is selected', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'student' })] });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    const joinLoad = deferred<unknown>();
    const timerLoad = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(joinLoad.promise).mockReturnValueOnce(timerLoad.promise);
    act(() => screen.getByText('join new').click());
    act(() => screen.getByText('refresh').click()); // My Classes' timer, meanwhile
    const both = { classes: [cls('x', { my_role: 'student' }), cls('new', { my_role: 'student' })] };
    await act(async () => joinLoad.resolve(both));
    expect(screen.queryByTestId('landed')).toBeNull(); // waits for the newer load too
    await act(async () => timerLoad.resolve(both));
    expect(text('landed')).toBe('new');
  });

  it('keeps the requested class when a newer answer lands right after it', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'student' })] });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    const joinLoad = deferred<unknown>();
    const timerLoad = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(joinLoad.promise).mockReturnValueOnce(timerLoad.promise);
    act(() => screen.getByText('join new').click());
    act(() => screen.getByText('refresh').click());
    const both = { classes: [cls('x', { my_role: 'student' }), cls('new', { my_role: 'student' })] };
    await act(async () => {
      joinLoad.resolve(both); // selects "new"...
      timerLoad.resolve(both); // ...and this answer is applied before React commits that
    });
    expect(text('selected')).toBe('new');
    expect(text('landed')).toBe('new');
  });

  it('drops the requested class when the load that asked for it fails', async () => {
    quietErrors();
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'student' })] });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    api.getClasses.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await act(async () => screen.getByText('join new').click()); // the GET after the join fails
    expect(text('landed')).toBe('x');
    api.getClasses.mockResolvedValue({
      classes: [cls('x', { my_role: 'student' }), cls('new', { my_role: 'student' })],
    });
    at(600); // ten minutes on, with no pick in between
    await regainFocus();
    await waitFor(() => expect(screen.getByText('select new')).toBeInTheDocument());
    expect(text('selected')).toBe('x');
  });

  it.each([
    ['the newer one fails first', ['timer', 'join'] as const],
    ['the one that asked fails first', ['join', 'timer'] as const],
  ])('drops the requested class when it and a newer load both fail (%s)', async (_, order) => {
    quietErrors();
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'student' })] });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    const loads = { join: deferred<unknown>(), timer: deferred<unknown>() };
    api.getClasses.mockReturnValueOnce(loads.join.promise).mockReturnValueOnce(loads.timer.promise);
    act(() => screen.getByText('join new').click());
    act(() => screen.getByText('refresh').click()); // My Classes' timer, meanwhile
    for (const load of order) {
      await act(async () => loads[load].reject(new TypeError('Failed to fetch')));
    }
    expect(text('landed')).toBe('x');
    await laterRefreshKeeps('x', [cls('x', { my_role: 'student' }), cls('new', { my_role: 'student' })]);
  });

  it('drops the requested class when a status change retires the load that asked for it', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'instructor' })] });
    api.updateClassStatus.mockResolvedValue({
      message: 'Class status updated',
      class: cls('x', { my_role: 'instructor', status: 'complete' }),
    });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    const joinLoad = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(joinLoad.promise);
    act(() => screen.getByText('join new').click()); // asks for "new"
    await act(async () => screen.getByText('complete x').click()); // retires that load
    await act(async () =>
      joinLoad.resolve({ classes: [cls('x', { my_role: 'instructor' }), cls('new', { my_role: 'student' })] }),
    );
    expect(text('landed')).toBe('x');
    await laterRefreshKeeps('x', [
      cls('x', { my_role: 'instructor', status: 'complete' }),
      cls('new', { my_role: 'student' }),
    ]);
  });

  it('keeps an older answer when the newer load fails', async () => {
    quietErrors();
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'student' })] });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    const joinLoad = deferred<unknown>();
    const timerLoad = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(joinLoad.promise).mockReturnValueOnce(timerLoad.promise);
    act(() => screen.getByText('join new').click());
    act(() => screen.getByText('refresh').click());
    await act(async () => timerLoad.reject(new TypeError('Failed to fetch')));
    await act(async () =>
      joinLoad.resolve({ classes: [cls('x', { my_role: 'student' }), cls('new', { my_role: 'student' })] }),
    );
    expect(text('selected')).toBe('new');
    expect(text('landed')).toBe('new');
  });

  it('clears the spinner when a status change retires the load showing it', async () => {
    api.getClasses.mockResolvedValue({ classes: [cls('x', { my_role: 'instructor' })] });
    api.updateClassStatus.mockResolvedValue({
      message: 'Class status updated',
      class: cls('x', { my_role: 'instructor', status: 'complete' }),
    });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('loading')).toBe('false'));
    const slow = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(slow.promise);
    act(() => screen.getByText('refresh with spinner').click());
    expect(text('loading')).toBe('true');
    await act(async () => screen.getByText('complete x').click());
    await act(async () => slow.resolve({ classes: [cls('x', { my_role: 'instructor' })] }));
    expect(text('loading')).toBe('false');
    expect(text('statuses')).toBe('x:complete');
  });

  it("does not let a retired load's class override a class the user picked since", async () => {
    const withNew = {
      classes: [cls('x', { my_role: 'instructor' }), cls('y', { my_role: 'ta' }), cls('new', { my_role: 'student' })],
    };
    api.getClasses.mockResolvedValue({
      classes: [cls('x', { my_role: 'instructor' }), cls('y', { my_role: 'ta' })],
    });
    api.updateClassStatus.mockResolvedValue({
      message: 'Class status updated',
      class: cls('x', { my_role: 'instructor', status: 'complete' }),
    });
    renderProvider(<Controls />);
    await waitFor(() => expect(text('selected')).toBe('x'));
    const joinLoad = deferred<unknown>();
    api.getClasses.mockReturnValueOnce(joinLoad.promise);
    act(() => screen.getByText('join new').click()); // asks for "new"
    await act(async () => screen.getByText('complete x').click()); // retires that load
    await act(async () => joinLoad.resolve(withNew));
    act(() => screen.getByText('select y').click()); // the user moves on
    api.getClasses.mockResolvedValue(withNew);
    at(300);
    await regainFocus();
    await waitFor(() => expect(screen.getByText('select new')).toBeInTheDocument());
    expect(text('selected')).toBe('y');
  });

  it('retries on the next focus when the last load failed', async () => {
    quietErrors();
    api.getClasses.mockRejectedValueOnce(new TypeError('Failed to fetch')); // backend down at startup
    renderProvider();
    await waitFor(() => expect(text('loading')).toBe('false'));
    api.getClasses.mockResolvedValue({ classes: [cls('a', { my_role: 'student' })] });
    at(1);
    await regainFocus();
    await waitFor(() => expect(text('selected')).toBe('a'));
    expect(api.getClasses).toHaveBeenCalledTimes(2);
  });
});

describe('answers landing between a commit and its effects', () => {
  // Once a render outlasts the scheduler's 5 ms frame, React runs that commit's passive effects in
  // a later task, so a network answer can land in between. These tests use React's real scheduler.
  const page = {
    slow: false,
    onCommit: null as null | ((id: string | undefined) => void),
  };
  const events: string[] = [];
  const actGlobal = globalThis as { IS_REACT_ACT_ENVIRONMENT?: unknown };
  let actEnvironment: unknown;

  /** Keeps the CPU busy for `ms`, like rendering a big page. */
  function busyFor(ms: number) {
    const start = performance.now();
    while (performance.now() - start < ms) {
      // spin
    }
  }

  function SlowPage() {
    const { selectedClass } = useClass();
    if (page.slow) busyFor(8);
    const id = selectedClass?.id;
    useLayoutEffect(() => {
      page.onCommit?.(id);
    }, [id]);
    return null;
  }

  beforeEach(() => {
    events.length = 0;
    actEnvironment = actGlobal.IS_REACT_ACT_ENVIRONMENT;
  });
  afterEach(() => {
    actGlobal.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
    page.slow = false;
    page.onCommit = null;
  });

  it("keeps a class selected before an older commit's effects run", async () => {
    const first = deferred<unknown>();
    const joinLoad = deferred<unknown>();
    const timerLoad = deferred<unknown>();
    api.getClasses
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(joinLoad.promise)
      .mockReturnValueOnce(timerLoad.promise);
    renderProvider(
      <>
        <Controls />
        <SlowPage />
      </>,
    );
    // A slow first load; meanwhile the user joins a class and My Classes' timer refreshes.
    act(() => screen.getByText('join new').click());
    act(() => screen.getByText('refresh').click());

    const both = { classes: [cls('a', { my_role: 'student' }), cls('new', { my_role: 'student' })] };
    page.slow = true;
    // Each answer lands right after the previous one's commit, before that commit's effects run:
    // the join's selects "new" after "a" commits, then the timer's lands after "new" commits.
    page.onCommit = (id) => {
      if (id === 'a') joinLoad.resolve(both);
      if (id === 'new') {
        events.push('timer answered');
        timerLoad.resolve(both);
      }
    };
    actGlobal.IS_REACT_ACT_ENVIRONMENT = false; // schedule as React does in a browser
    first.resolve({ classes: [cls('a', { my_role: 'student' })] }); // selects "a"
    await waitFor(() => expect(events).toContain('timer answered'), { timeout: 5000 });
    // React finishes with that answer: the newest load settling turns the spinner off.
    await waitFor(() => expect(text('loading')).toBe('false'), { timeout: 5000 });
    expect(text('selected')).toBe('new');
  });
});
