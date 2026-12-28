import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiIncomingJoinRequest, ApiProjectJoinRequest } from '@/lib/api';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getProjectMembers: vi.fn(),
  getIncomingJoinRequests: vi.fn(),
  getPendingTeamInvites: vi.fn(),
  getMyJoinRequests: vi.fn(),
  getInstitutions: vi.fn(),
  getSchedule: vi.fn(),
  acceptProjectJoinRequest: vi.fn(),
  rejectProjectJoinRequest: vi.fn(),
  dismissJoinRequest: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));
const SE101 = { id: 'c1', name: 'SE 101' };
const SE102 = { id: 'c2', name: 'SE 102' };
const chosen = vi.hoisted(() => ({ current: { id: 'c1', name: 'SE 101' } }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: chosen.current, classes: [SE101, SE102] }),
  useSelectedClassRole: () => 'student',
}));
vi.mock('@/lib/auth', () => ({ useUser: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));
vi.mock('@features/connector/components/MoveInInvite', () => ({ default: () => null }));
vi.mock('@features/schedule/components/HomeScheduleCard', () => ({ HomeScheduleCard: () => null }));

import { clearInstitutionsCache } from '@/lib/institutions';
import RequestsModal from '../RequestsModal';
import StudentHomeDashboard from '../StudentHomeDashboard';

const incoming = (id: string, project: string): ApiIncomingJoinRequest => ({
  request_id: id, user_id: `user-${id}`, email: 'grace.hopper@ucsc.edu', status: 'pending',
  project_id: `project-${id}`, project_name: project, member_count: 2,
});
const denied = (id: string, project: string): ApiProjectJoinRequest => ({
  request_id: id, user_id: 'me', status: 'rejected', project_id: `project-${id}`, project_name: project, member_count: 3,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const dashboard = () => (
    <MemoryRouter>
      <Routes>
        <Route element={<Outlet context={{ openJoinClassModal: vi.fn() }} />}>
          <Route path="/" element={<StudentHomeDashboard />} />
        </Route>
      </Routes>
    </MemoryRouter>
);
const renderDashboard = () => render(dashboard());
const cardOf = (project: string) => screen.getByRole('heading', { name: project }).closest('[data-row]') as HTMLElement;
const inCard = (project: string, button: string) => within(cardOf(project)).getByRole('button', { name: button });

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  clearInstitutionsCache();
  chosen.current = SE101;
  vi.resetAllMocks();
  api.getInstitutions.mockResolvedValue([]);
  api.getProjects.mockResolvedValue({ projects: [] });
  api.getProjectMembers.mockResolvedValue({ members: [] });
  api.getIncomingJoinRequests.mockResolvedValue({ requests: [incoming('a', 'Robot Arm'), incoming('b', 'Tide Clock')] });
  api.getPendingTeamInvites.mockResolvedValue({ requests: [] });
  api.getMyJoinRequests.mockResolvedValue({ requests: [denied('d', 'Weather Station')] });
  motion = stubMotion();
});
afterEach(() => motion.restore());

describe('the Requests card', () => {
  it('waits for both sides, arrives once, and stays while it is read again', async () => {
    const sent = deferred<{ requests: ApiProjectJoinRequest[] }>();
    api.getMyJoinRequests.mockReturnValue(sent.promise);
    renderDashboard();
    await waitFor(() => expect(api.getIncomingJoinRequests).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText('Robot Arm')).not.toBeInTheDocument();

    await act(async () => sent.resolve({ requests: [denied('d', 'Weather Station')] }));
    expect(motion.played.map(({ el }) => (el as HTMLElement).dataset.row)).toEqual(['a', 'b', 'd']);
    await motion.finish();
    motion.played.length = 0;

    // A failed answer reads the side again, which fails too: the cards stay.
    api.rejectProjectJoinRequest.mockRejectedValue(new Error('no'));
    api.getIncomingJoinRequests.mockRejectedValue(new Error('no'));
    fireEvent.click(inCard('Robot Arm', 'Deny'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not deny this request');
    await act(async () => {});
    expect(inCard('Robot Arm', 'Deny')).toBeEnabled();
    expect(cardOf('Weather Station')).toBeInTheDocument();
    expect(motion.played).toHaveLength(0);
  });

  it('folds an answered card away and passes the focus to the next one, then to the heading', async () => {
    api.acceptProjectJoinRequest.mockResolvedValue({});
    renderDashboard();
    await screen.findByText('Robot Arm');
    await motion.finish();

    const accept = inCard('Robot Arm', 'Accept');
    const gone = cardOf('Robot Arm');
    accept.focus();
    fireEvent.click(accept);
    expect(accept).toHaveAccessibleName('Accepting…');
    expect(accept).toHaveFocus();
    await waitFor(() => expect(gone.closest('[inert]')).not.toBeNull());
    expect(gone).toHaveTextContent('Robot Arm');
    expect(inCard('Tide Clock', 'Accept')).toHaveFocus();
    await motion.finish();
    expect(gone).not.toBeInTheDocument();

    fireEvent.click(inCard('Tide Clock', 'Accept'));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Requests' })).toHaveFocus());
  });

  it('answers two within a second without mixing them up', async () => {
    const first = deferred<object>();
    const second = deferred<object>();
    api.acceptProjectJoinRequest.mockReturnValue(first.promise);
    api.rejectProjectJoinRequest.mockReturnValue(second.promise);
    renderDashboard();
    await screen.findByText('Robot Arm');
    await motion.finish();
    const [arm, tide] = [cardOf('Robot Arm'), cardOf('Tide Clock')];

    fireEvent.click(inCard('Robot Arm', 'Accept'));
    fireEvent.click(inCard('Tide Clock', 'Deny'));
    expect(within(arm).getByRole('button', { name: 'Accepting…' })).toBeInTheDocument();
    await act(async () => first.resolve({}));
    expect(arm.closest('[inert]')).not.toBeNull();
    expect(within(tide).getByRole('button', { name: 'Denying…' })).toBeInTheDocument();

    await act(async () => second.resolve({}));
    expect(tide.closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(screen.queryByText('Robot Arm')).not.toBeInTheDocument();
    expect(screen.queryByText('Tide Clock')).not.toBeInTheDocument();
    expect(cardOf('Weather Station')).toBeInTheDocument();
  });

  it('passes the focus over a request that is still being answered', async () => {
    api.acceptProjectJoinRequest.mockReturnValue(new Promise(() => {}));
    api.rejectProjectJoinRequest.mockResolvedValue({});
    renderDashboard();
    await screen.findByText('Robot Arm');
    fireEvent.click(inCard('Robot Arm', 'Accept'));
    inCard('Tide Clock', 'Deny').focus();
    fireEvent.click(inCard('Tide Clock', 'Deny'));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Requests' })).toHaveFocus());
  });

  it('shows another class’s requests, whatever comes of an answer still on its way', async () => {
    for (const settle of ['resolve', 'reject'] as const) {
      chosen.current = SE101;
      const answer = deferred<object>();
      const theirs = deferred<{ requests: ApiIncomingJoinRequest[] }>();
      api.rejectProjectJoinRequest.mockReturnValue(answer.promise);
      api.getIncomingJoinRequests.mockImplementation((id: string) =>
        id === 'c2' ? theirs.promise : Promise.resolve({ requests: [incoming('a', 'Robot Arm')] }));
      const { rerender, unmount } = renderDashboard();
      await screen.findByText('Robot Arm');
      fireEvent.click(inCard('Robot Arm', 'Deny'));
      chosen.current = SE102;
      rerender(dashboard());
      await act(async () => answer[settle]({}));
      await act(async () => theirs.resolve({ requests: [incoming('z', 'Kiln Timer')] }));
      expect(cardOf('Kiln Timer')).toBeInTheDocument();
      expect(screen.queryByText('Robot Arm')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('leaves an answered request out of a read that was under way, and takes the rest of it', async () => {
    const stale = deferred<{ requests: ApiIncomingJoinRequest[] }>();
    const accepting = deferred<object>();
    api.acceptProjectJoinRequest.mockReturnValue(accepting.promise);
    api.rejectProjectJoinRequest.mockRejectedValue(new Error('no'));
    renderDashboard();
    await screen.findByText('Robot Arm');
    await motion.finish();

    api.getIncomingJoinRequests.mockReturnValue(stale.promise);
    fireEvent.click(inCard('Robot Arm', 'Accept'));
    fireEvent.click(inCard('Tide Clock', 'Deny'));
    await screen.findByRole('alert');
    await act(async () => accepting.resolve({}));
    await motion.finish();
    await act(async () => stale.resolve({ requests: [incoming('a', 'Robot Arm'), incoming('b', 'Tide Clock'), incoming('n', 'Kiln Timer')] }));
    expect(screen.queryByText('Robot Arm')).not.toBeInTheDocument();
    expect(cardOf('Tide Clock')).toBeInTheDocument();
    expect(cardOf('Kiln Timer')).toBeInTheDocument();
  });
});

describe('dismissing a denied request', () => {
  it('folds its card away, and keeps it when the answer fails', async () => {
    api.dismissJoinRequest.mockRejectedValueOnce(new Error('no')).mockResolvedValue({});
    renderDashboard();
    await screen.findByText('Weather Station');
    fireEvent.click(inCard('Weather Station', 'Dismiss'));
    await waitFor(() => expect(api.getMyJoinRequests).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(inCard('Weather Station', 'Dismiss')).toBeInTheDocument());

    const gone = cardOf('Weather Station');
    fireEvent.click(inCard('Weather Station', 'Dismiss'));
    await waitFor(() => expect(gone.closest('[inert]')).not.toBeNull());
    await motion.finish();
    expect(gone).not.toBeInTheDocument();
    expect(cardOf('Robot Arm')).toBeInTheDocument();
  });
});

describe('what a request says', () => {
  const requestedAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
  beforeEach(() => {
    api.getIncomingJoinRequests.mockResolvedValue({ requests: [{ ...incoming('a', 'Robot Arm'), member_count: 1, message: 'I know CSV.', requested_at: requestedAt }] });
    api.getPendingTeamInvites.mockResolvedValue({ requests: [incoming('i', 'Kiln Timer')] });
    api.getMyJoinRequests.mockResolvedValue({ requests: [
      { ...denied('w', 'Tide Clock'), status: 'pending', member_count: 1, sponsor_company: 'Acme', course_label: 'CSE 115B', requested_at: requestedAt },
    ] });
  });
  const saysIncoming = () => {
    expect(cardOf('Robot Arm')).toHaveTextContent(/wants to join this project.*I know CSV\..*1 Member(?!s)/);
    expect(cardOf('Kiln Timer')).toHaveTextContent(/invited you to join this project.*2 Members/);
  };
  const saysOutgoing = () => {
    expect(cardOf('Tide Clock')).toHaveTextContent(/CSE 115B.*1 Member(?!s).*Company Sponsored/);
    expect(within(cardOf('Tide Clock')).queryByRole('button')).not.toBeInTheDocument();
  };

  it('on Home', async () => {
    renderDashboard();
    await screen.findByText('Robot Arm');
    saysIncoming();
    saysOutgoing();
  });

  it('in the dialog', async () => {
    render(<RequestsModal isOpen onClose={() => {}} classId="c1" />);
    await screen.findByText('Robot Arm');
    saysIncoming();
    fireEvent.click(screen.getByRole('tab', { name: /Outgoing/ }));
    saysOutgoing();
  });
});

describe('Your team', () => {
  it('arrives once, and choosing another team swaps the names at once', async () => {
    api.getProjects.mockResolvedValue({ projects: [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }] });
    api.getProjectMembers.mockImplementation((id: string) =>
      Promise.resolve({ members: [{ user_id: id, first_name: id === 'p1' ? 'Ada' : 'Ines', project_role: 'member' }] }));
    api.getIncomingJoinRequests.mockResolvedValue({ requests: [] });
    api.getMyJoinRequests.mockResolvedValue({ requests: [] });
    renderDashboard();
    await screen.findByText('Ada');
    expect(motion.played.filter(({ el }) => el.matches('.student-home__team-item'))).toHaveLength(1);
    motion.played.length = 0;
    fireEvent.change(screen.getByLabelText('Select project to view team'), { target: { value: 'p2' } });
    await screen.findByText('Ines');
    expect(motion.played).toHaveLength(0);
  });
});

describe('the Requests dialog', () => {
  const dialog = (isOpen: boolean, onClose = () => {}, initialTab?: 'outgoing') => (
    <RequestsModal isOpen={isOpen} onClose={onClose} classId="c1" initialTab={initialTab} />
  );

  it('keeps its cards while it leaves, and is gone once it has', async () => {
    const { rerender } = render(dialog(true, undefined, 'outgoing'));
    await screen.findByText('Weather Station');
    rerender(dialog(false));
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('inert');
    expect(screen.getByText('Weather Station')).toBeInTheDocument();
    await motion.finish();
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument();
  });

  it('holds itself open while a request is answered, then folds the card away and passes the focus on', async () => {
    const answer = deferred<object>();
    api.acceptProjectJoinRequest.mockReturnValue(answer.promise);
    const onClose = vi.fn();
    render(dialog(true, onClose));
    await screen.findByText('Robot Arm');
    const gone = cardOf('Robot Arm');
    inCard('Robot Arm', 'Accept').focus();
    fireEvent.click(inCard('Robot Arm', 'Accept'));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();

    await act(async () => answer.resolve({}));
    expect(gone.closest('[inert]')).not.toBeNull();
    expect(inCard('Tide Clock', 'Accept')).toHaveFocus();
    fireEvent.click(inCard('Tide Clock', 'Accept'));
    await waitFor(() => expect(screen.getByRole('tab', { name: /Incoming/ })).toHaveFocus());
    await motion.finish();
    expect(await screen.findByText('No incoming requests right now.')).toBeInTheDocument();
  });

  it('says so when the requests cannot be loaded', async () => {
    api.getIncomingJoinRequests.mockRejectedValue(new Error('no'));
    render(dialog(true));
    expect(await screen.findByText('Could not load requests. Please try again.')).toBeInTheDocument();
    expect(screen.queryByText('Loading requests…')).not.toBeInTheDocument();
  });

  it('finishes loading when an answer lands before the load does', async () => {
    const answer = deferred<object>();
    const load = deferred<{ requests: ApiIncomingJoinRequest[] }>();
    api.rejectProjectJoinRequest.mockReturnValue(answer.promise);
    const { rerender } = render(dialog(true));
    await screen.findByText('Robot Arm');
    fireEvent.click(inCard('Robot Arm', 'Decline'));
    api.getIncomingJoinRequests.mockReturnValue(load.promise);
    rerender(dialog(true, undefined, 'outgoing'));
    await act(async () => answer.resolve({}));
    await act(async () => load.resolve({ requests: [incoming('a', 'Robot Arm'), incoming('b', 'Tide Clock')] }));
    expect(screen.queryByText('Loading requests…')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Incoming/ }));
    expect(cardOf('Tide Clock')).toBeInTheDocument();
    expect(screen.queryByText('Robot Arm')).not.toBeInTheDocument();
  });

  it('folds the error of a failed answer in, and out with its words when it is tried again', async () => {
    api.dismissJoinRequest.mockRejectedValueOnce(new Error('no')).mockReturnValue(new Promise(() => {}));
    render(dialog(true, undefined, 'outgoing'));
    await screen.findByText('Weather Station');
    fireEvent.click(inCard('Weather Station', 'Dismiss'));
    const alert = await screen.findByText('Could not dismiss this request. Please try again.');
    expect(cardOf('Weather Station')).toBeInTheDocument();
    await waitFor(() => expect(inCard('Weather Station', 'Dismiss')).toBeEnabled());
    await motion.finish();
    fireEvent.click(inCard('Weather Station', 'Dismiss'));
    expect(alert).toHaveTextContent('Could not dismiss this request.');
    expect(alert.closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(alert).not.toBeInTheDocument();
  });
});
