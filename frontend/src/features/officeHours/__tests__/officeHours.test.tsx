import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiOfficeHours } from '@/lib/api';
import { stubMotion } from '@/test/motion';
import { onScheduleChanged } from '@features/schedule/scheduleChanged';

const api = vi.hoisted(() => ({
  listOfficeHours: vi.fn(),
  createOfficeHours: vi.fn(),
  updateOfficeHours: vi.fn(),
  deleteOfficeHours: vi.fn(),
  setOfficeHoursCancellations: vi.fn(),
}));
const viewer = vi.hoisted(() => ({ role: 'ta' as string | null | undefined }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({ useSelectedClassRole: () => viewer.role }));

import { OfficeHoursButton } from '../OfficeHoursButton';
import OfficeHoursModal from '../OfficeHoursModal';

/** Campus: UTC-8 all year. Tue Nov 10, 2026, noon there. */
const CAMPUS = 'Etc/GMT+8';
const NOW = new Date('2026-11-10T20:00:00Z');

/** What ApiError carries: the status and the backend's `detail`. */
class HttpError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

const occurrence = (day: string, hour: number, cancelled = false) => ({
  day,
  starts_at: `${day}T${String(hour).padStart(2, '0')}:00:00+00:00`,
  ends_at: `${day}T${String(hour + 1).padStart(2, '0')}:00:00+00:00`,
  cancelled,
});

const mine = (over: Partial<ApiOfficeHours> = {}): ApiOfficeHours => ({
  id: 'oh-mine',
  class_id: 'c1',
  host: { id: 'me', name: 'Tara Lee', avatar_url: null, you: true, role: 'TA' },
  day_of_week: 'monday',
  start_time: '13:00',
  duration_minutes: 60,
  location: 'BE 312',
  zoom_url: null,
  note: 'Bring questions',
  cancelled_days: ['2026-11-16'],
  occurrences: [occurrence('2026-11-16', 21, true), occurrence('2026-11-23', 21), occurrence('2026-11-30', 21)],
  updated_at: null,
  ...over,
});

const theirs = (): ApiOfficeHours => ({
  ...mine(),
  id: 'oh-theo',
  host: { id: 'theo', name: 'Theo Park', avatar_url: null, you: false, role: 'TA' },
  day_of_week: 'thursday',
  start_time: '09:00',
  location: null,
  zoom_url: 'https://ucsc.zoom.us/j/theo',
  note: null,
  cancelled_days: [],
  occurrences: [occurrence('2026-11-12', 17)],
});

function open(role: 'ta' | 'instructor' = 'ta') {
  return render(<OfficeHoursModal open onClose={() => {}} classId="c1" schoolZone={CAMPUS} role={role} now={NOW} zone={CAMPUS} />);
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.listOfficeHours.mockResolvedValue({ office_hours: [mine(), theirs()] });
});
afterEach(() => vi.restoreAllMocks());

describe('the Office hours button on Home', () => {
  it.each([
    ['ta', true],
    ['instructor', true],
    ['student', false], // "View class as student" reads as a student too
    [null, false],
    [undefined, false],
  ])('shows for a %s: %s', (role, shown) => {
    viewer.role = role;
    render(<OfficeHoursButton classId="c1" schoolZone={CAMPUS} />);
    expect(screen.queryByRole('button', { name: 'Office hours' }) !== null).toBe(shown);
  });

  it('shows nothing without a class', () => {
    viewer.role = 'instructor';
    render(<OfficeHoursButton classId={null} schoolZone={CAMPUS} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('opens “Your office hours”, loaded the first time', async () => {
    viewer.role = 'ta';
    render(<OfficeHoursButton classId="c1" schoolZone={CAMPUS} />);
    expect(api.listOfficeHours).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Office hours' }));
    expect(await screen.findByRole('dialog', { name: 'Your office hours' })).toBeInTheDocument();
    expect(api.listOfficeHours).toHaveBeenCalledWith('c1');
  });
});

describe('Your office hours', () => {
  it('lists a TA’s own slots, and no one else’s', async () => {
    open('ta');
    const yours = await screen.findByRole('region', { name: 'Yours' });
    const row = within(yours).getByRole('listitem');
    expect(row).toHaveTextContent('Mondays · 1:00 – 2:00 PM · 1 h');
    expect(row).toHaveTextContent('BE 312');
    expect(row).toHaveTextContent('Bring questions');
    expect(row).toHaveTextContent('1 week cancelled');
    expect(screen.queryByText('Theo Park')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'TAs’ office hours' })).not.toBeInTheDocument();
  });

  it('gives a viewer outside the campus zone their own clock and the campus time', async () => {
    render(<OfficeHoursModal open onClose={() => {}} classId="c1" schoolZone={CAMPUS} role="ta" now={NOW} zone="Etc/GMT-5" />);
    const row = within(await screen.findByRole('region', { name: 'Yours' })).getByRole('listitem');
    expect(row).toHaveTextContent('Tuesdays · 2:00 – 3:00 AM');
    expect(row).toHaveTextContent('Campus time: 1:00 – 2:00 PM GMT-8 · Mondays');
  });

  it('says so when it cannot load, and tries again', async () => {
    api.listOfficeHours.mockRejectedValueOnce(new Error('offline'));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Yours' })).toBeInTheDocument();
    expect(api.listOfficeHours).toHaveBeenCalledTimes(2);
  });

  it('adds office hours, checking the form first, and tells the schedule', async () => {
    const changed = vi.fn();
    const stop = onScheduleChanged('c1', changed);
    const created = mine({ id: 'oh-new', day_of_week: 'wednesday', start_time: '15:30', location: null, zoom_url: 'https://ucsc.zoom.us/j/9', note: null, cancelled_days: [], occurrences: [occurrence('2026-11-11', 23)] });
    api.createOfficeHours.mockResolvedValue(created);
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Add office hours' }));
    const dialog = screen.getByRole('dialog', { name: 'Add office hours' });
    expect(within(dialog).getByText('Campus time (GMT-8)')).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add office hours' }));
    expect(within(dialog).getByText('Pick a start time.')).toBeInTheDocument();
    expect(within(dialog).getByText('Give a room or a Zoom link.')).toBeInTheDocument();
    expect(api.createOfficeHours).not.toHaveBeenCalled();

    await userEvent.selectOptions(within(dialog).getByLabelText('Day'), 'wednesday');
    await userEvent.type(within(dialog).getByLabelText('Starts at'), '15:30');
    await userEvent.type(within(dialog).getByLabelText(/Zoom link/), 'http://ucsc.zoom.us/j/9');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add office hours' }));
    expect(within(dialog).getByText('Enter the full link, like https://ucsc.zoom.us/j/…')).toBeInTheDocument();
    expect(api.createOfficeHours).not.toHaveBeenCalled();

    await userEvent.clear(within(dialog).getByLabelText(/Zoom link/));
    await userEvent.type(within(dialog).getByLabelText(/Zoom link/), 'https://ucsc.zoom.us/j/9');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add office hours' }));

    expect(api.createOfficeHours).toHaveBeenCalledWith('c1', {
      day_of_week: 'wednesday',
      start_time: '15:30',
      duration_minutes: 60,
      location: null,
      zoom_url: 'https://ucsc.zoom.us/j/9',
      note: null,
    });
    const yours = await screen.findByRole('region', { name: 'Yours' });
    expect(within(yours).getAllByRole('listitem')).toHaveLength(2);
    expect(changed).toHaveBeenCalledTimes(1);
    stop();
  });

  it('shows the backend’s refusal past ten slots', async () => {
    api.createOfficeHours.mockRejectedValue(new HttpError(409, 'You can post at most 10 office hours in a class'));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Add office hours' }));
    const dialog = screen.getByRole('dialog', { name: 'Add office hours' });
    await userEvent.type(within(dialog).getByLabelText('Starts at'), '09:00');
    await userEvent.type(within(dialog).getByLabelText(/Room/), 'BE 1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add office hours' }));
    expect(await within(dialog).findByText('You can post at most 10 office hours in a class')).toBeInTheDocument();
  });

  it('offers no Add once a host holds ten', async () => {
    api.listOfficeHours.mockResolvedValue({ office_hours: Array.from({ length: 10 }, (_, i) => mine({ id: `oh-${i}` })) });
    open();
    expect(await screen.findByRole('button', { name: 'Add office hours' })).toBeDisabled();
    expect(screen.getByText('You can post at most 10 office hours in a class.')).toBeInTheDocument();
  });

  it('edits a slot, sending only what changed, and shows a 403', async () => {
    api.updateOfficeHours.mockRejectedValueOnce(new HttpError(403, 'Only the host can change these office hours'));
    api.updateOfficeHours.mockResolvedValueOnce(mine({ start_time: '14:00' }));
    open();
    const yours = await screen.findByRole('region', { name: 'Yours' });
    await userEvent.click(within(yours).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit office hours' });
    const start = within(dialog).getByLabelText('Starts at');
    await userEvent.clear(start);
    await userEvent.type(start, '14:00');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog).findByText('Only the host can change these office hours')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(api.updateOfficeHours).toHaveBeenLastCalledWith('oh-mine', { start_time: '14:00' });
    expect(await screen.findByRole('dialog', { name: 'Your office hours' })).toBeInTheDocument();
  });

  it('warns that a new day clears the cancelled dates', async () => {
    open();
    await userEvent.click(within(await screen.findByRole('region', { name: 'Yours' })).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit office hours' });
    expect(within(dialog).queryByText('A new day clears the dates you cancelled.')).not.toBeInTheDocument();
    await userEvent.selectOptions(within(dialog).getByLabelText('Day'), 'tuesday');
    expect(within(dialog).getByText('A new day clears the dates you cancelled.')).toBeInTheDocument();
  });

  it('cancels and restores single weeks in one request', async () => {
    api.setOfficeHoursCancellations.mockResolvedValue(mine({ cancelled_days: ['2026-11-30'] }));
    open();
    await userEvent.click(within(await screen.findByRole('region', { name: 'Yours' })).getByRole('button', { name: 'Cancel dates' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancel dates' });
    const nov16 = within(dialog).getByRole('checkbox', { name: 'Mon, Nov 16 · 1:00 PM' });
    const nov30 = within(dialog).getByRole('checkbox', { name: 'Mon, Nov 30 · 1:00 PM' });
    expect(nov16).toBeChecked();
    expect(nov30).not.toBeChecked();
    await userEvent.click(nov16);
    await userEvent.click(nov30);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save dates' }));
    expect(api.setOfficeHoursCancellations).toHaveBeenCalledWith('oh-mine', ['2026-11-30']);
    expect(await screen.findByRole('dialog', { name: 'Your office hours' })).toBeInTheDocument();
  });

  it('sends no stale cancelled day back, so a save goes through and clears it', async () => {
    // A cancellation from before the slot moved off Tuesdays: no longer one of its meetings.
    api.listOfficeHours.mockResolvedValue({ office_hours: [mine({ cancelled_days: ['2026-11-16', '2026-11-17'] })] });
    api.setOfficeHoursCancellations.mockResolvedValue(mine());
    open();
    await userEvent.click(within(await screen.findByRole('region', { name: 'Yours' })).getByRole('button', { name: 'Cancel dates' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancel dates' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save dates' }));
    expect(api.setOfficeHoursCancellations).toHaveBeenCalledWith('oh-mine', ['2026-11-16']);
  });

  it('shows the backend’s room-or-Zoom refusal of an edit', async () => {
    api.updateOfficeHours.mockRejectedValue(new HttpError(422, 'Give a room or a Zoom link'));
    open();
    await userEvent.click(within(await screen.findByRole('region', { name: 'Yours' })).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit office hours' });
    await userEvent.type(within(dialog).getByLabelText(/Zoom link/), 'https://ucsc.zoom.us/j/2');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog).findByText('Give a room or a Zoom link')).toBeInTheDocument();
  });

  it('deletes the host’s own slot after a confirm', async () => {
    api.deleteOfficeHours.mockResolvedValue(undefined);
    open();
    await userEvent.click(within(await screen.findByRole('region', { name: 'Yours' })).getByRole('button', { name: 'Delete' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Delete these office hours?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    expect(api.deleteOfficeHours).toHaveBeenCalledWith('oh-mine');
    await waitFor(() => expect(screen.getByText('You haven’t posted office hours in this class yet.')).toBeInTheDocument());
  });
});

describe('the instructor’s view', () => {
  it('lists the TAs’ slots, each with Remove, and removes one after a confirm', async () => {
    api.listOfficeHours.mockResolvedValue({ office_hours: [theirs()] });
    api.deleteOfficeHours.mockResolvedValue(undefined);
    open('instructor');
    const tas = await screen.findByRole('region', { name: 'TAs’ office hours' });
    const row = within(tas).getByRole('listitem');
    expect(row).toHaveTextContent('Theo Park');
    expect(row).toHaveTextContent('Thursdays · 9:00 – 10:00 AM');
    expect(row).toHaveTextContent('Zoom');
    expect(within(row).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();

    await userEvent.click(within(row).getByRole('button', { name: 'Remove' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Remove Theo Park’s office hours?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Remove' }));
    expect(api.deleteOfficeHours).toHaveBeenCalledWith('oh-theo');
    await waitFor(() => expect(screen.getByText('No TA has posted office hours yet.')).toBeInTheDocument());
  });

  it('keeps the confirm open with an error when the removal fails', async () => {
    api.listOfficeHours.mockResolvedValue({ office_hours: [theirs()] });
    api.deleteOfficeHours.mockRejectedValue(new HttpError(403, 'Only the host or the class instructor can remove office hours'));
    open('instructor');
    await userEvent.click(within(await screen.findByRole('region', { name: 'TAs’ office hours' })).getByRole('button', { name: 'Remove' }));
    const confirm = screen.getByRole('alertdialog');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Remove' }));
    expect(await within(confirm).findByText('That didn’t work. Try again.', { exact: false })).toBeInTheDocument();
  });
});

describe('the office hours dialog’s motion', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
    api.listOfficeHours.mockResolvedValue({ office_hours: [mine(), theirs()] });
  });
  afterEach(() => motion.restore());
  const modal = (isOpen: boolean) => (
    <OfficeHoursModal open={isOpen} onClose={() => {}} classId="c1" schoolZone={CAMPUS} role="instructor" now={NOW} zone={CAMPUS} />
  );
  const yours = () => screen.findByRole('region', { name: 'Yours' });

  it('leaves on the view it was on, and opens on the list', async () => {
    const user = userEvent.setup();
    const { rerender } = render(modal(true));
    await user.click(within(await yours()).getByRole('button', { name: 'Edit' }));
    rerender(modal(false));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('inert');
    expect(within(dialog).getByRole('heading', { name: 'Edit office hours' })).toBeInTheDocument();
    await motion.finish();
    expect(dialog).not.toBeInTheDocument();
    rerender(modal(true));
    expect(screen.getByRole('heading', { name: 'Your office hours' })).toBeInTheDocument();
    expect(await yours()).toBeInTheDocument();
    await waitFor(() => expect(api.listOfficeHours).toHaveBeenCalledTimes(2));
  });

  it('turns to the form and the dates and back, with focus, and not as the list loads or the dialog opens', async () => {
    const user = userEvent.setup();
    const { rerender } = render(modal(true));
    const list = await yours();
    const body = document.querySelector('.gt-modal__body');
    const turns = () => motion.played.splice(0).filter(({ el }) => el === body).map(({ frames }) => frames[0].translate);
    expect(turns()).toEqual([]);

    const edit = within(list).getByRole('button', { name: 'Edit' });
    await user.click(edit);
    expect(turns()).toEqual(['8px 0px']);
    await waitFor(() => expect(screen.getByLabelText('Day')).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Back to your office hours' }));
    expect(turns()).toEqual(['-8px 0px']);
    await waitFor(() => expect(edit).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Back to your office hours' })).not.toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: 'Cancel dates' }));
    expect(turns()).toEqual(['8px 0px']);
    // Opened again as it leaves: on the list, which is not a way back.
    rerender(modal(false));
    rerender(modal(true));
    expect(screen.getByRole('heading', { name: 'Your office hours' })).toBeInTheDocument();
    expect(turns()).toEqual([]);
  });

  it('does not turn as a late answer comes to the list it went back to', async () => {
    const user = userEvent.setup();
    const { rerender } = render(modal(true));
    await yours();
    rerender(modal(false));
    let fail = () => {};
    api.listOfficeHours.mockReturnValueOnce(new Promise((_, reject) => { fail = () => reject(new Error('down')); }));
    rerender(modal(true));
    await user.click(within(await yours()).getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Back to your office hours' }));
    motion.played.length = 0;
    fail();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(motion.played.filter(({ el }) => el.matches('.gt-modal__body'))).toEqual([]);
  });

  it('folds a deleted slot away as the question leaves with its words', async () => {
    api.deleteOfficeHours.mockResolvedValue({});
    const user = userEvent.setup();
    render(modal(true));
    const row = within(await yours()).getByRole('listitem');
    await user.click(within(row).getByRole('button', { name: 'Delete' }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(question).toHaveAttribute('inert'));
    expect(within(question).getByRole('heading', { name: 'Delete these office hours?' })).toBeInTheDocument();
    expect(row).toHaveTextContent('BE 312');
    expect(row.querySelector('.gt-oh-row')?.closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(row).not.toBeInTheDocument();
    expect(question).not.toBeInTheDocument();
    expect(within(await yours()).getByText(/haven’t posted office hours/)).toBeInTheDocument();
  });

  it('folds an added slot in, and nothing the list opened with', async () => {
    api.createOfficeHours.mockResolvedValue(mine({ id: 'oh-new', location: 'Room 9' }));
    const user = userEvent.setup();
    render(modal(true));
    await user.click(within(await yours()).getByRole('button', { name: 'Add office hours' }));
    await user.type(screen.getByLabelText(/^Room/), 'Room 9');
    await user.type(screen.getByLabelText('Starts at'), '13:00');
    await user.click(screen.getByRole('button', { name: 'Add office hours' }));
    const place = await screen.findByText('Room 9');
    expect(place.closest('li')).toHaveAttribute('data-folding');
    expect(screen.getByText('BE 312').closest('li')).not.toHaveAttribute('data-folding');
  });

  it('folds the new day’s line and a refusal in and out', async () => {
    api.updateOfficeHours.mockRejectedValueOnce(new HttpError(422, 'Add a room or a Zoom link')).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(modal(true));
    await user.click(within(await yours()).getByRole('button', { name: 'Edit' }));
    await user.selectOptions(screen.getByLabelText('Day'), 'friday');
    const line = screen.getByText('A new day clears the dates you cancelled.');
    expect(line.closest('.gt-fold')).toHaveAttribute('data-folding');
    await user.selectOptions(screen.getByLabelText('Day'), 'monday');
    expect(line.closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(line).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Day'), 'friday');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const alert = await screen.findByRole('alert');
    const words = alert.textContent;
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(alert.closest('[inert]')).not.toBeNull();
    expect(alert).toHaveTextContent(words ?? '');
  });
});
