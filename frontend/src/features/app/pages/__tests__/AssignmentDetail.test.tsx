/** AssignmentDetail: an assignment opened by its id, from the Assignments table or from a link in an email. */
import type { ComponentProps } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAssignmentDetail } from '@/lib/api';
import { Where } from '@/test/Where';

interface FakeClass {
  id: string;
  name: string;
  institution: { id: string } | null;
}

/** The class context, reduced to what the page reads, with a selection that re-renders on change. */
const store = vi.hoisted(() => {
  let selectedId: string | null = null;
  const listeners = new Set<() => void>();
  return {
    classes: [] as FakeClass[],
    hidden: new Set<string>(),
    roles: {} as Record<string, string>,
    loading: false,
    picks: [] as string[],
    selected: () => selectedId,
    select(id: string | null) {
      selectedId = id;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

vi.mock('@/lib/classContext', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useClass: () => {
      const selectedId = useSyncExternalStore(store.subscribe, store.selected);
      return {
        classes: store.classes,
        visibleClasses: store.classes.filter((c) => !store.hidden.has(c.id)),
        selectedClass: store.classes.find((c) => c.id === selectedId) ?? null,
        setSelectedClass: (cls: FakeClass | null) => {
          store.picks.push(cls?.id ?? 'none');
          store.select(cls?.id ?? null);
        },
        loading: store.loading,
      };
    },
    useClassRole: (classId: string | null) => {
      useSyncExternalStore(store.subscribe, store.selected);
      if (!classId) return null;
      if (!store.classes.some((c) => c.id === classId)) return store.loading ? undefined : null;
      return store.roles[classId] ?? null;
    },
  };
});
vi.mock('@/lib/institutions', () => ({ useSchoolTimezone: (id?: string) => (id ? `zone-of-${id}` : 'Etc/GMT+8') }));
vi.mock('@/lib/api', async () => {
  const { ApiError } = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ApiError, api: { getAssignment: vi.fn() } };
});
// The forms load their own data; here they show what the page gave them, unless a test asks for the
// real TSR form.
const forms = vi.hoisted(() => ({ realTsrs: false }));
vi.mock('@/lib/auth', () => ({ useUser: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));
vi.mock('@features/app/components/TSRS/TSRS', async () => {
  const { default: TSRS } = await vi.importActual<typeof import('@features/app/components/TSRS/TSRS')>(
    '@features/app/components/TSRS/TSRS',
  );
  return {
    default: (props: ComponentProps<typeof TSRS>) =>
      forms.realTsrs ? <TSRS {...props} /> : <pre data-testid="tsrs">{JSON.stringify(props)}</pre>,
  };
});
vi.mock('@features/app/components/Feedback/FeedbackForm', () => ({
  default: (props: unknown) => <pre data-testid="feedback">{JSON.stringify(props)}</pre>,
}));
vi.mock('@features/forms/components/fill/CustomFormFill', () => ({
  default: ({ onUnsaved, onStay, ...props }: { onUnsaved: (unsaved: boolean) => void; onStay: () => void }) => (
    <>
      <pre data-testid="custom">{JSON.stringify(props)}</pre>
      <button type="button" onClick={() => onUnsaved(true)}>Type</button>
      <button type="button" onClick={() => onUnsaved(false)}>Submitted</button>
      <button type="button" onClick={onStay}>Stay</button>
    </>
  ),
}));
vi.mock('@features/app/components/Interest/InterestForm', () => ({
  default: (props: unknown) => <pre data-testid="interest">{JSON.stringify(props)}</pre>,
}));

import { api, ApiError } from '@/lib/api';
import AssignmentDetail from '../AssignmentDetail';

const HOME = { id: 'c-home', name: 'CSE 115A', institution: { id: 'school-1' } };
const OTHER = { id: 'c-other', name: 'CSE 183', institution: { id: 'school-2' } };

const TSR: ApiAssignmentDetail = {
  id: 'a-tsr',
  Title: 'TSR 3',
  assignment_type: 'tsr',
  status: 'publish',
  class_id: HOME.id,
  open_date: '2026-10-05',
  close_date: '2026-10-08',
  due_at: '2026-10-09T07:00:00.000Z',
  accept_until: null,
  teams: [
    { id: 'p-falcon', name: 'Team Falcon', submitted: true, scrum_master_id: null },
    { id: 'p-hawk', name: 'Team Hawk', submitted: false, scrum_master_id: 'u-hawk-sm' },
  ],
};

function renderAt(entry: string | { pathname: string; state?: unknown }) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/app/assignments/:assignmentId" element={<AssignmentDetail />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const propsOf = async (testId: string) => JSON.parse((await screen.findByTestId(testId)).textContent ?? '{}');

beforeEach(() => {
  vi.resetAllMocks();
  forms.realTsrs = false;
  store.classes = [HOME, OTHER];
  store.hidden = new Set();
  store.roles = { [HOME.id]: 'student', [OTHER.id]: 'instructor' };
  store.loading = false;
  store.picks = [];
  store.select(OTHER.id);
  vi.mocked(api.getAssignment).mockResolvedValue(TSR);
});

describe('AssignmentDetail', () => {
  it('opens from a link with another class selected: loads the assignment and selects its class', async () => {
    renderAt('/app/assignments/a-tsr');

    const { assignment, zone } = await propsOf('tsrs');

    expect(api.getAssignment).toHaveBeenCalledWith('a-tsr');
    expect(store.picks).toEqual([HOME.id]);
    expect(assignment).toMatchObject({
      id: 'a-tsr',
      name: 'TSR 3',
      projectId: 'p-hawk', // the first team without a submission
      projectName: 'Team Hawk',
      scrumMasterId: 'u-hawk-sm',
      dueAt: TSR.due_at,
      openDate: '2026-10-05',
      acceptUntil: null,
    });
    expect(assignment.dueDate).toMatch(/2026 at /);
    expect(zone).toBe('zone-of-school-1');
  });

  it('keeps the team the Assignments table opened the row for', async () => {
    store.select(HOME.id);
    renderAt({ pathname: '/app/assignments/a-tsr', state: { projectId: 'p-falcon', projectName: 'Team Falcon' } });

    const { assignment } = await propsOf('tsrs');
    expect([assignment.projectId, assignment.projectName, assignment.scrumMasterId]).toEqual([
      'p-falcon',
      'Team Falcon',
      null,
    ]);
    expect(store.picks).toEqual([]); // its class was already selected
  });

  it('shows "View class as student" its preview team when the class has none for the reader', async () => {
    store.select(HOME.id);
    vi.mocked(api.getAssignment).mockResolvedValue({ ...TSR, teams: [] });
    renderAt({ pathname: '/app/assignments/a-tsr', state: { projectName: 'Preview Mode' } });

    const { assignment } = await propsOf('tsrs');
    expect([assignment.projectId, assignment.projectName, assignment.scrumMasterId]).toEqual([
      '',
      'Preview Mode',
      null,
    ]);
  });

  it.each([
    ['student', 'Join a team first to fill in this TSR'],
    ['ta', 'Students only'],
  ])('tells a %s with no team why a linked TSR has no form', async (role, message) => {
    forms.realTsrs = true;
    store.classes = [{ ...HOME, institution: null }]; // the real form reads the zone: a real one
    store.roles[HOME.id] = role;
    vi.mocked(api.getAssignment).mockResolvedValue({ ...TSR, teams: [] });
    renderAt('/app/assignments/a-tsr');

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/No project associated/)).not.toBeInTheDocument();
  });

  it('opens a feedback form with its class', async () => {
    vi.mocked(api.getAssignment).mockResolvedValue({
      ...TSR,
      id: 'a-fb',
      Title: 'Midpoint feedback',
      assignment_type: 'feedback',
      teams: [],
    });
    renderAt({ pathname: '/app/assignments/a-fb', state: { isSubmitted: true } });

    const props = await propsOf('feedback');
    expect(props.assignment).toMatchObject({ id: 'a-fb', name: 'Midpoint feedback', classId: HOME.id });
    expect(props.isSubmitted).toBe(true);
  });

  it('opens an interest form with its class', async () => {
    vi.mocked(api.getAssignment).mockResolvedValue({ ...TSR, assignment_type: 'interest_form', teams: [] });
    renderAt('/app/assignments/a-tsr');
    expect((await propsOf('interest')).assignment).toMatchObject({ classId: HOME.id });
  });

  it.each([
    ['tsr', '/app/modules/tsr/a-tsr'],
    ['feedback', '/app/modules/feedback/a-tsr'],
    ['interest_form', '/app/modules'],
  ] as const)("sends the class instructor to their view of a %s", async (type, path) => {
    store.roles[HOME.id] = 'instructor';
    vi.mocked(api.getAssignment).mockResolvedValue({ ...TSR, assignment_type: type, teams: [] });
    renderAt('/app/assignments/a-tsr');

    expect(await screen.findByTestId('where')).toHaveTextContent(path);
    expect(store.picks).toEqual([HOME.id]); // in its class, so that view opens
  });

  it('opens in a class the reader hid without selecting it', async () => {
    store.hidden = new Set([HOME.id]);
    renderAt('/app/assignments/a-tsr');

    await screen.findByTestId('tsrs');
    expect(store.picks).toEqual([]);
  });

  it('waits for the class list before saying the class is not in it', async () => {
    store.classes = [OTHER];
    store.loading = true;
    const { container } = renderAt('/app/assignments/a-tsr');
    await act(async () => {});
    expect(container.querySelector('.page-fallback')).toBeInTheDocument();
  });

  it("says when the assignment's class is not in the reader's list", async () => {
    store.classes = [OTHER];
    renderAt('/app/assignments/a-tsr');
    expect(
      await screen.findByRole('heading', { level: 1, name: "This assignment's class is not in your list" }),
    ).toBeInTheDocument();
  });

  // The backend answers 404 alike for an assignment that is gone, a draft, and one in a class the
  // reader is not in, so that no one learns which ids exist; the page says all three at once.
  it.each([404, 403])('says the assignment is not here when the backend answers %i', async (status) => {
    vi.mocked(api.getAssignment).mockRejectedValue(new ApiError(status, 'nope', `Request failed with status ${status}`));
    renderAt('/app/assignments/a-tsr');
    expect(await screen.findByRole('heading', { level: 1, name: 'This assignment is not here' })).toBeInTheDocument();
    // The second render is the same visit to the test's router, so the slug has crossed already.
    if (status === 404) expect(document.querySelector('.assignment-detail--missing > .gt-slug')).toHaveAttribute('aria-hidden', 'true');
    expect(
      screen.getByText('It may have been deleted or not published yet, or it is in a class you are not in.'),
    ).toBeInTheDocument();
    expect(store.picks).toEqual([]);
  });

  it('offers Try again when the assignment could not be read, and reads it again', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getAssignment).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(TSR);
    renderAt('/app/assignments/a-tsr');

    await user.click(await screen.findByRole('button', { name: /try again/i }));

    await screen.findByTestId('tsrs');
    expect(api.getAssignment).toHaveBeenCalledTimes(2);
  });

  it('shows the page fallback while the assignment loads', () => {
    vi.mocked(api.getAssignment).mockReturnValue(new Promise(() => {}));
    const { container } = renderAt('/app/assignments/a-tsr');
    expect(container.querySelector('.page-fallback')).toBeInTheDocument();
  });
});

describe('AssignmentDetail, a custom form', () => {
  const CUSTOM: ApiAssignmentDetail = { ...TSR, id: 'a-cf', Title: 'Check-in', assignment_type: 'custom', teams: [] };
  beforeEach(() => {
    store.select(HOME.id);
    vi.mocked(api.getAssignment).mockResolvedValue(CUSTOM);
  });

  it('hands over to the form, with the row’s team, and draws no TSR', async () => {
    renderAt({ pathname: '/app/assignments/a-cf', state: { projectId: 'p-hawk' } });
    expect(await propsOf('custom')).toMatchObject({ assignmentId: 'a-cf', projectId: 'p-hawk', preview: false, zone: 'zone-of-school-1' });
    expect(screen.queryByTestId('tsrs')).not.toBeInTheDocument();
  });

  it('opens from a link with no state', async () => {
    renderAt('/app/assignments/a-cf');
    expect(await propsOf('custom')).toMatchObject({ assignmentId: 'a-cf' });
  });

  it('sends the class instructor to the responses', async () => {
    store.roles[HOME.id] = 'instructor';
    renderAt('/app/assignments/a-cf');
    expect(await screen.findByTestId('where')).toHaveTextContent('/app/modules/custom/a-cf');
  });

  it('keeps the form when another class is picked over unsaved answers, and Stay selects its class again', async () => {
    renderAt('/app/assignments/a-cf');
    await screen.findByTestId('custom');
    await userEvent.click(screen.getByRole('button', { name: 'Type' }));
    act(() => store.select(OTHER.id));
    expect(screen.getByTestId('custom')).toBeInTheDocument();
    expect(store.picks).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(store.picks).toEqual([HOME.id]);
  });

  it('leaves the other class selected when the answers are submitted on the way there', async () => {
    renderAt('/app/assignments/a-cf');
    await screen.findByTestId('custom');
    await userEvent.click(screen.getByRole('button', { name: 'Type' }));
    act(() => store.select(OTHER.id));
    await userEvent.click(screen.getByRole('button', { name: 'Submitted' }));
    expect(store.picks).toEqual([]);
  });

  it('says so for a type it does not know', async () => {
    vi.mocked(api.getAssignment).mockResolvedValue({ ...CUSTOM, Title: 'Quiz 1', assignment_type: 'quiz' as never });
    renderAt('/app/assignments/a-cf');
    expect(await screen.findByRole('heading', { level: 1, name: 'Quiz 1' })).toBeInTheDocument();
    expect(screen.queryByTestId('tsrs')).not.toBeInTheDocument();
  });
});
