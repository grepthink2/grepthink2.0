import { describe, expect, it } from 'vitest';
import type { ApiStaffingAssignmentRow } from '@/lib/api';
import type { AssignProject } from '../assignTypes';
import { resizeSeats, seatsFrom, seatStudent, type Seat } from '../seats';

const project = (id: string, totalSeats: number): AssignProject => ({
  id, name: id, sponsor: '', popularity: 0, seatsTaken: 0, totalSeats,
});
const row = (name: string, projectId: string | null): ApiStaffingAssignmentRow => ({
  user_id: name.toLowerCase(), user_name: name, user_email: null, assigned_project_id: projectId, assigned_project_name: null, role: null,
});
const students = (seats: Seat[]) => seats.map((seat) => seat.studentId);
const ids = (seats: Seat[]) => seats.map((seat) => seat.id);

describe('seats', () => {
  const PROJECTS = [project('arm', 4), project('pool', 2)];
  const start = () => seatsFrom(PROJECTS, [row('Zed', 'arm'), row('Ada', 'arm'), row('Ben', 'pool'), row('Cy', null)]);

  it('reads a team by name, its empty seats last', () => {
    expect(students(start().arm)).toEqual(['ada', 'zed', null, null]);
    expect(students(start().pool)).toEqual(['ben', null]);
  });

  it('keeps a student in the seat they were dropped on, whatever their name', () => {
    const seats = start();
    const next = seatStudent(seats, PROJECTS, 'cy', { projectId: 'arm', seatId: seats.arm[3].id });
    expect(students(next.arm)).toEqual(['ada', 'zed', null, 'cy']);
  });

  it('takes the first empty seat without one, or when that one is taken', () => {
    const seats = start();
    expect(students(seatStudent(seats, PROJECTS, 'cy', { projectId: 'arm' }).arm)).toEqual(['ada', 'zed', 'cy', null]);
    expect(students(seatStudent(seats, PROJECTS, 'cy', { projectId: 'arm', seatId: seats.arm[0].id }).arm)).toEqual(['ada', 'zed', 'cy', null]);
  });

  it('moves the seats below up when a student leaves, and the emptied seat goes last', () => {
    const seats = start();
    const next = seatStudent(seats, PROJECTS, 'ada', null);
    expect(students(next.arm)).toEqual(['zed', null, null, null]);
    expect(ids(next.arm)).toEqual([seats.arm[1].id, seats.arm[2].id, seats.arm[3].id, seats.arm[0].id]);
  });

  it('takes a student out of the team they were in', () => {
    const next = seatStudent(start(), PROJECTS, 'ben', { projectId: 'arm' });
    expect(students(next.pool)).toEqual([null, null]);
    expect(students(next.arm)).toEqual(['ada', 'zed', 'ben', null]);
  });

  it('keeps a seat for every student of a team made smaller than them, and lets it go with the student', () => {
    const small = [project('arm', 1)];
    const seats = seatsFrom(small, [row('Ada', 'arm'), row('Ben', 'arm')]);
    expect(students(seats.arm)).toEqual(['ada', 'ben']);
    expect(students(resizeSeats(seats.arm, 1))).toEqual(['ada', 'ben']);
    expect(students(seatStudent(seats, small, 'ada', null).arm)).toEqual(['ben']);
  });

  it('removes the last empty seat, and gives it back its id when it returns', () => {
    const seats = start().arm;
    const fewer = resizeSeats(seats, 3);
    expect(ids(fewer)).toEqual(ids(seats).slice(0, 3));
    expect(ids(resizeSeats(fewer, 4))).toEqual(ids(seats));
  });
});
