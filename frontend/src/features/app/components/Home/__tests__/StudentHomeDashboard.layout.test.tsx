import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getAssignments: vi.fn(),
  getMySubmissions: vi.fn(),
  getProjects: vi.fn(),
  getProjectMembers: vi.fn(),
  getIncomingJoinRequests: vi.fn(),
  getPendingTeamInvites: vi.fn(),
  getMyJoinRequests: vi.fn(),
  getInstitutions: vi.fn(),
  getSchedule: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));

const SE101 = { id: 'c1', name: 'SE 101' };
const classContext = vi.hoisted(() => ({
  selectedClass: null as { id: string; name: string } | null,
  classes: [] as { id: string; name: string }[],
}));
vi.mock('@/lib/classContext', () => ({ useClass: () => classContext, useSelectedClassRole: () => 'student' }));
vi.mock('@/lib/auth', () => ({ useUser: () => ({ user: { id: 'me' } }) }));
const preview = vi.hoisted(() => ({ isPreviewing: false }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => preview }));
// The invitation has tests of its own (features/connector); here, only what the Home hands it.
type InviteProps = { projectId: string | null; teamName?: string };
const moveInInvite = vi.hoisted(() => vi.fn<(props: InviteProps) => null>(() => null));
vi.mock('@features/connector/components/MoveInInvite', () => ({ default: moveInInvite }));

import { clearInstitutionsCache } from '@/lib/institutions';
import StudentHomeDashboard from '../StudentHomeDashboard';

const openJoinClassModal = vi.fn();

function renderDashboard(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/', state }]}>
      <Link to="/" state={{ openRequests: 'outgoing' }}>
        Open a declined notice
      </Link>
      <Routes>
        <Route element={<Outlet context={{ openJoinClassModal }} />}>
          <Route path="/" element={<StudentHomeDashboard />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const BANNER = /not in any class yet/;

beforeEach(() => {
  clearInstitutionsCache();
  vi.resetAllMocks();
  classContext.selectedClass = SE101;
  classContext.classes = [SE101];
  preview.isPreviewing = false;
  api.getInstitutions.mockResolvedValue([]);
  api.getSchedule.mockResolvedValue({ lens: 'student', items: [] });
  api.getProjects.mockResolvedValue({ projects: [] });
  api.getProjectMembers.mockResolvedValue({ members: [] });
  api.getIncomingJoinRequests.mockResolvedValue({ requests: [] });
  api.getPendingTeamInvites.mockResolvedValue({ requests: [] });
  api.getMyJoinRequests.mockResolvedValue({ requests: [] });
});

describe('StudentHomeDashboard layout', () => {
  it('hands the move-in invitation the selected team', async () => {
    api.getProjects.mockResolvedValue({ projects: [{ id: 'p1', name: 'Team One' }] });
    renderDashboard();
    await waitFor(() =>
      expect(moveInInvite.mock.lastCall?.[0]).toEqual({ projectId: 'p1', teamName: 'Team One' }),
    );
  });

  it('hands the move-in invitation no team when the student has none', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('No pending requests.')).toBeInTheDocument());
    expect(moveInInvite.mock.lastCall?.[0]).toMatchObject({ projectId: null });
  });

  it('offers to join a class when the student is in none', () => {
    classContext.selectedClass = null;
    classContext.classes = [];
    renderDashboard();
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Join Class' }));
    expect(openJoinClassModal).toHaveBeenCalledTimes(1);
  });

  it('has no join banner or Join Class button for an enrolled student', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('No pending requests.')).toBeInTheDocument());
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /join/i })).not.toBeInTheDocument();
  });

  it('shows no banner to a student whose classes are all hidden: they are still enrolled', () => {
    classContext.selectedClass = null;
    renderDashboard();
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
  });

  it('has no quick-action toolbar', () => {
    renderDashboard();
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /messages/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /browse/i })).not.toBeInTheDocument();
  });

  it('has no deadlines card and reads no assignments', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('No pending requests.')).toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: /deadlines/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(api.getAssignments).not.toHaveBeenCalled();
    expect(api.getMySubmissions).not.toHaveBeenCalled();
  });

  it('shows each teammate with the kit avatar and no made-up presence dot', async () => {
    api.getProjects.mockResolvedValue({ projects: [{ id: 'p1', name: 'Team One' }] });
    api.getProjectMembers.mockResolvedValue({
      members: [
        { user_id: 'me', first_name: 'Maya', last_name: 'Chen', email: 'maya@ucsc.edu', project_role: 'owner' },
        { user_id: 'u2', first_name: 'Leo', last_name: 'Park', email: 'leo@ucsc.edu', project_role: 'member' },
        {
          user_id: 'u3',
          first_name: 'Ines',
          last_name: 'Ruiz',
          email: 'ines@ucsc.edu',
          project_role: 'member',
          image_url: 'https://example.test/ines.png',
        },
      ],
    });
    const { container } = renderDashboard();
    expect(await screen.findByText('Leo Park')).toBeInTheDocument();
    const team = screen.getByRole('heading', { name: 'Your team' }).closest('section')!;
    const avatars = [...team.querySelectorAll('.student-home__team-avatar-wrap > .gt-avatar')];
    expect(avatars.map((a) => a.textContent)).toEqual(['MC', 'LP', '']);
    expect(avatars[2]).toHaveAttribute('src', 'https://example.test/ines.png');
    // Beside the printed name, so screen readers hear each name once.
    for (const a of avatars) expect(a).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('[class*="status-dot"]')).toBeNull();
  });

  it('puts the Schedule in the main column and Requests directly below the team card', () => {
    const { container } = renderDashboard();
    const headings = (column: string) =>
      [...container.querySelectorAll(`.student-home__column--${column} h2`)].map((h) => h.textContent);
    expect(headings('main')).toEqual(['Schedule']);
    expect(headings('aside')).toEqual(['Your team', 'Requests']);
  });
});

describe('StudentHomeDashboard requests window', () => {
  const selectedTab = () => screen.getByRole('tab', { selected: true }).textContent;

  it('opens Incoming from its own button after a notification opened Outgoing', async () => {
    renderDashboard({ openRequests: 'outgoing' });
    await waitFor(() => expect(screen.getByText('No pending requests.')).toBeInTheDocument());
    expect(selectedTab()).toBe('Outgoing');

    fireEvent.click(screen.getByRole('button', { name: 'Close requests' }));
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See All' }));
    expect(selectedTab()).toBe('Incoming');
    await act(async () => {});
  });

  it('turns to Outgoing for a notification opened while Incoming is showing', async () => {
    renderDashboard({ openRequests: 'incoming' });
    await waitFor(() => expect(screen.getByText('No pending requests.')).toBeInTheDocument());
    expect(selectedTab()).toBe('Incoming');

    fireEvent.click(screen.getByRole('link', { name: 'Open a declined notice' }));
    await waitFor(() => expect(selectedTab()).toBe('Outgoing'));
    await act(async () => {});
  });
});

describe('StudentHomeDashboard schedule', () => {
  /** Tue Nov 10, 2026, 3:12 PM at UTC-8: Wednesday's deadline is in the week shown in any zone. */
  const NOW = new Date('2026-11-10T23:12:00Z');
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the selected class’s week from the endpoint, with no kind chips', async () => {
    api.getSchedule.mockResolvedValue({
      lens: 'student',
      items: [
        {
          id: 'deadline:a1',
          kind: 'deadline',
          title: 'TSR 4 due',
          starts_at: '2026-11-11T20:00:00Z',
          ends_at: null,
          all_day: false,
          assignment_id: 'a1',
          assignment_type: 'tsr',
        },
      ],
    });
    renderDashboard();
    expect(await screen.findByRole('link', { name: 'TSR 4 due' })).toHaveAttribute('href', '/app/assignments/a1');
    expect(api.getSchedule).toHaveBeenCalledWith('c1', expect.any(Date), expect.any(Date), expect.any(AbortSignal));
    expect(screen.getByRole('button', { name: 'This week' })).toBeDisabled();
    expect(screen.queryByRole('group', { name: 'Filter by kind' })).not.toBeInTheDocument();
    // Office hours are posted by the class's staff: a student has no button for them.
    expect(screen.queryByRole('button', { name: 'Office hours' })).not.toBeInTheDocument();
  });

  it('asks nothing with no class selected', async () => {
    classContext.selectedClass = null;
    renderDashboard();
    expect(await screen.findByText('Class events and deadlines will appear here.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('No pending requests.')).toBeInTheDocument());
    expect(api.getSchedule).not.toHaveBeenCalled();
  });

  it('asks nothing in the student preview, and says why it is empty', async () => {
    preview.isPreviewing = true;
    renderDashboard();
    expect(await screen.findByText("The schedule isn't part of the student preview.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('No pending requests.')).toBeInTheDocument());
    expect(api.getSchedule).not.toHaveBeenCalled();
  });
});
