import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { ApiClassDocument, ApiTAMeetingSchedule } from '@/lib/api';
import { ApiError } from '@/lib/api/client';

const api = vi.hoisted(() => ({
  getTAMeetingSchedule: vi.fn(),
  getMyTeamSchedule: vi.fn(),
  getClassTaRoster: vi.fn(),
  getClassDocuments: vi.fn(),
  getTeamAttendance: vi.fn(),
  upsertAttendance: vi.fn(),
  markAllPresent: vi.fn(),
  assignProjectTA: vi.fn(),
  setMeetingCadence: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: { id: 'c1', name: '2026F CSE115A' } }),
}));

import TAScheduleView from '../TAScheduleView';

function scheduleOf(meetingsPerWeek: number): ApiTAMeetingSchedule {
  return {
    class_id: 'c1',
    week_number: 1,
    total_weeks: 11,
    meeting_in_week: 1,
    meetings_per_week: meetingsPerWeek,
    total_meetings: 11 * meetingsPerWeek,
    teams: [],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.getClassTaRoster.mockResolvedValue({ tas: [] });
  api.getClassDocuments.mockResolvedValue({ documents: [] });
});

describe("TAScheduleView — the instructor's meetings-per-week picker", () => {
  it.each([
    [1, ['1', '2']],
    [2, ['1', '2']],
    [4, ['1', '2', '4']], // saved above 2 before the picker was trimmed: its own value stays
  ])('shows %i selected among %j', async (saved, offered) => {
    api.getTAMeetingSchedule.mockResolvedValue(scheduleOf(saved));
    render(
      <TAScheduleView title="TA Meetings" scope="all" editable assignable emptyMessage="No teams yet" />,
    );

    const picker = await screen.findByRole('combobox');
    expect(within(picker).getAllByRole('option').map((option) => option.textContent)).toEqual(offered);
    expect(picker).toHaveValue(String(saved));
  });
});

describe('TAScheduleView — a refused change says why', () => {
  const withTeam: ApiTAMeetingSchedule = {
    ...scheduleOf(1),
    teams: [{ project_id: 'p1', project_name: 'Trailhead', attendance_present: 0, attendance_total: 1 }],
  };
  const renderView = () => render(
    <MemoryRouter>
      <TAScheduleView title="TA Meetings" scope="all" editable assignable emptyMessage="No teams yet" />
    </MemoryRouter>,
  );
  /** Expands Trailhead's check-in and waits for its one student. */
  const expandRoster = async (user: ReturnType<typeof userEvent.setup>) => {
    api.getTeamAttendance.mockResolvedValue({
      entries: [{ person_id: 's1', name: 'Ada', email: 'ada@ucsc.edu', status: 'unmarked' }],
    });
    await user.click(await screen.findByRole('button', { name: 'Expand check-in' }));
    return screen.findByRole('group', { name: 'Attendance status' });
  };

  beforeEach(() => {
    api.getTAMeetingSchedule.mockResolvedValue(withTeam);
    api.getClassTaRoster.mockResolvedValue({
      tas: [{ user_id: 'ta1', name: 'Grace', is_ta: true }],
    });
  });

  it('undoes a refused attendance mark and shows the server’s reason', async () => {
    const user = userEvent.setup();
    api.upsertAttendance.mockRejectedValue(new ApiError(403, 'You are not the meeting TA of this team', 'x'));
    renderView();
    const toggle = await expandRoster(user);

    await user.click(within(toggle).getByRole('button', { name: 'Present' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('You are not the meeting TA of this team');
    expect(api.upsertAttendance).toHaveBeenCalledWith('p1', 1, 's1', 'present', 1);
    expect(within(toggle).getByRole('button', { name: 'Present' })).toHaveAttribute('aria-pressed', 'false');

    // Dismissed, it goes.
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says attendance was not saved when "Mark all present" fails without a message', async () => {
    const user = userEvent.setup();
    api.markAllPresent.mockRejectedValue('offline');
    renderView();
    const toggle = await expandRoster(user);

    await user.click(screen.getByRole('button', { name: 'Mark all present' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save attendance');
    expect(within(toggle).getByRole('button', { name: 'Present' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('clears the message once a later mark is saved', async () => {
    const user = userEvent.setup();
    api.upsertAttendance.mockRejectedValueOnce('offline').mockResolvedValueOnce({});
    renderView();
    const toggle = await expandRoster(user);

    await user.click(within(toggle).getByRole('button', { name: 'Late' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save attendance');

    await user.click(within(toggle).getByRole('button', { name: 'Late' }));
    await waitFor(() => expect(api.upsertAttendance).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(within(toggle).getByRole('button', { name: 'Late' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('says the TA was not assigned, and reads the schedule again', async () => {
    const user = userEvent.setup();
    api.assignProjectTA.mockRejectedValue('offline');
    renderView();
    const select = await screen.findByDisplayValue('Unassigned');
    await waitFor(() => expect(within(select).getByRole('option', { name: 'Grace' })).toBeInTheDocument());

    await user.selectOptions(select, 'ta1');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not assign the TA');
    expect(api.assignProjectTA).toHaveBeenCalledWith('p1', 'ta1');
    await waitFor(() => expect(api.getTAMeetingSchedule).toHaveBeenCalledTimes(2));
    expect(await screen.findByDisplayValue('Unassigned')).toBeInTheDocument();
  });

  it('says meetings per week did not change, and frees the picker', async () => {
    const user = userEvent.setup();
    api.setMeetingCadence.mockRejectedValue('offline');
    renderView();
    const picker = await screen.findByRole('combobox', { name: /^Meetings\/week/ });

    await user.selectOptions(picker, '2');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not change meetings per week');
    expect(api.setMeetingCadence).toHaveBeenCalledWith('c1', { meetings_per_week: 2 });
    expect(picker).toBeEnabled();
    expect(picker).toHaveValue('1');
  });
});

describe("TAScheduleView — each team's documents, for staff", () => {
  const withTeams: ApiTAMeetingSchedule = {
    ...scheduleOf(1),
    teams: [
      { project_id: 'p1', project_name: 'Trailhead', attendance_present: 0, attendance_total: 4 },
      { project_id: 'p2', project_name: 'Lumen', attendance_present: 0, attendance_total: 3 },
    ],
  };
  const doc = (projectId: string, status: 'draft' | 'final'): ApiClassDocument => ({
    id: `${projectId}-${status}`, kind: 'sprint_report', title: 'Sprint 1 report', project_id: projectId,
    project_name: 'x', sprint_name: 'Sprint 1', status, head_revision: 2, finalized_revision: status === 'final' ? 2 : null,
    edited_since: false, updated_at: '2026-11-16T10:00:00Z',
  });
  const renderView = (scope: 'all' | 'my-team' = 'all') => render(
    <MemoryRouter>
      <TAScheduleView title="TA Meetings" scope={scope} editable={scope === 'all'} assignable={scope === 'all'} emptyMessage="No teams yet" />
    </MemoryRouter>,
  );

  it('shows how many each team handed in, from one request for every week, linking to its Documents tab', async () => {
    api.getTAMeetingSchedule.mockResolvedValue(withTeams);
    api.getClassDocuments.mockResolvedValue({ documents: [doc('p1', 'final'), doc('p1', 'draft')] });
    renderView();

    const link = await screen.findByRole('link', { name: '1 of 2 handed in: the documents of Trailhead' });
    expect(link).toHaveAttribute('href', '/app/projects/p1/board?view=documents');
    // Lumen has made none: no count for it.
    expect(screen.getAllByRole('link', { name: /handed in/ })).toHaveLength(1);

    // Another week reads its own schedule, and the documents read before still count.
    await userEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(api.getTAMeetingSchedule).toHaveBeenLastCalledWith('c1', 2, undefined));
    expect(await screen.findByRole('link', { name: '1 of 2 handed in: the documents of Trailhead' })).toBeInTheDocument();
    expect(api.getClassDocuments).toHaveBeenCalledTimes(1);
    expect(api.getClassDocuments).toHaveBeenCalledWith('c1');
  });

  it('shows nothing when the list is refused', async () => {
    api.getTAMeetingSchedule.mockResolvedValue(withTeams);
    api.getClassDocuments.mockRejectedValue(new ApiError(403, 'Only the instructor or a class TA can read the class’s documents', 'x'));
    renderView();

    await screen.findByText('Trailhead');
    await waitFor(() => expect(api.getClassDocuments).toHaveBeenCalled());
    expect(screen.queryByRole('link', { name: /handed in/ })).not.toBeInTheDocument();
  });

  it("never asks for a student's own team", async () => {
    api.getMyTeamSchedule.mockResolvedValue(withTeams);
    renderView('my-team');

    await screen.findByText('Trailhead');
    expect(api.getClassDocuments).not.toHaveBeenCalled();
  });
});
