/** Modules' two tabs and the addresses of "TSRs by team": what each opens, what changes them, and where Back leads. */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askedFor, overviewAnswer, serveClass, stubScrolling, teamAnswer, TSR3, TSR4,
} from '@features/app/components/TSRS/viewer/__tests__/support';

const api = vi.hoisted(() => ({
  getTeamTsrs: vi.fn(),
  getAssignmentTsrOverview: vi.fn(),
  getProjectMembers: vi.fn(),
  getClassProjects: vi.fn(),
  checkTsrTexts: vi.fn(),
  getAssignments: vi.fn(),
  getClassTurnInStats: vi.fn(),
  createAssignment: vi.fn(),
  updateAssignment: vi.fn(),
  deleteAssignment: vi.fn(),
}));
const chosen = vi.hoisted(() => ({ id: 'c1' as string | undefined }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'prof' } }) }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ selectedClass: chosen.id ? { id: chosen.id } : null }) }));
vi.mock('@features/messages/components/MessageButton', () => ({ MessageButton: () => null }));
// The real form needs its date pickers filled in; what it hands over is all that counts here.
vi.mock('@features/app/components/Modules/CreateAssignmentModal', () => ({
  default: ({ onCreateAssignment }: { onCreateAssignment: (data: object) => Promise<void> }) => (
    <button
      type='button'
      onClick={() => void onCreateAssignment({
        name: 'TSR 5', openDate: '2026-12-10 00:00', dueDate: '2026-12-16 23:59', template: 'Team Status Report', status: 'published',
      })}
    >
      Create it
    </button>
  ),
}));

import Modules from '../Modules';

/** The address, its state, and the browser's Back. */
function Browser() {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="Address">{pathname + search}</output>
      <output aria-label="Breadcrumb">{(state as { assignmentName?: string } | null)?.assignmentName}</output>
      <button type="button" onClick={() => navigate(-1)}>Back</button>
    </>
  );
}
const page = (addresses: string[]) => (
  <MemoryRouter initialEntries={addresses}>
    <Browser />
    <Routes>
      <Route path="/app/home" element={<p>Home</p>} />
      <Route path="/app/modules" element={<Modules />} />
      <Route path="/app/modules/tsr/:assignmentId" element={<Modules />} />
    </Routes>
  </MemoryRouter>
);
const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
async function open(address: string) {
  const user = userEvent.setup();
  const { rerender } = render(page(['/app/home', address]));
  await settle();
  const click = async (element: HTMLElement) => {
    await user.click(element);
    await settle();
  };
  const switchClass = async (id: string) => {
    chosen.id = id;
    rerender(page([]));
    await settle();
  };
  return { user, click, switchClass, back: () => click(screen.getByRole('button', { name: 'Back' })) };
}

const address = () => screen.getByRole('status', { name: 'Address' }).textContent;
const breadcrumb = () => screen.getByRole('status', { name: 'Breadcrumb' }).textContent;
const tab = (name: string) => screen.getByRole('tab', { name });
const team = () => screen.getByRole('heading', { level: 2 }).textContent;
const next = () => screen.getByRole('button', { name: 'Next team' });
const menu = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}: `) });

beforeEach(() => {
  vi.resetAllMocks();
  stubScrolling();
  chosen.id = 'c1';
  serveClass(api);
  api.getAssignments.mockResolvedValue({ assignments: [TSR4] });
  api.getClassTurnInStats.mockResolvedValue(null);
});

describe('the tabs', () => {
  it('Assignments comes first and asks for no answers; the other tab asks for the first team’s', async () => {
    const { click } = await open('/app/modules');
    expect(tab('Assignments')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('TSR 4')).toBeInTheDocument();
    expect(api.getClassProjects).not.toHaveBeenCalled();
    expect(api.getTeamTsrs).not.toHaveBeenCalled();

    await click(tab('TSRs by team'));
    expect(address()).toBe('/app/modules?tab=teams');
    expect(team()).toBe('Atlas');
    expect(askedFor(api.getClassProjects)).toEqual(['c1']);
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);
  });

  it('there and back keeps the team, the view, the filters and what is open, and asks nothing again', async () => {
    const { click } = await open('/app/modules?tab=teams');
    await click(next());
    await click(screen.getByRole('button', { name: /^TSR 4 Due/ }));
    await click(screen.getByRole('radio', { name: 'Raw responses' }));
    await click(screen.getByRole('button', { name: /^Shared text/ }));
    const opened = () => screen.getAllByRole('button', { name: /^TSR \d Due/ }).map((b) => b.getAttribute('aria-expanded'));
    const was = opened();
    const asked = () => [api.getClassProjects, api.getTeamTsrs, api.getProjectMembers, api.getAssignmentTsrOverview].map(askedFor);
    const before = asked();

    await click(tab('Assignments'));
    expect(address()).toBe('/app/modules');
    expect(screen.queryByRole('heading', { name: 'Birch' })).not.toBeInTheDocument();
    await click(tab('TSRs by team'));
    expect(address()).toBe('/app/modules?tab=teams&team=birch');
    expect(team()).toBe('Birch');
    expect(screen.getByRole('radio', { name: 'Raw responses' })).toBeChecked();
    expect(screen.getByRole('button', { name: /^Shared text/ })).toHaveAttribute('aria-pressed', 'true');
    expect(opened()).toEqual(was);
    expect(asked()).toEqual(before);
  });

  describe('after a change in Assignments the viewer reads again, on the same team', () => {
    const sections = () => screen.getAllByRole('button', { name: /^TSR .* Due/ }).map((b) => b.textContent);
    /** Opens Birch, then the editor of TSR 4 in the first tab. */
    async function openEditor() {
      const page = await open('/app/modules?tab=teams&team=birch');
      expect(sections()).toHaveLength(2);
      await page.click(tab('Assignments'));
      await page.click(screen.getByRole('button', { name: 'Edit' }));
      await screen.findByRole('dialog', undefined, { timeout: 10_000 });
      return page;
    }
    const readTwice = () => {
      expect(address()).toBe('/app/modules?tab=teams&team=birch');
      expect(team()).toBe('Birch');
      expect(askedFor(api.getTeamTsrs)).toEqual(['birch', 'birch']);
    };

    it('a saved one shows its new title and due day', async () => {
      const { user, click } = await openEditor();
      const [first, ...rest] = teamAnswer('birch').tsrs;
      const moved = { ...TSR4, Title: 'TSR four', close_date: '2026-12-09', due_at: '2026-12-09T23:00:00Z' };
      api.getTeamTsrs.mockResolvedValue({ tsrs: [{ ...first, assignment: moved }, ...rest], text_checks: false });
      const field = screen.getByLabelText('Assignment Name');
      await user.clear(field);
      await user.type(field, 'TSR four');
      await click(screen.getByRole('button', { name: 'Save Assignment' }));
      expect(api.updateAssignment).toHaveBeenCalledWith('t4', expect.objectContaining({ title: 'TSR four' }));

      await click(tab('TSRs by team'));
      readTwice();
      expect(sections()[0]).toMatch(/TSR four.*Dec 9/);
      expect(sections()).toHaveLength(2);
    });

    it('a new one is there', async () => {
      const { click } = await open('/app/modules?tab=teams&team=birch');
      await click(tab('Assignments'));
      const [first, ...rest] = teamAnswer('birch').tsrs;
      const added = { ...first, assignment: { ...TSR4, id: 't5', Title: 'TSR 5' } };
      api.getTeamTsrs.mockResolvedValue({ tsrs: [added, first, ...rest], text_checks: false });
      await click(screen.getByRole('button', { name: 'Add Assignment' }));
      await click(await screen.findByRole('button', { name: 'Create it' }));
      expect(api.createAssignment).toHaveBeenCalledTimes(1);
      await click(tab('TSRs by team'));
      readTwice();
      expect(sections()).toHaveLength(3);
      expect(sections()[0]).toContain('TSR 5');
    });

    it('a deleted one is gone', async () => {
      const { click } = await openEditor();
      api.getTeamTsrs.mockResolvedValue({ tsrs: teamAnswer('birch').tsrs.slice(1), text_checks: false });
      await click(screen.getByRole('button', { name: 'Delete' }));
      await click(screen.getByRole('button', { name: 'Yes, delete' }));
      await click(tab('TSRs by team'));
      readTwice();
      expect(sections()).toHaveLength(1);
      expect(sections()[0]).toContain(TSR3.Title);
    });

    it('one that couldn’t be deleted changes nothing', async () => {
      const { click } = await openEditor();
      api.deleteAssignment.mockRejectedValue(new Error('Not now'));
      await click(screen.getByRole('button', { name: 'Delete' }));
      await click(screen.getByRole('button', { name: 'Yes, delete' }));
      await click(tab('TSRs by team'));
      expect(team()).toBe('Birch');
      expect(askedFor(api.getTeamTsrs)).toEqual(['birch']);
    });
  });

  it('a TSR of the first tab opens in the second, under its first team', async () => {
    api.getAssignments.mockResolvedValue({ assignments: [{ ...TSR4, has_tsr_responses: true }] });
    const { click } = await open('/app/modules');
    await click(screen.getByRole('button', { name: 'TSR 4' }));
    expect(address()).toBe('/app/modules/tsr/t4');
    expect(breadcrumb()).toBe('TSR 4');
    expect(team()).toBe('Atlas');
  });

  it('without a class there is nothing to show', async () => {
    chosen.id = undefined;
    await open('/app/modules?tab=teams');
    expect(screen.getByRole('heading', { name: 'No Class Selected' })).toBeInTheDocument();
    expect(api.getClassProjects).not.toHaveBeenCalled();
  });
});

describe('the addresses', () => {
  it('a team’s, as a reload finds it', async () => {
    await open('/app/modules?tab=teams&team=cedar');
    expect(tab('TSRs by team')).toHaveAttribute('aria-selected', 'true');
    expect(team()).toBe('Cedar');
    expect(address()).toBe('/app/modules?tab=teams&team=cedar');
    expect(askedFor(api.getTeamTsrs)).toEqual(['cedar']);
  });

  it('a team that isn’t in the class leaves the address, and the first is shown', async () => {
    const { back } = await open('/app/modules?tab=teams&team=nowhere');
    expect(address()).toBe('/app/modules?tab=teams');
    expect(team()).toBe('Atlas');
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);
    await back();
    expect(screen.getByText('Home')).toBeInTheDocument();
  });

  it('one TSR’s, today’s links’, opens it under its team and names it in the breadcrumb', async () => {
    await open('/app/modules/tsr/t4?team=cedar');
    expect(tab('TSRs by team')).toHaveAttribute('aria-selected', 'true');
    expect(team()).toBe('Cedar');
    expect(menu('TSR')).toHaveAccessibleName('TSR: TSR 4');
    expect(breadcrumb()).toBe('TSR 4');
    expect(address()).toBe('/app/modules/tsr/t4?team=cedar');
  });

  it('one TSR’s with an unknown team keeps the TSR', async () => {
    await open('/app/modules/tsr/t4?team=nowhere');
    expect(address()).toBe('/app/modules/tsr/t4');
    expect(team()).toBe('Atlas');
  });

  it('a team replaces the address and a TSR adds one, so Back leaves the TSR and not the team', async () => {
    const { click, back } = await open('/app/modules?tab=teams');
    await click(next());
    expect(address()).toBe('/app/modules?tab=teams&team=birch');
    await click(menu('TSR'));
    await click(screen.getByRole('option', { name: /^TSR 3/ }));
    expect(address()).toBe('/app/modules/tsr/t3?team=birch');
    expect(breadcrumb()).toBe('TSR 3');
    await click(next());
    expect(address()).toBe('/app/modules/tsr/t3?team=cedar');
    expect(breadcrumb()).toBe('TSR 3');

    await back();
    expect(address()).toBe('/app/modules?tab=teams&team=birch');
    expect(team()).toBe('Birch');
    await back();
    expect(screen.getByText('Home')).toBeInTheDocument();
  });

  it('another class starts afresh, without the first one’s team', async () => {
    const { switchClass } = await open('/app/modules?tab=teams&team=cedar');
    const inOther = { ...TSR4, class_id: 'c2' };
    api.getClassProjects.mockResolvedValue({ projects: [{ id: 'dune', name: 'Dune', member_count: 4 }] });
    api.getTeamTsrs.mockResolvedValue({ tsrs: [{ ...teamAnswer('atlas').tsrs[0], assignment: inOther }], text_checks: false });
    await switchClass('c2');
    expect(address()).toBe('/app/modules?tab=teams');
    expect(team()).toBe('Dune');
    expect(askedFor(api.getClassProjects)).toEqual(['c1', 'c2']);
    expect(askedFor(api.getTeamTsrs)).toEqual(['cedar', 'dune']);
  });

  it('a TSR of another class says so, and the teams stay usable', async () => {
    api.getAssignmentTsrOverview.mockResolvedValue({ ...overviewAnswer('t4'), assignment: { ...TSR4, id: 't9', class_id: 'c2' } });
    const { click } = await open('/app/modules/tsr/t9?team=atlas');
    expect(screen.getByRole('alert')).toHaveTextContent('This TSR belongs to another class.');
    await click(menu('TSR'));
    await click(screen.getByRole('option', { name: /^All TSRs/ }));
    expect(address()).toBe('/app/modules?tab=teams&team=atlas');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

it('teams that can’t be loaded say why, and are asked for again', async () => {
  api.getClassProjects.mockRejectedValueOnce(new Error('Not your class'));
  const { click } = await open('/app/modules?tab=teams&team=birch');
  expect(screen.getByRole('alert')).toHaveTextContent('Not your class');
  await click(screen.getByRole('button', { name: 'Try again' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(team()).toBe('Birch');
  expect(address()).toBe('/app/modules?tab=teams&team=birch');
});
