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
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: SE101, classes: [SE101] }),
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
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route element={<Outlet context={{ openJoinClassModal: vi.fn() }} />}>
          <Route path="/" element={<StudentHomeDashboard />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}
const cardOf = (project: string) => screen.getByRole('heading', { name: project }).closest('[data-row]') as HTMLElement;
const inCard = (project: string, button: string) => within(cardOf(project)).getByRole('button', { name: button });

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  clearInstitutionsCache();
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

  it('answers two within a second without mixing them up, and a read that started before does not bring one back', async () => {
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

  it('drops a read that was under way when another request was answered', async () => {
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
    await act(async () => stale.resolve({ requests: [incoming('a', 'Robot Arm'), incoming('b', 'Tide Clock')] }));
    expect(screen.queryByText('Robot Arm')).not.toBeInTheDocument();
    expect(cardOf('Tide Clock')).toBeInTheDocument();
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
