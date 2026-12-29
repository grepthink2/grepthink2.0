/** TA Review for a TA with teams: the same viewer as Modules, over their own teams and at its own addresses. */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askedFor, serveClass, stubScrolling, TEAM_A, TEAMS, TSR3, TSR4, tsrRow,
} from '@features/app/components/TSRS/viewer/__tests__/support';
import type { LateWindowModalProps } from '@features/app/components/TAReview/LateWindowModal';

const api = vi.hoisted(() => ({
  getTeamTsrs: vi.fn(),
  getAssignmentTsrOverview: vi.fn(),
  getProjectMembers: vi.fn(),
  getClassProjects: vi.fn(),
  checkTsrTexts: vi.fn(),
  getTAReviewTargets: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'ta' } }) }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ selectedClass: { id: 'c1' } }) }));
vi.mock('@/lib/institutions', () => ({ useSchoolTimezone: () => 'Etc/GMT+8' }));
vi.mock('@features/messages/components/MessageButton', () => ({ MessageButton: () => null }));
// The form has its own tests: here it says which TSR it is for, saves a window for it, and closes.
vi.mock('@/lib/lazyModal', () => ({
  lazyModal: () =>
    function Form({ open, assignment, onSaved, onClose }: LateWindowModalProps) {
      if (!open) return null;
      return (
        <button
          type="button"
          onClick={() => {
            onSaved({ ...assignment, accept_until: '2026-12-20T20:00:00Z' });
            onClose();
          }}
        >
          {`Save for ${assignment.Title}`}
        </button>
      );
    },
}));

import TAReview from '../TAReview';

function Address() {
  const { pathname, search } = useLocation();
  return <output aria-label="Address">{pathname + search}</output>;
}
const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
async function open(address: string) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[address]}>
      <Address />
      <Routes>
        <Route path="/app/ta-review" element={<TAReview />} />
        <Route path="/app/ta-review/:assignmentId" element={<TAReview />} />
      </Routes>
    </MemoryRouter>,
  );
  await settle();
  return {
    click: async (element: HTMLElement) => {
      await user.click(element);
      await settle();
    },
  };
}
const address = () => screen.getByRole('status', { name: 'Address' }).textContent;
const team = () => screen.getAllByRole('heading', { level: 2 })[1].textContent;
const menu = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}: `) });
const options = () => screen.getAllByRole('option').map((o) => o.textContent);

/** Hasn't opened: the teams' own reads don't list it, and nobody has answered it. */
const TSR5 = tsrRow('t5', 'TSR 5', '2026-12-30', { open_date: '2026-12-27' });
const DRAFT = tsrRow('t6', 'TSR 6', '2027-01-06', { status: 'draft' });

function serveTargets(canExtend: boolean) {
  api.getTAReviewTargets.mockResolvedValue({
    assignments: [TSR3, TSR4, TSR5, DRAFT],
    projects: [TEAMS[2], TEAMS[0]].map(({ id, name }) => ({ id, name })),
    can_extend_deadlines: canExtend,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  stubScrolling();
  serveClass(api);
  serveTargets(true);
});

describe('the TA’s teams', () => {
  it('are the only ones there, by name, with their members’ count', async () => {
    const { click } = await open('/app/ta-review');
    expect(screen.getByText(/^Review TSR responses for the 2 projects you oversee/)).toBeInTheDocument();
    expect(team()).toBe('Atlas');
    await click(menu('Team'));
    expect(options()).toEqual(['Atlas 5 members · 16 shared', 'Cedar 5 members']);
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);
  });

  it('are listed without a count, and without an error, when the members can’t be read', async () => {
    api.getClassProjects.mockRejectedValue(new Error('Forbidden'));
    const { click } = await open('/app/ta-review');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await click(menu('Team'));
    expect(options()).toEqual(['Atlas 16 shared', 'Cedar']);
  });
});

describe('the addresses', () => {
  it('a team’s and a TSR’s, as a reload finds them', async () => {
    await open('/app/ta-review/t4?team=cedar');
    expect(address()).toBe('/app/ta-review/t4?team=cedar');
    expect(team()).toBe('Cedar');
    expect(menu('TSR')).toHaveAccessibleName('TSR: TSR 4');
    expect(askedFor(api.getAssignmentTsrOverview)).toEqual(['t4']);
  });

  it('a team that isn’t theirs leaves the address', async () => {
    await open('/app/ta-review?team=birch');
    expect(address()).toBe('/app/ta-review');
    expect(team()).toBe('Atlas');
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);
  });

  it('follow the team and the TSR chosen', async () => {
    const { click } = await open('/app/ta-review');
    await click(screen.getByRole('button', { name: 'Next team' }));
    expect(address()).toBe('/app/ta-review?team=cedar');
    await click(menu('TSR'));
    await click(screen.getByRole('option', { name: /^TSR 3/ }));
    expect(address()).toBe('/app/ta-review/t3?team=cedar');
  });
});

describe('a TSR that hasn’t opened', () => {
  beforeEach(() => {
    const read = api.getAssignmentTsrOverview.getMockImplementation()!;
    api.getAssignmentTsrOverview.mockImplementation((id: string) =>
      id === 't5'
        ? Promise.resolve({
            assignment: TSR5,
            projects: TEAMS.map(({ id: team, name }) => ({ id: team, name, scrum_master_id: null })),
            entries: [],
            non_submitters_by_project: { atlas: TEAM_A.people, cedar: TEAM_A.people },
            text_checks: false,
          })
        : read(id),
    );
  });

  it('is the TSR menu’s last, for a TA who may set late windows; a draft isn’t there', async () => {
    const { click } = await open('/app/ta-review');
    await click(menu('TSR'));
    expect(options()).toEqual(['All TSRs 2 so far', 'TSR 4 Due Dec 2 · 16 shared', 'TSR 3 Due Nov 13', 'TSR 5 Opens Dec 27']);
  });

  it('takes a late window on its own page, which says when it opens', async () => {
    const { click } = await open('/app/ta-review?team=cedar');
    await click(menu('TSR'));
    await click(screen.getByRole('option', { name: /^TSR 5/ }));
    expect(address()).toBe('/app/ta-review/t5?team=cedar');
    expect(menu('TSR')).toHaveAccessibleName('TSR: TSR 5');
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(/^TSR 5 Opens Dec 27 Due Dec 30$/);
    expect(screen.getByText(/^Deadline/).closest('p')).toHaveTextContent(/No late window$/);

    await click(screen.getByRole('button', { name: 'Accept late submissions…' }));
    await click(screen.getByRole('button', { name: 'Save for TSR 5' }));
    expect(screen.getByText(/^Deadline/).closest('p')).toHaveTextContent(/Late submissions until Dec/);

    // Listed once in the menu, and never among the team's TSRs.
    await click(menu('TSR'));
    expect(options()).toEqual(['All TSRs 2 so far', 'TSR 4 Due Dec 2', 'TSR 3 Due Nov 13', 'TSR 5 Opens Dec 27']);
    await click(screen.getByRole('option', { name: /^All TSRs/ }));
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      expect.stringMatching(/^TSR 4/), expect.stringMatching(/^TSR 3/),
    ]);
  });

  it('isn’t there for a TA who may not set late windows', async () => {
    serveTargets(false);
    const { click } = await open('/app/ta-review');
    await click(menu('TSR'));
    expect(options()).toEqual(['All TSRs 2 so far', 'TSR 4 Due Dec 2 · 16 shared', 'TSR 3 Due Nov 13']);
  });
});

it('each open TSR has its own window line, and a saved window goes to its own TSR', async () => {
  const { click } = await open('/app/ta-review');
  const lines = () => screen.getAllByText(/^Deadline/).map((line) => line.closest('p')!.textContent!);
  expect(lines()).toHaveLength(1);
  await click(screen.getByRole('button', { name: /^TSR 3 Due/ }));
  expect(lines()).toHaveLength(2);
  expect(lines().every((line) => line.endsWith('No late window'))).toBe(true);

  const section = screen.getByRole('button', { name: /^TSR 3 Due/ }).closest('section')!;
  await click(within(section).getByRole('button', { name: 'Accept late submissions…' }));
  await click(screen.getByRole('button', { name: 'Save for TSR 3' }));
  expect(lines()[0]).toMatch(/No late window$/);
  expect(lines()[1]).toMatch(/Late submissions until Dec/);
  // The line comes from the answer of the save, not from another read.
  expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);
});
