import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiProject, ApiProjectMember } from '@/lib/api';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';

const updateProject = vi.hoisted(() => vi.fn());
const deleteProject = vi.hoisted(() => vi.fn());
const assignProductOwner = vi.hoisted(() => vi.fn());
const removeProductOwner = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ api: { updateProject, deleteProject, assignProductOwner, removeProductOwner } }));
const uploadProjectLogo = vi.hoisted(() => vi.fn());
vi.mock('@/lib/projectLogo', () => ({ uploadProjectLogo }));

import EditProjectModal, { type EditProjectModalProps } from '../EditProjectModal';

const project = { id: 'p1', class_id: 'c1', name: 'Alpha', created_by: 'u-po', team_size: 4 } as ApiProject;
const NOW = new Date('2026-10-20T22:12:00Z');
// A fixed-offset zone: no daylight-saving rules to change under the test (AGENTS.md).
const ZONE = 'Etc/GMT+8';

/** A pending promise the test settles. */
function pending<T = unknown>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderModal(props: Partial<EditProjectModalProps> = {}) {
  const onClose = vi.fn();
  const onDelete = vi.fn();
  render(<EditProjectModal isOpen onClose={onClose} onDelete={onDelete} project={project} projectMembers={[]} {...props} />);
  return { onClose, onDelete };
}

/** The project page's way in: a button that opens the modal and gets focus back. */
function Page(props: Partial<EditProjectModalProps>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Edit Project/Roles</button>
      <EditProjectModal isOpen={open} onClose={() => setOpen(false)} project={project} projectMembers={[]} {...props} />
    </>
  );
}

const dialog = () => screen.getByRole('dialog', { name: 'Edit Project' });

/** The dialog moves focus in a moment after it opens: let that moment pass. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
  updateProject.mockReset();
  deleteProject.mockReset();
  assignProductOwner.mockReset();
  removeProductOwner.mockReset();
});

describe('EditProjectModal', () => {
  it('is a dialog named Edit Project, described by its subtitle, on the shared Modal', async () => {
    renderModal();
    expect(dialog()).toHaveAccessibleDescription('Manage your project configuration and team roles');
    expect(dialog()).toHaveClass('gt-modal', 'gt-modal--lg', 'edit-project');
    expect(within(dialog()).getByRole('button', { name: 'Close' })).toHaveClass('gt-icon-button');
    // The tab strip sits in the header's slot, under the title.
    expect(within(dialog()).getByRole('tab', { name: 'Details' }).closest('.gt-modal__tabs')).not.toBeNull();
    // Opened on Details, focus moves to the first field.
    await settle();
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveFocus();
  });

  it('switches sections from a tablist in its header, linked to the panels, by click or arrow key', async () => {
    const user = userEvent.setup();
    renderModal({ viewerIsProductOwner: true, meetingsList: { meetings: [], now: NOW, zone: ZONE, schoolZone: ZONE } });
    await settle();
    const list = within(dialog()).getByRole('tablist', { name: 'Edit project sections' });
    expect(list.closest('.gt-modal__tabs')).not.toBeNull();
    expect(within(list).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Details', 'Team', 'Meetings']);
    // On phones the tabs show their icons alone, and keep their names.
    expect(list).toHaveClass('gt-tabs--collapse');
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Details' })).toContainElement(screen.getByRole('textbox', { name: 'Project name' }));

    screen.getByRole('tab', { name: 'Details' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Team' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Team' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Team' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Meetings' }));
    expect(screen.getByRole('tabpanel', { name: 'Meetings' })).toContainElement(screen.getByRole('region', { name: 'Team meetings' }));
  });

  it('gives the Product Owner no Meetings tab without the team’s meetings (and their school’s zone) to show', () => {
    renderModal({ viewerIsProductOwner: true, initialTab: 'meetings' });
    const list = within(dialog()).getByRole('tablist', { name: 'Edit project sections' });
    expect(within(list).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Details', 'Team']);
    // Asked to open on Meetings, it opens on Details instead.
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
  });

  it('calls a member without an email by their name', () => {
    const member: ApiProjectMember = { user_id: 'u8', first_name: 'Olive', last_name: 'Older', project_role: 'member', joined_at: '2017-10-01' };
    renderModal({ projectMembers: [member], initialTab: 'team' });
    expect(screen.getAllByText('Olive Older').length).toBeGreaterThan(0);
    expect(screen.queryByText('Unknown')).not.toBeInTheDocument();
  });

  it('is named Manage Project Admins for someone who only manages admins', () => {
    renderModal({ canEditProjectDetails: false, canManageAdmins: true });
    const admins = screen.getByRole('dialog', { name: 'Manage Project Admins' });
    expect(admins).toHaveAccessibleDescription('Assign or revoke admin access for project members');
    expect(within(admins).queryByRole('tab', { name: 'Details' })).not.toBeInTheDocument();
    // With no tab strip, the Team content sits in the body with no panel around it.
    expect(within(admins).queryByRole('tablist')).not.toBeInTheDocument();
    expect(within(admins).queryByRole('tabpanel')).not.toBeInTheDocument();
    expect(within(admins).getByText('Admin Access')).toBeInTheDocument();
    expect(within(admins).queryByRole('button', { name: /Delete Project/ })).not.toBeInTheDocument();
  });

  it('gives focus back to the button that opened it', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Edit Project/Roles' });
    await user.click(opener);
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(opener).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Esc with the delete confirm open closes only the confirm', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();
    const del = within(dialog()).getByRole('button', { name: 'Delete Project' });
    expect(del).toHaveClass('gt-button--danger-ghost');
    await user.click(del);
    const question = screen.getByRole('alertdialog', { name: 'Delete project?' });
    expect(within(question).getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(del).toHaveFocus();
    expect(dialog()).toBeInTheDocument();

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Esc inside the meeting form cancels the form and keeps the modal open', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal({
      viewerIsProductOwner: true,
      meetingsList: { meetings: [], now: NOW, zone: ZONE, schoolZone: ZONE, onCreate: vi.fn() },
    });
    await user.click(screen.getByRole('tab', { name: 'Meetings' }));
    await user.click(screen.getByRole('button', { name: 'Add meeting' }));
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('form', { name: 'New meeting' })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('while saving, Esc, the scrim and the × do not close, and Save keeps focus, busy', async () => {
    const user = userEvent.setup();
    const save = pending();
    updateProject.mockReturnValue(save.promise);
    const { onClose } = renderModal();
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), ' 2');
    const saveButton = screen.getByRole('button', { name: 'Save Changes' });
    await user.click(saveButton);

    expect(saveButton).toHaveFocus();
    expect(saveButton).toHaveAttribute('aria-busy', 'true');
    expect(saveButton).toHaveAccessibleName('Saving…');
    expect(within(dialog()).getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(within(dialog()).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await user.keyboard('{Escape}');
    fireEvent.mouseDown(dialog().parentElement as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => save.resolve({ project }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows a refused save as an alert above the actions, keeping what was typed', async () => {
    const user = userEvent.setup();
    updateProject.mockRejectedValue(new Error('Project name is taken'));
    renderModal();
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), ' 2');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Project name is taken');
    expect(alert).toHaveClass('gt-alert--error');
    // Pinned with the actions, so it is in view wherever the body has scrolled.
    expect(alert.closest('.gt-modal__footer')).not.toBeNull();
    const actions = screen.getByRole('button', { name: 'Save Changes' });
    expect(alert.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue('Alpha 2');
  });

  it('deletes the project from the confirm, which waits busy, then closes', async () => {
    const user = userEvent.setup();
    const removal = pending();
    deleteProject.mockReturnValue(removal.promise);
    const { onClose, onDelete } = renderModal();
    await user.click(within(dialog()).getByRole('button', { name: 'Delete Project' }));
    const question = screen.getByRole('alertdialog', { name: 'Delete project?' });
    expect(question).toHaveAccessibleDescription(/permanently delete "Alpha"/);
    await user.click(within(question).getByRole('button', { name: 'Delete Project' }));

    expect(deleteProject).toHaveBeenCalledWith('p1');
    expect(within(question).getByRole('button', { name: 'Deleting…' })).toHaveAttribute('aria-busy', 'true');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    await act(async () => removal.resolve(undefined));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('gives focus back to the page button after a delete closes the confirm and the modal together', async () => {
    const user = userEvent.setup();
    deleteProject.mockResolvedValue(undefined);
    render(<Page onDelete={() => {}} />);
    const opener = screen.getByRole('button', { name: 'Edit Project/Roles' });
    await user.click(opener);
    await user.click(within(dialog()).getByRole('button', { name: 'Delete Project' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete Project' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('keeps a refused delete in the confirm, with the reason, and starts clean when asked again', async () => {
    const user = userEvent.setup();
    deleteProject.mockRejectedValue(new Error('Only the owner can delete this project'));
    const { onClose, onDelete } = renderModal();
    await user.click(within(dialog()).getByRole('button', { name: 'Delete Project' }));
    const question = screen.getByRole('alertdialog', { name: 'Delete project?' });
    await user.click(within(question).getByRole('button', { name: 'Delete Project' }));

    expect(await within(question).findByRole('alert')).toHaveTextContent('Only the owner can delete this project');
    expect(onDelete).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(within(question).getByRole('button', { name: 'Cancel' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Delete Project' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('gives Delete Project its own row on phones, with Cancel and Save Changes sharing the next', () => {
    renderModal();
    // The Modal stretches every footer button on phones; three in one row overflowed it.
    const [footer] = cssRules('.edit-project__footer', 'max-width: 767px');
    expect(footer.getPropertyValue('flex-wrap')).toBe('wrap');
    const [actions] = cssRules('.edit-project__footer-right', 'max-width: 767px');
    expect(actions.getPropertyValue('flex')).toBe('1 1 100%');
    expect(within(dialog()).getByRole('button', { name: 'Save Changes' }).parentElement).toHaveClass('edit-project__footer-right');
    expect(within(dialog()).getByRole('button', { name: 'Delete Project' }).parentElement).toHaveClass('edit-project__footer');
  });

  it('closes the confirm with the modal when the page closes it', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(<EditProjectModal isOpen onClose={onClose} project={project} projectMembers={[]} />);
    await user.click(within(dialog()).getByRole('button', { name: 'Delete Project' }));
    rerender(<EditProjectModal isOpen={false} onClose={onClose} project={project} projectMembers={[]} />);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('EditProjectModal — Team roles', () => {
  const team = (withProductOwner: boolean) =>
    [
      { user_id: 'u-ana', email: 'ana@ucsc.edu', project_role: 'owner' },
      { user_id: 'u-ben', email: 'ben@ucsc.edu', project_role: withProductOwner ? 'product owner' : 'member' },
    ] as ApiProjectMember[];
  const productOwnerSelect = () => screen.getByRole('combobox', { name: 'Select Product Owner' });

  it('shows a team with no Product Owner as Unassigned, and assigns the first member when chosen', async () => {
    const user = userEvent.setup();
    renderModal({ projectMembers: team(false), initialTab: 'team' });

    expect(productOwnerSelect()).toHaveValue('');
    expect(within(productOwnerSelect()).getByRole('option', { selected: true })).toHaveTextContent('Unassigned');
    await user.selectOptions(productOwnerSelect(), 'u-ana');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(assignProductOwner).toHaveBeenCalledWith('p1', 'u-ana'));
    expect(removeProductOwner).not.toHaveBeenCalled();
  });

  it('removes the Product Owner when the role is set back to Unassigned', async () => {
    const user = userEvent.setup();
    renderModal({ projectMembers: team(true), initialTab: 'team' });

    expect(productOwnerSelect()).toHaveValue('u-ben');
    await user.selectOptions(productOwnerSelect(), '');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(removeProductOwner).toHaveBeenCalledWith('p1', 'u-ben'));
    expect(assignProductOwner).not.toHaveBeenCalled();
  });

  it('does not let an admin change a Product Owner the team has', () => {
    renderModal({ projectMembers: team(true), initialTab: 'team', canChangeProductOwner: false });

    expect(productOwnerSelect()).toBeDisabled();
    expect(productOwnerSelect()).toHaveValue('u-ben');
    expect(productOwnerSelect()).toHaveAccessibleDescription(
      'Only the instructor, the project owner or the Product Owner can change this.',
    );
    // Naming them scrum master would replace their role.
    const scrumMasterSelect = screen.getByRole('combobox', { name: 'Select Scrum Master' });
    expect(scrumMasterSelect).toBeEnabled();
    expect(within(scrumMasterSelect).getByRole('option', { name: 'Ben' })).toBeDisabled();
  });

  it('lets an admin name a Product Owner when there is none', async () => {
    const user = userEvent.setup();
    renderModal({ projectMembers: team(false), initialTab: 'team', canChangeProductOwner: false });

    expect(productOwnerSelect()).toBeEnabled();
    await user.selectOptions(productOwnerSelect(), 'u-ben');
    // Still theirs to change until it is saved.
    expect(productOwnerSelect()).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(assignProductOwner).toHaveBeenCalledWith('p1', 'u-ben'));
  });

  it("saves an admin's new name without a role request", async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal({ projectMembers: team(true), canChangeProductOwner: false });

    const name = screen.getByRole('textbox', { name: 'Project name' });
    await user.clear(name);
    await user.type(name, 'Beta');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateProject).toHaveBeenCalledTimes(1);
    expect(assignProductOwner).not.toHaveBeenCalled();
    expect(removeProductOwner).not.toHaveBeenCalled();
  });
});

describe('EditProjectModal — the roles the project is looking for', () => {
  const looking = { ...project, description: 'Ours', looking_for_roles: ['frontend', 'Poet'] } as ApiProject;
  const save = () => screen.getByRole('button', { name: 'Save Changes' });
  const chip = (name: string) => screen.getByRole('button', { name });

  it('starts from the project’s roles and sends the new ones alone', async () => {
    const user = userEvent.setup();
    const onProjectChange = vi.fn();
    const { onClose } = renderModal({ project: looking, onProjectChange });
    expect(chip('Frontend Engineer')).toHaveAttribute('aria-pressed', 'true');

    await user.click(chip('Remove Poet'));
    await user.type(screen.getByRole('textbox', { name: 'Add your own' }), 'Biologist{Enter}');
    expect(updateProject).not.toHaveBeenCalled(); // Enter adds the label, and saves nothing
    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateProject.mock.calls).toEqual([['p1', { looking_for_roles: ['frontend', 'Biologist'] }]]);
    expect(onProjectChange).toHaveBeenCalledTimes(1);
  });

  it('sends an empty list when the last one is taken away', async () => {
    const user = userEvent.setup();
    renderModal({ project: { ...looking, looking_for_roles: ['frontend'] } });
    await user.click(chip('Frontend Engineer'));
    await user.click(save());
    expect(updateProject).toHaveBeenCalledWith('p1', { looking_for_roles: [] });
  });

  it('leaves the roles out when only something else changed', async () => {
    const user = userEvent.setup();
    renderModal({ project: looking });
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), '!');
    await user.click(save());
    expect(updateProject).toHaveBeenCalledWith('p1', { name: 'Alpha!', description: 'Ours', team_size: 4 });
  });

  it('stays open with the reason and the choice when the roles are refused', async () => {
    const user = userEvent.setup();
    updateProject.mockRejectedValue(new Error('A project can look for at most 10 roles'));
    const { onClose } = renderModal({ project: looking });
    await user.click(chip('Security'));
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('A project can look for at most 10 roles');
    expect(onClose).not.toHaveBeenCalled();
    expect(chip('Security')).toHaveAttribute('aria-pressed', 'true');
  });

  it('knows what it saved when a later step fails: going back is a change, and leaving refreshes the page', async () => {
    const user = userEvent.setup();
    const onProjectChange = vi.fn();
    const members = [
      { user_id: 'u-po', email: 'ana@ucsc.edu', project_role: 'product owner', joined_at: '2026-10-01' },
    ] as ApiProjectMember[];
    updateProject.mockResolvedValue({});
    removeProductOwner.mockRejectedValue(new Error('Not now'));
    const { onClose } = renderModal({ project: looking, projectMembers: members, onProjectChange });
    await user.click(chip('Security'));
    await user.click(screen.getByRole('tab', { name: 'Team' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /Product Owner/ }), '');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Not now');

    await user.click(screen.getByRole('tab', { name: 'Details' }));
    await user.click(chip('Security'));
    await user.click(save());
    await waitFor(() => expect(updateProject).toHaveBeenCalledTimes(2));
    expect(updateProject).toHaveBeenLastCalledWith('p1', { looking_for_roles: ['frontend', 'Poet'] });

    expect(onProjectChange).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(onProjectChange).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows no roles to someone who only manages admins', () => {
    renderModal({ project: looking, canEditProjectDetails: false, canManageAdmins: true });
    expect(screen.queryByRole('group', { name: 'Looking for' })).not.toBeInTheDocument();
  });
});

describe('EditProjectModal — the project logo', () => {
  const file = (name: string, type: string) => new File(['x'], name, { type });
  const picker = () => screen.getByLabelText('Upload project logo');
  const picture = () => screen.queryByRole('img', { name: 'Project logo preview' });

  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:new');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('refuses a file that is not an image under the logo, keeping the old one, until an image is picked', () => {
    renderModal({ project: { ...project, image_url: 'https://example.com/old.png' } });
    fireEvent.change(picker(), { target: { files: [file('notes.txt', 'text/plain')] } });
    expect(screen.getByRole('alert')).toHaveTextContent('Please upload an image file');
    expect(screen.getByRole('button', { name: 'Change logo' })).toHaveAccessibleDescription('Please upload an image file');
    expect(picture()).toHaveAttribute('src', 'https://example.com/old.png');

    // A second one is a new alert, so it is said again.
    const first = screen.getByRole('alert');
    fireEvent.change(picker(), { target: { files: [file('more.txt', 'text/plain')] } });
    expect(first).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Please upload an image file');

    fireEvent.change(picker(), { target: { files: [file('logo.png', 'image/png')] } });
    expect(screen.queryByText('Please upload an image file')).not.toBeInTheDocument();
    expect(picture()).toHaveAttribute('src', 'blob:new');
  });

  it('uploads the picked logo and saves the address it got', async () => {
    const user = userEvent.setup();
    uploadProjectLogo.mockResolvedValue('https://files.test/p1/logo.png');
    updateProject.mockResolvedValue({});
    const { onClose } = renderModal();
    const logo = file('logo.png', 'image/png');
    fireEvent.change(picker(), { target: { files: [logo] } });
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(uploadProjectLogo).toHaveBeenCalledWith('p1', logo);
    expect(updateProject).toHaveBeenCalledWith('p1', expect.objectContaining({ image_url: 'https://files.test/p1/logo.png' }));
  });

  it('changes its label in place, and gives Remove’s focus to it', async () => {
    const user = userEvent.setup();
    renderModal();
    const change = screen.getByRole('button', { name: 'Upload logo' });
    fireEvent.change(picker(), { target: { files: [file('logo.png', 'image/png')] } });
    expect(change).toHaveAccessibleName('Change logo');

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(change).toHaveAccessibleName('Upload logo');
    expect(change).toHaveFocus();
    expect(picture()).not.toBeInTheDocument();
  });
});

describe('EditProjectModal — with motion', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());

  it('has the error there with Details when a save from another tab leads back to it', async () => {
    const user = userEvent.setup();
    renderModal();
    const saveButton = screen.getByRole('button', { name: 'Save Changes' });
    const folding = (words: RegExp) => screen.getByText(words).closest('[data-folding]');
    await user.clear(screen.getByRole('textbox', { name: 'Project name' }));
    await user.click(screen.getByRole('tab', { name: 'Team' }));
    await user.click(saveButton);

    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveAccessibleDescription('Project name is required');
    expect(folding(/name is required/)).toBeNull();

    // Saved from Details itself, the next one folds in under its field.
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), 'Beta');
    await user.clear(screen.getByRole('spinbutton', { name: 'Max team size' }));
    await user.click(saveButton);
    expect(screen.getByRole('spinbutton', { name: 'Max team size' })).toHaveAccessibleDescription(/greater than 0/);
    expect(folding(/greater than 0/)).not.toBeNull();
  });

  it('fades out the meeting hint, which stops describing Done at once', async () => {
    const user = userEvent.setup();
    renderModal({
      viewerIsProductOwner: true,
      initialTab: 'meetings',
      meetingsList: { meetings: [], now: NOW, zone: ZONE, schoolZone: ZONE, onCreate: vi.fn() },
    });
    const done = screen.getByRole('button', { name: 'Done' });
    await user.click(screen.getByRole('button', { name: 'Add meeting' }));
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Sync');
    expect(done).toHaveAccessibleDescription("Save or cancel the meeting you're editing first.");

    await user.keyboard('{Escape}');
    expect(done).not.toHaveAccessibleDescription();
    expect(done).toBeEnabled();
    expect(screen.getByText(/meeting you're editing/)).toHaveAttribute('inert');
    await motion.finish();
    expect(screen.queryByText(/meeting you're editing/)).not.toBeInTheDocument();
  });
});
