import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type { ApiProject, ApiProjectJoinRequest, ApiProjectMember, ApiStudent } from '@/lib/api';

const students = vi.hoisted((): ApiStudent[] => [
  // An instructor account enrolled in this class as a student.
  { id: 'u1', email: 'prof.lee@ucsc.edu', role: 'instructor', enrollment_role: 'student' },
  { id: 'u2', email: 'kim.ta@ucsc.edu', role: 'student', enrollment_role: 'ta' },
]);
vi.mock('@/lib/api', () => ({
  api: {
    getProjectMembers: vi.fn(() => Promise.resolve({ members: [] })),
    getProjectJoinRequests: vi.fn(() => Promise.resolve({ requests: [] })),
    getClassStudents: vi.fn(() => Promise.resolve({ students })),
    getProjectPendingInvites: vi.fn(() => Promise.resolve({ invites: [] })),
    addProjectMember: vi.fn(),
    acceptProjectJoinRequest: vi.fn(() => Promise.resolve({})),
    removeProjectMember: vi.fn(() => Promise.resolve({})),
  },
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
const classRole = vi.hoisted(() => ({ current: 'instructor' }));
vi.mock('@/lib/classContext', () => ({ useClassRole: () => classRole.current }));
vi.mock('@features/messages/components/MessageButton', () => ({ MessageButton: () => null }));

import MemberManagerModal from '../MemberManagerModal';

const project = { id: 'p1', name: 'Team Rocket', team_size: 4 } as ApiProject;

describe('MemberManagerModal — Add Members', () => {
  it('tags each person with their role in the class, not their account role', async () => {
    const user = userEvent.setup();
    render(
      <MemberManagerModal isOpen onClose={() => {}} projectId="p1" classId="c1" project={project} initialMembers={[]} />,
    );
    await user.click(screen.getByRole('button', { name: /add members/i }));

    const card = (email: string) => screen.getByText(email).closest('li') as HTMLElement;
    expect(await screen.findByText('prof.lee@ucsc.edu')).toBeInTheDocument();
    expect(within(card('prof.lee@ucsc.edu')).getByText('Student')).toBeInTheDocument();
    expect(within(card('kim.ta@ucsc.edu')).getByText('TA')).toBeInTheDocument();
    expect(screen.queryByText('instructor')).not.toBeInTheDocument();

    // The search matches the tag shown, not the account role behind it.
    await user.type(screen.getByRole('searchbox', { name: 'Search members' }), 'instructor');
    expect(screen.getByText('No matches for your search.')).toBeInTheDocument();
  });
});

describe('MemberManagerModal — adding and inviting', () => {
  afterEach(() => {
    classRole.current = 'instructor';
  });

  it("shows a Product Owner's add as the invitation the answer names", async () => {
    classRole.current = 'student';
    vi.mocked(api.addProjectMember).mockResolvedValue({
      id: 'req-1',
      project_id: 'p1',
      user_id: 'u2',
      request_status: 'pending',
      invited_by: 'me',
      message: null,
    });
    const user = userEvent.setup();
    render(
      <MemberManagerModal isOpen onClose={() => {}} projectId="p1" classId="c1" project={project} initialMembers={[]} />,
    );
    await user.click(screen.getByRole('button', { name: /add members/i }));
    await user.click(await screen.findByRole('button', { name: 'Invite Kim Ta' }));

    expect(api.addProjectMember).toHaveBeenCalledWith('p1', { user_id: 'u2', role: 'member' });
    expect(
      await screen.findByRole('button', { name: /Kim Ta has been invited|Cancel invite for Kim Ta/ }),
    ).toBeInTheDocument();
  });

  it("refreshes the team after the class instructor's add", async () => {
    vi.mocked(api.addProjectMember).mockResolvedValue({ project_id: 'p1', user_id: 'u2', role: 'scrum master' });
    const onMembersChange = vi.fn();
    const user = userEvent.setup();
    render(
      <MemberManagerModal
        isOpen
        onClose={() => {}}
        projectId="p1"
        classId="c1"
        project={project}
        initialMembers={[]}
        onMembersChange={onMembersChange}
      />,
    );
    await user.click(screen.getByRole('button', { name: /add members/i }));
    await user.click(await screen.findByRole('button', { name: 'Add Kim Ta' }));

    await waitFor(() => expect(onMembersChange).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /has been invited/ })).toBeNull();
    // The parent reloads the team; the modal does not read it again.
    expect(api.getProjectMembers).not.toHaveBeenCalled();
  });
});

describe('MemberManagerModal — the team and its requests', () => {
  const ana = { user_id: 'u-ana', email: 'ana.lopez@ucsc.edu', project_role: 'owner' } as ApiProjectMember;
  const ben = { user_id: 'u-ben', email: 'ben.okafor@ucsc.edu', project_role: 'member' } as ApiProjectMember;
  const request: ApiProjectJoinRequest = {
    request_id: 'r1',
    user_id: 'u-ben',
    email: 'ben.okafor@ucsc.edu',
    // The requester's account role: never shown, since it says nothing of their role in the class.
    user_role: 'instructor',
    status: 'pending',
  };

  afterEach(() => {
    classRole.current = 'instructor';
    vi.mocked(api.getProjectMembers).mockClear();
    vi.mocked(api.getProjectJoinRequests).mockReset();
    vi.mocked(api.getProjectJoinRequests).mockResolvedValue({ requests: [] });
  });

  function renderModal(initialMembers: ApiProjectMember[], onMembersChange = vi.fn()) {
    const props = {
      isOpen: true,
      onClose: () => {},
      projectId: 'p1',
      classId: 'c1',
      project,
      onMembersChange,
    };
    const view = render(<MemberManagerModal {...props} initialMembers={initialMembers} />);
    return {
      onMembersChange,
      rerenderWith: (members: ApiProjectMember[]) =>
        view.rerender(<MemberManagerModal {...props} initialMembers={members} />),
    };
  }

  it("shows a join request without the requester's account role", async () => {
    vi.mocked(api.getProjectJoinRequests).mockResolvedValue({ requests: [request] });
    renderModal([ana]);

    const card = (await screen.findByRole('button', { name: 'Accept Ben Okafor' })).closest('li') as HTMLElement;
    expect(within(card).getByText('ben.okafor@ucsc.edu')).toBeInTheDocument();
    expect(within(card).queryByText('instructor')).not.toBeInTheDocument();
  });

  it('shows the members it is given, and reads only the requests: on opening and after a decision', async () => {
    vi.mocked(api.getProjectJoinRequests).mockResolvedValue({ requests: [request] });
    const user = userEvent.setup();
    const { onMembersChange, rerenderWith } = renderModal([ana]);

    const accept = await screen.findByRole('button', { name: 'Accept Ben Okafor' });
    expect(screen.getByText('Current Members (1)')).toBeInTheDocument();
    await user.click(accept);
    await waitFor(() => expect(onMembersChange).toHaveBeenCalledTimes(1));
    expect(api.acceptProjectJoinRequest).toHaveBeenCalledWith('r1');

    // The parent hands over the team it reloaded: shown as is, with nothing read again.
    rerenderWith([ana, ben]);
    expect(screen.getByText('Current Members (2)')).toBeInTheDocument();
    expect(api.getProjectJoinRequests).toHaveBeenCalledTimes(1);

    // Once the accepted card has left, the requests load once more.
    vi.mocked(api.getProjectJoinRequests).mockResolvedValue({ requests: [] });
    // jsdom has no AnimationEvent, so React listens for the prefixed name.
    fireEvent(accept.closest('li') as HTMLElement, new Event('webkitAnimationEnd', { bubbles: true }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Accept Ben Okafor' })).toBeNull());
    expect(api.getProjectJoinRequests).toHaveBeenCalledTimes(2);
    expect(api.getProjectMembers).not.toHaveBeenCalled();
  });

  it("gives an admin no Remove on the Product Owner's row", () => {
    const me = { user_id: 'me', email: 'me@ucsc.edu', project_role: 'admin' } as ApiProjectMember;
    const cam = { user_id: 'u-cam', email: 'cam.diaz@ucsc.edu', project_role: 'product owner' } as ApiProjectMember;
    classRole.current = 'student';
    const { rerenderWith } = renderModal([me, cam, ben]);
    expect(screen.queryByRole('button', { name: 'Remove Cam Diaz' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Ben Okafor' })).toBeInTheDocument();

    classRole.current = 'instructor';
    rerenderWith([cam, ben]);
    expect(screen.getByRole('button', { name: 'Remove Cam Diaz' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Ben Okafor' })).toBeInTheDocument();
  });

  it('asks the parent for the team after a remove, without reading it itself', async () => {
    const user = userEvent.setup();
    const { onMembersChange, rerenderWith } = renderModal([ana, ben]);

    await user.click(screen.getByRole('button', { name: 'Remove Ben Okafor' }));
    expect(api.removeProjectMember).toHaveBeenCalledWith('p1', 'u-ben');
    await waitFor(() => expect(onMembersChange).toHaveBeenCalledTimes(1));

    rerenderWith([ana]);
    expect(screen.queryByText('ben.okafor@ucsc.edu')).toBeNull();
    expect(api.getProjectMembers).not.toHaveBeenCalled();
    expect(api.getProjectJoinRequests).toHaveBeenCalledTimes(1);
  });
});
