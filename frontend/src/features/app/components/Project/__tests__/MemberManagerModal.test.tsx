import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { stubMotion } from '@/test/motion';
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
    rejectProjectJoinRequest: vi.fn(() => Promise.resolve({})),
    cancelTeamInvite: vi.fn(() => Promise.resolve({})),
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
    await user.click(screen.getByRole('tab', { name: /add members/i }));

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

describe('MemberManagerModal — someone without an email', () => {
  it('is shown, and found, by name', async () => {
    const olive = { first_name: 'Olive', last_name: 'Older' };
    vi.mocked(api.getClassStudents).mockResolvedValueOnce({
      students: [...students, { ...olive, id: 'u9', email: null as unknown as string, role: 'student', enrollment_role: 'student' }],
    });
    const member: ApiProjectMember = { ...olive, last_name: 'Oldest', user_id: 'u8', project_role: 'member', joined_at: '2017-10-01' };
    const user = userEvent.setup();
    render(
      <MemberManagerModal isOpen onClose={() => {}} projectId="p1" classId="c1" project={project} initialMembers={[member]} />,
    );
    expect(screen.getByText('Olive Oldest')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /add members/i }));
    expect(await screen.findByText('Olive Older')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Search members' }), 'olive old');
    expect(screen.getByText('Olive Older')).toBeInTheDocument();
    expect(screen.queryByText('kim.ta@ucsc.edu')).not.toBeInTheDocument();
    expect(screen.queryByText('Unknown')).not.toBeInTheDocument();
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
    await user.click(screen.getByRole('tab', { name: /add members/i }));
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
    await user.click(screen.getByRole('tab', { name: /add members/i }));
    await user.click(await screen.findByRole('button', { name: 'Add Kim Ta' }));

    await waitFor(() => expect(onMembersChange).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /has been invited/ })).toBeNull();
    // The parent reloads the team; the modal does not read it again.
    expect(api.getProjectMembers).not.toHaveBeenCalled();
  });
});

describe('MemberManagerModal — one button from Invite to Invited and back', () => {
  beforeEach(() => {
    classRole.current = 'student';
    vi.mocked(api.getProjectPendingInvites).mockResolvedValue({ invites: [{ user_id: 'u2', request_id: 'inv-2' }] } as never);
  });
  afterEach(() => {
    classRole.current = 'instructor';
    vi.mocked(api.getProjectPendingInvites).mockResolvedValue({ invites: [] });
    vi.mocked(api.cancelTeamInvite).mockReset();
  });

  async function openAdd() {
    const user = userEvent.setup();
    render(
      <MemberManagerModal isOpen onClose={() => {}} projectId="p1" classId="c1" project={project} initialMembers={[]} />,
    );
    await user.click(screen.getByRole('tab', { name: /add members/i }));
    return user;
  }

  it('cancels an invitation once, and keeps the focus on the button', async () => {
    let cancelled = () => {};
    vi.mocked(api.cancelTeamInvite).mockReturnValue(new Promise((resolve) => { cancelled = () => resolve({} as never); }));
    const user = await openAdd();
    const button = await screen.findByRole('button', { name: 'Kim Ta has been invited' });

    await user.hover(button);
    expect(button).toHaveAccessibleName('Cancel invite for Kim Ta');
    await user.click(button);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(api.cancelTeamInvite).toHaveBeenCalledTimes(1);
    expect(api.cancelTeamInvite).toHaveBeenCalledWith('inv-2');

    cancelled();
    await waitFor(() => expect(button).toHaveAccessibleName('Invite Kim Ta'));
    expect(button).toHaveFocus();
  });

  it('keeps the invitation and says why when cancelling is refused', async () => {
    vi.mocked(api.cancelTeamInvite).mockRejectedValue(new Error('They have already answered'));
    const user = await openAdd();
    const button = await screen.findByRole('button', { name: 'Kim Ta has been invited' });
    await user.click(button);
    expect(await screen.findByText('They have already answered')).toBeInTheDocument();
    expect(button).toHaveAccessibleName('Kim Ta has been invited');
  });

  it('is an Invite again, with the reason, when the invitation is refused', async () => {
    let refuse: (error: Error) => void = () => {};
    vi.mocked(api.addProjectMember).mockReturnValue(new Promise((_resolve, reject) => { refuse = reject; }));
    const user = await openAdd();
    const button = await screen.findByRole('button', { name: 'Invite Prof Lee' });
    await user.click(button);
    expect(button).toHaveAccessibleName('Adding... Prof Lee');
    expect(button).toHaveAttribute('aria-disabled', 'true');

    refuse(new Error('This team is full'));
    expect(await screen.findByText('This team is full')).toBeInTheDocument();
    expect(button).toHaveAccessibleName('Invite Prof Lee');
    expect(button).toHaveFocus();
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
    expect(screen.getByRole('tab', { name: 'Current Members 1' })).toBeInTheDocument();
    // The card stays until the parent has the team with the person in it.
    let teamRead = () => {};
    onMembersChange.mockReturnValue(new Promise<void>((resolve) => { teamRead = resolve; }));
    vi.mocked(api.getProjectJoinRequests).mockResolvedValue({ requests: [] });
    await user.click(accept);
    await waitFor(() => expect(onMembersChange).toHaveBeenCalledTimes(1));
    expect(api.acceptProjectJoinRequest).toHaveBeenCalledWith('r1');
    expect(accept).toBeInTheDocument();
    expect(api.getProjectJoinRequests).toHaveBeenCalledTimes(1);

    // The parent hands over the team it reloaded: shown as is, and the requests load once more.
    rerenderWith([ana, ben]);
    expect(screen.getByRole('tab', { name: 'Current Members 2' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept Ben Okafor' })).toBeNull();
    teamRead();
    await waitFor(() => expect(api.getProjectJoinRequests).toHaveBeenCalledTimes(2));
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

  it('takes a declined request off the list, and keeps it with the reason when that is refused', async () => {
    vi.mocked(api.getProjectJoinRequests).mockResolvedValueOnce({ requests: [request] });
    vi.mocked(api.rejectProjectJoinRequest).mockRejectedValueOnce(new Error('Already answered'));
    const user = userEvent.setup();
    const { onMembersChange } = renderModal([ana]);
    const decline = await screen.findByRole('button', { name: 'Decline Ben Okafor' });
    await user.click(decline);
    expect(await screen.findByText('Already answered')).toBeInTheDocument();
    expect(decline).toBeEnabled();

    await user.click(decline);
    await waitFor(() => expect(decline).not.toBeInTheDocument());
    expect(api.rejectProjectJoinRequest).toHaveBeenLastCalledWith('r1');
    expect(screen.queryByText('Already answered')).toBeNull();
    expect(onMembersChange).not.toHaveBeenCalled();
  });

  it('keeps a member and says why when removing them is refused', async () => {
    vi.mocked(api.removeProjectMember).mockRejectedValueOnce(new Error('They run the board'));
    const user = userEvent.setup();
    const { onMembersChange } = renderModal([ana, ben]);
    const remove = screen.getByRole('button', { name: 'Remove Ben Okafor' });
    await user.click(remove);
    expect(await screen.findByText('They run the board')).toBeInTheDocument();
    expect(remove).toBeEnabled();
    expect(onMembersChange).not.toHaveBeenCalled();
  });

  it('opens again with an empty search', async () => {
    const props = { onClose: () => {}, projectId: 'p1', classId: 'c1', project, initialMembers: [ana, ben] };
    const user = userEvent.setup();
    const { rerender } = render(<MemberManagerModal isOpen {...props} />);
    await user.click(screen.getByRole('tab', { name: /add members/i }));
    await user.type(screen.getByRole('searchbox', { name: 'Search members' }), 'nobody');
    rerender(<MemberManagerModal isOpen={false} {...props} />);
    rerender(<MemberManagerModal isOpen {...props} />);
    expect(screen.getByRole('searchbox', { name: 'Search members' })).toHaveValue('');
  });

  it('keeps the card and says why when the team has filled up meanwhile', async () => {
    vi.mocked(api.getProjectJoinRequests).mockResolvedValue({ requests: [request] });
    vi.mocked(api.acceptProjectJoinRequest).mockRejectedValueOnce(new Error('This team is full'));
    const user = userEvent.setup();
    const { onMembersChange } = renderModal([ana]);

    await user.click(await screen.findByRole('button', { name: 'Accept Ben Okafor' }));
    expect(await screen.findByText('This team is full')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept Ben Okafor' })).toBeEnabled();
    expect(onMembersChange).not.toHaveBeenCalled();
    expect(api.getProjectJoinRequests).toHaveBeenCalledTimes(1);

    // The error was about this tab's request, so it does not follow to the other tab.
    await user.click(screen.getByRole('tab', { name: /add members/i }));
    expect(screen.queryByText('This team is full')).toBeNull();
  });

  describe('with motion', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => motion.restore());

    it('glides an accepted person from the requests into the team', async () => {
      vi.mocked(api.getProjectJoinRequests).mockResolvedValue({ requests: [request] });
      // jsdom lays nothing out: the card sits higher among the requests than in the team.
      const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const top = this.classList.contains('member-manager__card--request') ? 100 : 300;
        return new DOMRect(0, top, 400, 60);
      });
      const drawn = vi.spyOn(Element.prototype, 'getClientRects')
        .mockReturnValue([new DOMRect(0, 0, 400, 60)] as unknown as DOMRectList);
      try {
        // The project page: it sets the team it has read again, then its promise settles.
        function Page() {
          const [members, setMembers] = useState([ana]);
          return (
            <MemberManagerModal
              isOpen onClose={() => {}} projectId="p1" classId="c1" project={project} initialMembers={members}
              onMembersChange={async () => setMembers([ana, ben])}
            />
          );
        }
        const user = userEvent.setup();
        render(<Page />);
        await waitFor(() => expect(api.getProjectJoinRequests).toHaveBeenCalled());
        await motion.finish(); // the sheet comes to rest, then the requests unfold
        const accept = await screen.findByRole('button', { name: 'Accept Ben Okafor' });
        await motion.finish();

        await user.click(accept);
        await screen.findByRole('tab', { name: 'Current Members 2' });
        // One of them at a time: the request is gone the moment the member is there.
        expect(screen.getAllByText('ben.okafor@ucsc.edu')).toHaveLength(1);
        const card = screen.getByText('ben.okafor@ucsc.edu').closest('[data-reorder-id]');
        expect(card).toHaveClass('member-manager__card--member', 'gt-moved');
      } finally {
        rect.mockRestore();
        drawn.mockRestore();
      }
    });

    it('keeps the class on screen while the dialog leaves', async () => {
      const props = { onClose: () => {}, projectId: 'p1', classId: 'c1', project, initialMembers: [ana] };
      const user = userEvent.setup();
      const { rerender } = render(<MemberManagerModal isOpen {...props} />);
      await motion.finish();
      await user.click(screen.getByRole('tab', { name: /add members/i }));
      await screen.findByText('kim.ta@ucsc.edu');

      rerender(<MemberManagerModal isOpen={false} {...props} />);
      expect(screen.getByText('kim.ta@ucsc.edu')).toBeInTheDocument();
      expect(document.querySelector('[aria-busy="true"]')).toBeNull();
      await motion.finish();
      expect(screen.queryByText('kim.ta@ucsc.edu')).toBeNull();
    });

    it('leaves the focus on another request when one joins the team', async () => {
      const other: ApiProjectJoinRequest = { ...request, request_id: 'r2', user_id: 'u-cam', email: 'cam.diaz@ucsc.edu' };
      vi.mocked(api.getProjectJoinRequests).mockResolvedValue({ requests: [request, other] });
      const { rerenderWith } = renderModal([ana]);
      await waitFor(() => expect(api.getProjectJoinRequests).toHaveBeenCalled());
      await motion.finish();
      const decline = await screen.findByRole('button', { name: 'Decline Cam Diaz' });
      await motion.finish();
      decline.focus();

      rerenderWith([ana, ben]);
      expect(screen.queryByRole('button', { name: 'Accept Ben Okafor' })).toBeNull();
      expect(decline).toHaveFocus();
    });

    it('folds a removed member out, out of reach while leaving', async () => {
      const { rerenderWith } = renderModal([ana, ben]);
      rerenderWith([ana]);
      expect(screen.getByText('ben.okafor@ucsc.edu').closest('[inert]')).not.toBeNull();
      await motion.finish();
      expect(screen.queryByText('ben.okafor@ucsc.edu')).toBeNull();
    });
  });
});
