/** How the class dialogs arrive, leave and change. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Class } from '@/lib/classContext';
import { stubMotion } from '@/test/motion';
import { Where } from '@/test/Where';

const ctx = vi.hoisted(() => ({
  refreshClasses: vi.fn(() => Promise.resolve()),
  currentSchool: null,
  classes: [],
  getClassStatus: () => 'active',
  setClassEndDate: vi.fn(() => Promise.resolve()),
  setClassExternalTasksUrl: vi.fn(() => Promise.resolve()),
}));
const api = vi.hoisted(() => ({ joinClass: vi.fn(), createClass: vi.fn(), uploadClassRoster: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ctx }));
vi.mock('@/lib/institutions', () => ({ useInstitutionsWithRetry: () => ({ institutions: [], retry: vi.fn() }) }));
vi.mock('@/components/DatePickerField/DatePickerField', () => ({
  DatePickerField: ({ label, onChange }: { label: string; onChange: (day: string) => void }) => (
    <button type="button" onClick={() => onChange(label.startsWith('Last') ? '2026-12-11' : '2026-09-21')}>{label}</button>
  ),
}));

import ClassSettingsModal from '../ClassSettingsModal';
import CreateClassModal from '../CreateClassModal';
import JoinClassModal from '../JoinClassModal';

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  motion = stubMotion();
});
afterEach(() => motion.restore());

/** A dialog in the shell, which outlives the page. */
function Shell({ dialog: Dialog }: { dialog: typeof JoinClassModal }) {
  const [open, setOpen] = useState(true);
  return <><Dialog isOpen={open} onClose={() => setOpen(false)} /><Where /></>;
}
const renderShell = (dialog: typeof JoinClassModal) =>
  render(<MemoryRouter initialEntries={['/app/home']}><Shell dialog={dialog} /></MemoryRouter>);

describe('Join Class', () => {
  it('leaves over the page the join goes to, with its code still in the boxes', async () => {
    api.joinClass.mockResolvedValue({ message: 'Joined', class: { id: 'c1', name: 'CSE 115A' } });
    const user = userEvent.setup();
    renderShell(JoinClassModal);
    const dialog = screen.getByRole('dialog', { name: 'Join Class' });
    await waitFor(() => expect(within(dialog).getAllByRole('textbox')[0]).toHaveFocus());
    await user.keyboard('ABCD1234');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/browse-projects'));
    expect(dialog).toHaveAttribute('inert');
    expect(within(dialog).getAllByRole('textbox', { hidden: true })[7]).toHaveValue('4');
    expect(within(dialog).getByText('Joining class...').closest('.gt-fold')).not.toHaveClass('gt-fold--shut');
    await motion.finish();
    expect(dialog).not.toBeInTheDocument();
    expect(screen.getByText('Successfully enrolled in CSE 115A')).toBeInTheDocument();
  });

  it('folds a refusal in, and out again with its words', async () => {
    api.joinClass.mockRejectedValueOnce(new Error('Invalid course code')).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderShell(JoinClassModal);
    await waitFor(() => expect(screen.getAllByRole('textbox')[0]).toHaveFocus());
    await user.keyboard('ABCD1234');
    const error = await screen.findByText('Invalid course code');
    expect(error.closest('.gt-fold')).toHaveAttribute('data-folding');
    expect(screen.getAllByRole('textbox')[0]).toHaveFocus();
    await user.keyboard('ABCD1235');
    expect(error.closest('.gt-fold')).toHaveClass('gt-fold--shut');
    expect(error).toHaveTextContent('Invalid course code');
    await motion.finish();
    expect(error).not.toBeInTheDocument();
  });
});

describe('Create Class', () => {
  it('leaves over the new page, and never waits to go there', async () => {
    api.createClass.mockResolvedValue({ id: 'new' });
    const user = userEvent.setup();
    renderShell(CreateClassModal);
    const dialog = screen.getByRole('dialog', { name: 'Add New Class' });
    await user.type(screen.getByPlaceholderText('e.g., CSE 115A'), 'SE 301');
    await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
    await user.click(screen.getByRole('button', { name: 'Last Day of Classes' }));
    await user.click(screen.getByRole('button', { name: 'Create Class' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/dashboard'));
    expect(dialog).toHaveAttribute('inert');
    // As it was sent: neither an empty form nor a second Create Class on its way out.
    expect(screen.getByPlaceholderText('e.g., CSE 115A')).toHaveValue('SE 301');
    expect(screen.getByRole('button', { name: 'Creating...', hidden: true })).toHaveAttribute('aria-disabled', 'true');
    await motion.finish();
    expect(dialog).not.toBeInTheDocument();
  });

  it('says the roster failed until it has left', async () => {
    api.createClass.mockResolvedValue({ id: 'new' });
    api.uploadClassRoster.mockRejectedValue(new Error('No email column'));
    const user = userEvent.setup();
    renderShell(CreateClassModal);
    await user.type(screen.getByPlaceholderText('e.g., CSE 115A'), 'SE 301');
    await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
    await user.click(screen.getByRole('button', { name: 'Last Day of Classes' }));
    await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, new File(['x'], 'r.csv'));
    await user.click(screen.getByRole('button', { name: 'Create Class' }));
    const reason = await screen.findByText('No email column');
    await user.click(screen.getByRole('button', { name: 'Open Roster' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/roster');
    expect(reason).toBeInTheDocument();
    await motion.finish();
    expect(reason).not.toBeInTheDocument();
  });
});

describe('Class Settings', () => {
  const job: Class = {
    id: 'c1', name: 'CSE 115A', created_by: 'me', created_at: '', my_role: 'instructor', institution: null, start_date: '2026-09-21',
  };

  it('still names its class as it leaves, when the page has cleared it', async () => {
    const { rerender } = render(<ClassSettingsModal isOpen onClose={() => {}} classItem={job} />);
    const dialog = screen.getByRole('dialog', { name: 'Class Settings' });
    // On its first control, not in a field far down the sheet.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Active' })).toHaveFocus());
    rerender(<ClassSettingsModal isOpen={false} onClose={() => {}} classItem={null} />);
    expect(dialog).toHaveAttribute('inert');
    expect(dialog).toHaveAccessibleDescription('CSE 115A');
    await motion.finish();
    expect(dialog).not.toBeInTheDocument();
  });

  it('folds the sprint fields in as Set up sprints folds away, the first field focused at once', async () => {
    const user = userEvent.setup();
    render(<ClassSettingsModal isOpen onClose={() => {}} classItem={job} />);
    const setUp = screen.getByRole('button', { name: 'Set up sprints' });
    await user.click(setUp);
    const count = screen.getByRole('spinbutton', { name: 'How many' });
    expect(count).toHaveFocus();
    expect(count.closest('[data-folding]')).toBeInTheDocument();
    expect(setUp.closest('.gt-fold')).toHaveClass('gt-fold--shut');
    await motion.finish();
    expect(setUp).not.toBeInTheDocument();
    expect(count).toHaveFocus();
  });

  it('draws a check beside what a save did, in a status line that was there before', async () => {
    const user = userEvent.setup();
    render(<ClassSettingsModal isOpen onClose={() => {}} classItem={job} />);
    const day = screen.getByRole('button', { name: 'Last Day of Classes' });
    const status = within(day.closest('section')!).getByRole('status');
    await user.click(day);
    await user.click(screen.getByRole('button', { name: 'Save last day' }));
    await waitFor(() => expect(status).toHaveTextContent('Last day of classes saved.'));
    expect(status.querySelector('.gt-drawn-check--draws')).toBeInTheDocument();
    await user.click(day);
    expect(status).toHaveTextContent('Last day of classes saved.'); // folding away
    await motion.finish();
    expect(status).toBeEmptyDOMElement();
  });
});
