import type { ApiStaffingAssignmentRow } from '@/lib/api';
import type { AssignProject } from './assignTypes';

/** One place in a team. Its id stays with it as it moves down the list, so a seat added or removed is told from one that is taken. */
export interface Seat {
  id: string;
  studentId: string | null;
}

/** Every project's seats, in the order they show. */
export type Seats = Record<string, Seat[]>;

/** The lowest name no seat has: a seat removed and added again at once is the same seat, and turns round. */
function emptySeat(seats: readonly Seat[]): Seat {
  const taken = new Set(seats.map((seat) => seat.id));
  let n = 1;
  while (taken.has(`seat-${n}`)) n += 1;
  return { id: `seat-${n}`, studentId: null };
}

/**
 * The seats of a team of `size`: empty ones join at the end, and the last empty ones go. A student is
 * never dropped, so a team made smaller than its students keeps a seat for each of them.
 */
export function resizeSeats(seats: readonly Seat[], size: number): Seat[] {
  const next = [...seats];
  while (next.length < size) next.push(emptySeat(next));
  while (next.length > size) {
    const last = next.map((seat) => seat.studentId).lastIndexOf(null);
    if (last === -1) break;
    next.splice(last, 1);
  }
  return next;
}

/** The seats as the server has them: each team's students first, by name, so a reload always reads the same. */
export function seatsFrom(projects: readonly AssignProject[], rows: readonly ApiStaffingAssignmentRow[]): Seats {
  const byName = [...rows].sort((a, b) =>
    (a.user_name ?? '').toLowerCase().localeCompare((b.user_name ?? '').toLowerCase()),
  );
  return Object.fromEntries(projects.map((project) => {
    const team = byName.filter((row) => row.assigned_project_id === project.id);
    const taken = team.map((row, i): Seat => ({ id: `seat-${i + 1}`, studentId: row.user_id }));
    return [project.id, resizeSeats(taken, project.totalSeats)];
  }));
}

/** The seats without the student: the ones below move up, and the emptied seat goes last. */
function vacate(seats: readonly Seat[], studentId: string, size: number): Seat[] {
  const left = seats.find((seat) => seat.studentId === studentId);
  if (!left) return [...seats];
  return resizeSeats([...seats.filter((seat) => seat !== left), { ...left, studentId: null }], size);
}

/**
 * Moves a student into `to`, or out of every team when it is null. They take the seat named by
 * `to.seatId` when it is empty, and the first empty one otherwise.
 */
export function seatStudent(
  seats: Seats, projects: readonly AssignProject[], studentId: string, to: { projectId: string; seatId?: string } | null,
): Seats {
  const next: Seats = {};
  for (const [projectId, team] of Object.entries(seats)) {
    const size = projects.find((project) => project.id === projectId)?.totalSeats ?? team.length;
    next[projectId] = vacate(team, studentId, size);
  }
  if (!to) return next;
  const team = next[to.projectId] ?? [];
  const seat = team.find((one) => one.id === to.seatId && one.studentId === null)
    ?? team.find((one) => one.studentId === null);
  next[to.projectId] = seat
    ? team.map((one) => (one === seat ? { ...one, studentId } : one))
    : [...team, { ...emptySeat(team), studentId }];
  return next;
}
