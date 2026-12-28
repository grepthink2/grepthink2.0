import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiProject, ApiStaffingProjectRank } from '@/lib/api';
import { stubMotion } from '@/test/motion';
import Staffing from '../Staffing';

const classState = vi.hoisted(() => ({ selectedClass: { id: 'class-1', name: 'CSE115C' } }));

vi.mock('@/lib/classContext', () => ({ useClass: () => classState }));

vi.mock('@/lib/api', () => ({
  api: {
    getStaffingProjectRank: vi.fn(),
    getStaffingAssignments: vi.fn(),
    updateProject: vi.fn(),
  },
}));

// Imported after the mocks so this binding is the mocked module.
import { api } from '@/lib/api';

// Robot Arm has 3 empty seats.
const ROBOT_ARM: ApiStaffingProjectRank = {
  project_id: 'project-1',
  project_name: 'Robot Arm',
  breadth: 2,
  depth: 3,
  strength: 4.5,
  num_staff: 0,
  team_size: 3,
  availability: 3,
  breadth_rank: 1,
  depth_rank: 1,
  strength_rank: 1,
  sum_of_ranks: 3,
  total_rank: 1,
};
const ROBOT_ARM_WITH_4_SEATS: ApiProject = {
  id: 'project-1',
  class_id: 'class-1',
  name: 'Robot Arm',
  created_by: 'instructor-1',
  created_at: '2026-09-01T00:00:00Z',
  team_size: 4,
};

const SEAT_ERROR = 'Could not change the team size';

function staffingPage() {
  return (
    <MemoryRouter>
      <Staffing />
    </MemoryRouter>
  );
}

/** The table cell with Robot Arm's seat count between its − and + buttons. */
function robotArmSeats() {
  return screen.getByRole('button', { name: 'Add seat to Robot Arm' }).closest('td');
}

/** Clicks a seat button, fails that change, and waits for the reload that follows. */
async function failSeatChange(user: UserEvent, seatButton: string) {
  vi.mocked(api.updateProject).mockRejectedValueOnce(new Error(SEAT_ERROR));
  await user.click(await screen.findByRole('button', { name: seatButton }));
  // The click changes the count at once; the reload restores the server's 3 seats.
  await waitFor(() => expect(robotArmSeats()).toHaveTextContent('3'));
  expect(api.getStaffingProjectRank).toHaveBeenCalledTimes(2);
}

describe('Staffing', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    classState.selectedClass = { id: 'class-1', name: 'CSE115C' };
    // Every load succeeds, the reload after a failed seat change included.
    vi.mocked(api.getStaffingProjectRank).mockResolvedValue({ projects: [ROBOT_ARM] });
    vi.mocked(api.getStaffingAssignments).mockResolvedValue({ assignments: [] });
  });

  it('counts the open seats as available, not the total seats', async () => {
    vi.mocked(api.getStaffingProjectRank).mockResolvedValue({
      projects: [
        // 1 of 3 seats taken: 2 open.
        { ...ROBOT_ARM, num_staff: 1, availability: 2 },
        // Staffed past its size: 0 open, never negative.
        { ...ROBOT_ARM, project_id: 'project-2', project_name: 'Drone', num_staff: 3, team_size: 2, availability: -1 },
      ],
    });
    render(staffingPage());
    await screen.findByRole('button', { name: 'Add seat to Robot Arm' });

    expect(screen.getByText('Available Seats').nextElementSibling).toHaveTextContent(/^2$/);
    expect(screen.getByText('Remaining Projects').nextElementSibling).toHaveTextContent(/^1\/2$/);
  });

  it.each(['Add seat to Robot Arm', 'Remove seat from Robot Arm'])(
    'keeps the error from a failed "%s" after the reload',
    async (seatButton) => {
      const user = userEvent.setup();
      render(staffingPage());

      await failSeatChange(user, seatButton);

      expect(screen.getByText(SEAT_ERROR)).toBeInTheDocument();
    },
  );

  it('clears the error when the next seat change starts', async () => {
    vi.mocked(api.updateProject).mockResolvedValue({
      message: 'Project updated',
      project: ROBOT_ARM_WITH_4_SEATS,
    });
    const user = userEvent.setup();
    render(staffingPage());
    await failSeatChange(user, 'Add seat to Robot Arm');
    expect(screen.getByText(SEAT_ERROR)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add seat to Robot Arm' }));

    expect(robotArmSeats()).toHaveTextContent('4');
    expect(screen.queryByText(SEAT_ERROR)).not.toBeInTheDocument();
  });

  it('clears the error when another class is selected', async () => {
    const user = userEvent.setup();
    const { rerender } = render(staffingPage());
    await failSeatChange(user, 'Add seat to Robot Arm');
    expect(screen.getByText(SEAT_ERROR)).toBeInTheDocument();

    classState.selectedClass = { id: 'class-2', name: 'CSE115D' };
    rerender(staffingPage());

    await screen.findByRole('button', { name: 'Add seat to Robot Arm' });
    expect(api.getStaffingProjectRank).toHaveBeenLastCalledWith('class-2');
    expect(screen.queryByText(SEAT_ERROR)).not.toBeInTheDocument();
  });
});

describe('Staffing: a refused seat change', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    classState.selectedClass = { id: 'class-1', name: 'CSE115C' };
    vi.mocked(api.getStaffingAssignments).mockResolvedValue({ assignments: [] });
  });

  it('is taken back even when the reload fails too', async () => {
    vi.mocked(api.getStaffingProjectRank).mockResolvedValueOnce({ projects: [ROBOT_ARM] }).mockRejectedValue(new Error('Offline'));
    vi.mocked(api.updateProject).mockRejectedValue(new Error(SEAT_ERROR));
    const user = userEvent.setup();
    render(staffingPage());
    await user.click(await screen.findByRole('button', { name: 'Add seat to Robot Arm' }));
    expect(await screen.findByText('Offline')).toBeInTheDocument();
    expect(robotArmSeats()).toHaveTextContent('3');
  });

  it('reloads nothing over a seat changed meanwhile', async () => {
    const drone = { ...ROBOT_ARM, project_id: 'project-2', project_name: 'Drone' };
    let answer = (): void => undefined;
    vi.mocked(api.getStaffingProjectRank).mockResolvedValueOnce({ projects: [ROBOT_ARM, drone] })
      .mockReturnValue(new Promise((resolve) => {
        answer = () => resolve({ projects: [ROBOT_ARM, drone] });
      }));
    vi.mocked(api.updateProject).mockRejectedValueOnce(new Error(SEAT_ERROR))
      .mockResolvedValue({ message: '', project: ROBOT_ARM_WITH_4_SEATS });
    const user = userEvent.setup();
    render(staffingPage());
    await user.click(await screen.findByRole('button', { name: 'Add seat to Robot Arm' }));
    await waitFor(() => expect(api.getStaffingProjectRank).toHaveBeenCalledTimes(2));
    const addDrone = screen.getByRole('button', { name: 'Add seat to Drone' });
    await user.click(addDrone);
    await act(async () => answer());
    expect(addDrone.closest('td')).toHaveTextContent('4');
    expect(robotArmSeats()).toHaveTextContent('3');
  });
});

describe('Staffing: its motion', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    vi.resetAllMocks();
    motion = stubMotion();
    classState.selectedClass = { id: 'class-1', name: 'CSE115C' };
    vi.mocked(api.getStaffingProjectRank).mockResolvedValue({
      projects: [ROBOT_ARM, { ...ROBOT_ARM, project_id: 'project-2', project_name: 'Drone', breadth: 9, total_rank: 2 }],
    });
    vi.mocked(api.getStaffingAssignments).mockResolvedValue({ assignments: [] });
  });
  afterEach(() => motion.restore());

  const arrivals = () => motion.played.splice(0).filter(({ el }) => el.matches('tr')).length;
  const names = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent);

  it('plays the rows once, and a refused seat change keeps the table, its rows and its sort', async () => {
    const user = userEvent.setup();
    render(staffingPage());
    await screen.findByRole('button', { name: 'Add seat to Robot Arm' });
    expect(arrivals()).toBe(2);

    await user.click(screen.getByRole('button', { name: 'Breadth' }));
    expect(names()).toEqual(['Drone', 'Robot Arm']);
    const table = screen.getByRole('table');

    await failSeatChange(user, 'Add seat to Robot Arm');
    expect(screen.getByRole('alert')).toHaveTextContent(SEAT_ERROR);
    expect(screen.getByRole('table')).toBe(table);
    expect(table).not.toHaveAttribute('aria-busy');
    expect(names()).toEqual(['Drone', 'Robot Arm']);
    expect(arrivals()).toBe(0);
  });

  it('folds the error away with its words as the next change starts', async () => {
    vi.mocked(api.updateProject).mockResolvedValue({ message: '', project: ROBOT_ARM_WITH_4_SEATS });
    const user = userEvent.setup();
    render(staffingPage());
    await failSeatChange(user, 'Add seat to Robot Arm');
    await motion.finish();
    await user.click(screen.getByRole('button', { name: 'Add seat to Robot Arm' }));
    expect(screen.getByText(SEAT_ERROR).closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(screen.queryByText(SEAT_ERROR)).not.toBeInTheDocument();
  });

  it('shows no table of the last class when the next one fails to load', async () => {
    const { rerender } = render(staffingPage());
    await screen.findByRole('button', { name: 'Add seat to Robot Arm' });
    vi.mocked(api.getStaffingProjectRank).mockRejectedValue(new Error('No answer'));
    classState.selectedClass = { id: 'class-2', name: 'CSE115D' };
    rerender(staffingPage());
    expect(await screen.findByRole('alert')).toHaveTextContent('No answer');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
