/** The staff view badges each TSR's scrum master: who held the role when it opened, not today's holder. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAssignment, ApiAssignmentTsrEntry } from '@/lib/api';

const api = vi.hoisted(() => ({ getAssignmentTsrOverview: vi.fn(), getProjectMembers: vi.fn(), getTeamTsrs: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'prof' } }) }));

import { TsrViewer } from '../TsrViewer';
import { stubScrolling } from './support';

const ASSIGNMENT: ApiAssignment = {
  id: 'a1',
  Title: 'TSR 3',
  open_date: '2026-11-09',
  close_date: '2026-11-14',
  status: 'publish',
  class_id: 'c1',
  assignment_type: 'tsr',
  due_at: '2026-11-15T08:00:00Z',
  accept_until: null,
};

type Person = readonly [id: string, first: string, last: string];
const ADA: Person = ['u1', 'Ada', 'Lovelace'];
const BEN: Person = ['u2', 'Ben', 'Okafor'];

function entry(from: Person, about: Person): ApiAssignmentTsrEntry {
  return {
    tsr_id: `tsr-${from[0]}-${about[0]}`,
    evaluator_id: from[0],
    evaluator_name: `${from[1]} ${from[2]}`,
    evaluatee_id: about[0],
    evaluatee_name: `${about[1]} ${about[2]}`,
    project_id: 'p1',
    percent_contribution: 50,
    positive_feedback: 'Kept the board current',
    submitted_at: '2026-11-14T20:00:00Z',
    updated_at: '2026-11-14T20:00:00Z',
  };
}

/** The TSR alone, as its address opens it, in Raw responses. */
async function show() {
  api.getTeamTsrs.mockReturnValue(new Promise(() => {}));
  render(
    <TsrViewer classId="c1" teams={[{ id: 'p1', name: 'Trailhead' }]} tsrId="a1" teamId="p1" onTeam={() => {}} onTsr={() => {}} />,
    { wrapper: MemoryRouter },
  );
  await userEvent.click(screen.getByRole('radio', { name: 'Raw responses' }));
}

async function renderView(scrumMasterId: string | null) {
  api.getAssignmentTsrOverview.mockResolvedValue({
    assignment: ASSIGNMENT,
    projects: [{ id: 'p1', name: 'Trailhead', scrum_master_id: scrumMasterId }],
    entries: [entry(ADA, BEN), entry(BEN, ADA)],
    non_submitters_by_project: {},
    text_checks: false,
  });
  await show();
}

async function bodyRows(): Promise<HTMLElement[]> {
  const table = await screen.findByRole('table');
  return within(table).getAllByRole('row').slice(1);
}

/** Whether each of the row's two name cells (from, about) carries the scrum master badge. */
const badges = (row: HTMLElement) =>
  within(row).getAllByRole('cell').slice(0, 2).map((cell) => cell.querySelector('.tsr-view__sm-badge') !== null);

beforeEach(() => {
  vi.resetAllMocks();
  stubScrolling();
  // Today Ben holds the role.
  api.getProjectMembers.mockResolvedValue({
    members: [ADA, BEN].map(([user_id, first_name, last_name]) => ({
      user_id,
      first_name,
      last_name,
      project_role: user_id === BEN[0] ? 'scrum master' : 'member',
      joined_at: '2026-10-01T00:00:00Z',
    })),
  });
});

describe('The raw responses — the scrum master badge', () => {
  it("badges who held the role when the TSR opened, not today's scrum master", async () => {
    await renderView(ADA[0]);
    const [adaToBen, benToAda] = await bodyRows();
    expect(badges(adaToBen)).toEqual([true, false]);
    expect(badges(benToAda)).toEqual([false, true]);
  });

  it('badges nobody when the TSR had no scrum master', async () => {
    await renderView(null);
    const rows = await bodyRows();
    expect(rows.flatMap(badges)).not.toContain(true);
  });
});

it('names the two written answers as the form does', async () => {
  await renderView(null);
  const table = await screen.findByRole('table');
  expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
    'From', 'About', 'Contribution', 'Went well', 'To improve', 'Scrum Master Responses',
  ]);
});
