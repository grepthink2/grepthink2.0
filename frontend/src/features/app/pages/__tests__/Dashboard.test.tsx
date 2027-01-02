import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRosterStudent } from '@/lib/api';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import { Where } from '@/test/Where';

const chosen = vi.hoisted(() => ({
  selectedClass: { id: 'c1', enrolled_count: 12, description: 'Fall 2026', course_code: 'ABC123' } as {
    id: string;
    enrolled_count: number;
    description?: string;
    course_code?: string;
  },
}));
const api = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getAssignments: vi.fn(),
  getClassRoster: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => chosen,
}));
vi.mock('@features/app/hooks/useClassTurnInStats', () => ({
  useClassTurnInStats: () => ({
    turnInRate: { rate: 80, teamsSubmitted: { count: 4, total: 5 }, partialSubmissions: { count: 0, total: 5 }, currentAssignment: 'TSR 2', dueDate: 'Oct 20, 2026' },
    stats: { rate: 80, teamsSubmitted: { count: 4, total: 5 }, partialSubmissions: { count: 0, total: 5 } },
  }),
}));

import Dashboard from '../Dashboard';

const student = (id: string, class_status: ApiRosterStudent['class_status']): ApiRosterStudent => ({
  id, name: id, email: `${id}@ucsc.edu`, class_status, grepthink_status: 'registered', projects: [],
});

const assignment = (title: string) => ({ id: title, Title: title, open_date: '2026-10-01', close_date: '2026-10-20', status: 'publish', assignment_type: 'tsr' });
const project = (name: string) => ({ id: name, name, sentiment: 'positive' });

const page = () => (
    <MemoryRouter initialEntries={['/app/dashboard']}>
      <Routes>
        <Route path="/app/dashboard" element={<Dashboard />} />
        <Route path="/app/projects" element={<p>Projects page</p>} />
      </Routes>
    </MemoryRouter>
);
const renderDashboard = () => render(page());

beforeEach(() => {
  api.getProjects.mockResolvedValue({ projects: [{ id: 'p1' }, { id: 'p2' }] });
  api.getAssignments.mockResolvedValue({ assignments: [] });
  api.getClassRoster.mockResolvedValue({ students: [student('ana', 'enrolled'), student('ben', 'not_on_roster')], uploaded_at: null });
});

describe('Dashboard', () => {
  it("has the class's description and access code for phones, whose header has no room for them", async () => {
    renderDashboard();
    const details = (await screen.findByText('Fall 2026')).closest('.dashboard__class') as HTMLElement;
    expect(within(details).getByText('ABC123')).toBeInTheDocument();
    expect(cssRules('.dashboard__class')[0].getPropertyValue('display')).toBe('none');
    expect(cssRules('.dashboard__class', 'max-width: 768px')[0].getPropertyValue('display')).toBe('block');
  });

  it('shows the class figures on four metric cards, each a button to its page', async () => {
    const user = userEvent.setup();
    renderDashboard();
    const metrics = screen.getByRole('region', { name: 'Class metrics' });
    expect(await within(metrics).findByRole('button', { name: 'Active Projects: 2' })).toBeInTheDocument();
    expect(within(metrics).getByRole('button', { name: 'Registered Students: 12' })).toBeInTheDocument();
    expect(within(metrics).getByRole('button', { name: 'Turn-In Rate: 80%' })).toBeInTheDocument();
    const notOnRoster = within(metrics).getByRole('button', { name: 'Not On Roster: 1' });
    expect(notOnRoster).toHaveAccessibleDescription('Registered but unmatched');
    expect(notOnRoster.closest('.gt-stat-card')).toHaveClass('gt-stat-card--amber');

    await user.click(within(metrics).getByRole('button', { name: 'Active Projects: 2' }));
    expect(screen.getByText('Projects page')).toBeInTheDocument();
  });

  it("counts the current TSR's complete teams on its turn-in card", async () => {
    renderDashboard();
    const figure = (await screen.findByText('teams complete')).closest('.dashboard__tsr');
    expect(figure).toHaveTextContent('4/5teams complete');
  });

  it('explains Registered Students in an ⓘ, the text its hover tooltip had', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Active Projects: 2' });
    await user.click(screen.getByRole('button', { name: 'About registered students' }));
    const panel = screen.getByRole('dialog', { name: 'Registered Students' });
    expect(within(panel).getByText('Students registered in GrepThink')).toBeInTheDocument();
    // Only that card has one.
    expect(screen.getAllByRole('button', { name: /^About / })).toHaveLength(1);
  });

  it('marks the cards busy while the class loads, and holds the roster hint until the roster arrives', async () => {
    let answer: (value: unknown) => void = () => {};
    api.getClassRoster.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    renderDashboard();
    const notOnRoster = screen.getByRole('button', { name: 'Not On Roster' });
    expect(notOnRoster.closest('.gt-stat-card')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('All matched')).not.toBeInTheDocument();
    expect(notOnRoster.closest('.gt-stat-card')!.querySelector('.gt-stat-card__hint .gt-skeleton')).not.toBeNull();

    answer({ students: [student('ana', 'enrolled')], uploaded_at: null });
    expect(await screen.findByText('All matched')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not On Roster: 0' }).closest('.gt-stat-card')).not.toHaveAttribute('aria-busy');
  });

  it('says the roster failed to load instead of showing "All matched", and loads it again on Try again', async () => {
    const user = userEvent.setup();
    api.getClassRoster.mockRejectedValueOnce(new Error('Network down'));
    renderDashboard();

    const banner = await screen.findByRole('status');
    expect(banner).toHaveTextContent("Couldn't load the roster.");
    const notOnRoster = screen.getByRole('button', { name: 'Not On Roster: —' });
    expect(notOnRoster).toHaveAccessibleDescription('Could not load');
    expect(screen.queryByText('All matched')).not.toBeInTheDocument();
    // The sources that loaded keep their figures.
    expect(screen.getByRole('button', { name: 'Active Projects: 2' })).toBeInTheDocument();
    expect(screen.getByText('No assignments yet.')).toBeInTheDocument();

    await user.click(within(banner).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Not On Roster: 1' })).toHaveAccessibleDescription('Registered but unmatched');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(api.getClassRoster).toHaveBeenCalledTimes(2);
  });

  it('names every source that failed, and shows none of their lists as empty', async () => {
    api.getProjects.mockRejectedValue(new Error('Network down'));
    api.getAssignments.mockRejectedValue(new Error('Network down'));
    api.getClassRoster.mockRejectedValue(new Error('Network down'));
    renderDashboard();

    expect(await screen.findByRole('status')).toHaveTextContent("Couldn't load projects, assignments and the roster.");
    expect(screen.getByRole('button', { name: 'Active Projects: —' })).toHaveAccessibleDescription('Could not load');
    expect(screen.getByRole('button', { name: 'Not On Roster: —' })).toHaveAccessibleDescription('Could not load');
    expect(screen.getByText("Couldn't load assignments.")).toBeInTheDocument();
    expect(screen.getByText("Couldn't load project health.")).toBeInTheDocument();
    expect(screen.queryByText('No assignments yet.')).not.toBeInTheDocument();
    expect(screen.queryByText('Sentiment appears once teams submit status reports.')).not.toBeInTheDocument();
  });

  it('joins two failed sources with "and"', async () => {
    api.getProjects.mockRejectedValue(new Error('Network down'));
    api.getAssignments.mockRejectedValue(new Error('Network down'));
    renderDashboard();
    expect(await screen.findByRole('status')).toHaveTextContent("Couldn't load projects and assignments.");
  });
});

describe('Dashboard motion', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
    chosen.selectedClass = { id: 'c1', enrolled_count: 12 };
    api.getAssignments.mockImplementation(async (id: string) => ({ assignments: [assignment(`${id} TSR 1`), assignment(`${id} TSR 2`)] }));
    api.getProjects.mockImplementation(async (id: string) => ({ projects: [project(`${id} Atlas`), project(`${id} Birch`)] }));
  });
  afterEach(() => {
    motion.restore();
    chosen.selectedClass = { id: 'c1', enrolled_count: 12 };
  });
  /** The rows and cards that arrived, by the class and name they show. */
  const arrived = () => motion.played.filter(({ el }) => el.matches('.dashboard__assignment-row, .health-card')).map(({ el }) => el.textContent!.match(/c\d (TSR \d|Atlas|Birch)/)![0]);

  it('holds the project health with skeletons, then its cards and the assignments arrive once', async () => {
    const { rerender } = renderDashboard();
    expect(screen.queryByText('Sentiment appears once teams submit status reports.')).toBeNull();
    expect(document.querySelectorAll('.dashboard__health-skeleton .gt-skeleton')).not.toHaveLength(0);
    await screen.findByText('c1 Atlas');
    expect(arrived().sort()).toEqual(['c1 Atlas', 'c1 Birch', 'c1 TSR 1', 'c1 TSR 2']);
    rerender(page());
    expect(arrived()).toHaveLength(4);
  });

  it("plays another class's rows, not the last one's", async () => {
    const { rerender } = renderDashboard();
    await screen.findByText('c1 Atlas');
    chosen.selectedClass = { id: 'c2', enrolled_count: 3 };
    rerender(page());
    await screen.findByText('c2 Atlas');
    expect(arrived().slice(4).sort()).toEqual(['c2 Atlas', 'c2 Birch', 'c2 TSR 1', 'c2 TSR 2']);
  });

  it('folds the banner away on Try again, with its words, and the retry is a new arrival', async () => {
    const user = userEvent.setup();
    api.getClassRoster.mockRejectedValueOnce(new Error('Network down'));
    renderDashboard();
    const banner = await screen.findByRole('status');
    await user.click(within(banner).getByRole('button', { name: 'Try again' }));
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent("Couldn't load the roster.");
    expect(banner.closest('.gt-fold__content')).toHaveAttribute('inert');
    await motion.finish();
    expect(banner).not.toBeInTheDocument();
    await screen.findByText('c1 Atlas');
    expect(arrived()).toHaveLength(8);
  });

  it("draws the TSR bar from 0", async () => {
    renderDashboard();
    await screen.findByText('c1 Atlas');
    const bars = motion.played.filter(({ el }) => el.matches('.gt-progress__fill'));
    expect(bars.map(({ frames }) => frames.map((frame) => frame.width))).toEqual([['0%', '80%']]);
  });
});

describe('Dashboard, custom forms', () => {
  it('counts a custom assignment by its own totals and opens its responses; an unknown type opens nothing', async () => {
    const user = userEvent.setup();
    api.getAssignments.mockResolvedValue({ assignments: [
      { ...assignment('Sponsor check-in'), id: 'cf', assignment_type: 'custom', form_submitted: 3, form_total: 12 },
      { ...assignment('Quiz 1'), assignment_type: 'quiz', has_tsr_responses: true },
    ] });
    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <Routes>
          <Route path="/app/dashboard" element={<Dashboard />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    const open = await screen.findByRole('button', { name: 'Sponsor check-in' });
    expect(open.closest('li')).toHaveTextContent('3/12');
    expect(screen.getByText('Quiz 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quiz 1' })).not.toBeInTheDocument();
    await user.click(open);
    expect(screen.getByTestId('where')).toHaveTextContent('/app/modules/custom/cf');
  });
});
