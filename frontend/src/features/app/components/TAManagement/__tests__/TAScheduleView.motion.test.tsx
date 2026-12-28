/** TA Meetings as it changes: another week, a check-in, a second weekly meeting, a new Zoom link. */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiTAMeetingSchedule } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({
  getTAMeetingSchedule: vi.fn(),
  getClassTaRoster: vi.fn(),
  getClassDocuments: vi.fn(),
  getTeamAttendance: vi.fn(),
  upsertAttendance: vi.fn(),
  markAllPresent: vi.fn(),
  setMeetingCadence: vi.fn(),
  updateProjectMeetingSlot: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: { id: 'c1', name: '2026F CSE115A' } }),
}));

import TAScheduleView from '../TAScheduleView';

const scheduleOf = (week: number, over: Partial<ApiTAMeetingSchedule> = {}): ApiTAMeetingSchedule => ({
  class_id: 'c1',
  week_number: week,
  total_weeks: 11,
  meeting_in_week: 1,
  meetings_per_week: 1,
  total_meetings: 11,
  teams: [
    { project_id: 'p1', project_name: 'Trailhead', attendance_present: 0, attendance_total: 2 },
    { project_id: 'p2', project_name: 'Lumen', attendance_present: 0, attendance_total: 2 },
  ],
  ...over,
});
const rosterOf = (status: 'unmarked' | 'present') => ({
  entries: ['Ada', 'Bo'].map((name) => ({ person_id: name, name, email: null, status })),
});

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
  api.getClassTaRoster.mockResolvedValue({ tas: [] });
  api.getClassDocuments.mockResolvedValue({ documents: [] });
  api.getTAMeetingSchedule.mockImplementation(async (_class: string, week = 1) => scheduleOf(week));
  api.getTeamAttendance.mockImplementation(async () => rosterOf('unmarked'));
});
afterEach(() => motion.restore());

async function open() {
  render(<TAScheduleView title="TA Meetings" scope="all" editable assignable emptyMessage="No teams yet" />);
  await screen.findByText('Trailhead');
  return userEvent.setup();
}
const arrivals = () => motion.played.filter(({ el }) => el.matches('.ta-page__list > .ta-card'));
const list = () => screen.getByText('Trailhead').closest('[inert]');
const pressed = (name: string, status: string) =>
  within(screen.getByText(name).closest<HTMLElement>('.ta-card__student')!).getByRole('button', { name: status });

describe('TA Meetings: the teams arrive once', () => {
  it('plays each card on the first schedule, and none for another week', async () => {
    const user = await open();
    await waitFor(() => expect(arrivals()).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    await screen.findByText(/^Week 2/);
    expect(arrivals()).toHaveLength(2);
  });
});

describe('TA Meetings: the week changes', () => {
  it('keeps the last week on screen, inert and under its own label, until the next one is in', async () => {
    const user = await open();
    const next = deferred<ApiTAMeetingSchedule>();
    api.getTAMeetingSchedule.mockReturnValueOnce(next.promise);
    await user.click(screen.getByRole('button', { name: 'Next week' }));

    expect(list()).not.toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Loading week 2…');
    expect(screen.getByText(/^Week 1/)).toBeInTheDocument();

    next.resolve(scheduleOf(2));
    await screen.findByText(/^Week 2/);
    expect(list()).toBeNull();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('counts a second press from the week asked for, and shows only that one', async () => {
    const user = await open();
    const [second, third] = [deferred<ApiTAMeetingSchedule>(), deferred<ApiTAMeetingSchedule>()];
    api.getTAMeetingSchedule.mockReturnValueOnce(second.promise).mockReturnValueOnce(third.promise);
    await user.dblClick(screen.getByRole('button', { name: 'Next week' }));
    expect(api.getTAMeetingSchedule).toHaveBeenLastCalledWith('c1', 3, undefined);
    third.resolve(scheduleOf(3));
    await screen.findByText(/^Week 3/);
    await act(async () => second.resolve(scheduleOf(2)));
    expect(screen.getByText(/^Week 3/)).toBeInTheDocument();
  });

  it('never puts a mark refused late on the week that has replaced its own', async () => {
    const user = await open();
    const save = deferred<unknown>();
    api.upsertAttendance.mockReturnValue(save.promise);
    await user.click(screen.getAllByRole('button', { name: 'Expand check-in' })[0]);
    await screen.findByText('Ada');
    await user.click(pressed('Ada', 'Present'));
    expect(screen.getByText('1 / 2 present')).toBeInTheDocument();

    // The next week was taken in full.
    api.getTAMeetingSchedule.mockResolvedValue(
      scheduleOf(2, { teams: [{ project_id: 'p1', project_name: 'Trailhead', attendance_present: 2, attendance_total: 2 }] }),
    );
    api.getTeamAttendance.mockResolvedValue(rosterOf('present'));
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    await screen.findByText('Check-in · Week 2');
    await waitFor(() => expect(pressed('Ada', 'Present')).toHaveAttribute('aria-pressed', 'true'));

    save.reject(new Error('You are not the meeting TA of this team'));
    expect(await screen.findByRole('alert')).toHaveTextContent('You are not the meeting TA of this team');
    expect(screen.getByText('2 / 2 present')).toBeInTheDocument();
    expect(pressed('Ada', 'Present')).toHaveAttribute('aria-pressed', 'true');
    // The mark was sent for the week it was made in.
    expect(api.upsertAttendance).toHaveBeenCalledWith('p1', 1, 'Ada', 'present', 1);
  });
});

describe('TA Meetings: a check-in folds', () => {
  it('opens with a row for each member, and closes inert with its rows still in it', async () => {
    const user = await open();
    const roster = deferred<ReturnType<typeof rosterOf>>();
    api.getTeamAttendance.mockReturnValueOnce(roster.promise);
    await user.click(screen.getAllByRole('button', { name: 'Expand check-in' })[0]);
    const fold = screen.getByText('Check-in · Week 1').closest('.gt-fold')!;
    expect(fold.querySelectorAll('.ta-card__student')).toHaveLength(2);

    roster.resolve(rosterOf('unmarked'));
    await screen.findByText('Ada');
    await motion.finish();

    await user.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(screen.getByText('Check-in · Week 1').closest('[inert]')).not.toBeNull();
    expect(fold).toHaveTextContent('Check-in · Week 1');
    await motion.finish();
    expect(screen.queryByText('Check-in · Week 1')).toBeNull();
  });

  it('gives Check-in back once the roster is closed', async () => {
    const user = await open();
    const checkIns = () => screen.queryAllByRole('button', { name: 'Check-in' }).filter((el) => !el.closest('[inert]'));
    await user.click(checkIns()[0]);
    expect(checkIns()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(checkIns()).toHaveLength(2);
  });
});

describe('TA Meetings: the second weekly meeting', () => {
  it('folds its choice in when the class goes to two', async () => {
    const user = await open();
    const choice = { name: 'Meeting within the week' };
    expect(screen.queryByRole('radiogroup', choice)).toBeNull();
    api.setMeetingCadence.mockResolvedValue({});
    api.getTAMeetingSchedule.mockResolvedValue(scheduleOf(1, { meetings_per_week: 2 }));
    await user.selectOptions(screen.getByRole('combobox', { name: /^Meetings\/week/ }), '2');
    const group = await screen.findByRole('radiogroup', choice);

    // It leaves the same way, with both meetings still in it.
    api.getTAMeetingSchedule.mockResolvedValue(scheduleOf(1));
    await motion.finish();
    await user.selectOptions(screen.getByRole('combobox', { name: /^Meetings\/week/ }), '1');
    await waitFor(() => expect(group.closest('[inert]')).not.toBeNull());
    expect(group).toHaveTextContent('Meeting 2');
    await motion.finish();
    expect(group).not.toBeInTheDocument();
  });
});

describe('TA Meetings: a new Zoom link', () => {
  it('shows on the card once the dialog has gone, and the button is Join Zoom at once', async () => {
    const user = await open();
    api.updateProjectMeetingSlot.mockResolvedValue({});
    await user.click(screen.getAllByRole('button', { name: 'Add Zoom link' })[0]);
    await user.type(await screen.findByLabelText('Zoom meeting URL'), 'https://ucsc.zoom.us/j/2');
    await user.click(screen.getByRole('button', { name: 'Save link' }));
    await waitFor(() => expect(screen.getByLabelText('Zoom meeting URL').closest('[inert]')).not.toBeNull());
    expect(screen.queryByRole('link', { name: 'Join Zoom' })).toBeNull();
    await motion.finish();
    const join = screen.getByRole('link', { name: 'Join Zoom' });
    expect(join).toHaveAttribute('href', 'https://ucsc.zoom.us/j/2');
    expect(join).toHaveFocus();
  });
});
