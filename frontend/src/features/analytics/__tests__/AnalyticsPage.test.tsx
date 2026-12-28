import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import type { ApiAnalyticsDashboard, ApiAnalyticsScope } from '@/lib/api/types';
import { breakdownColumns } from '../components/BreakdownTable';
import { dateLabel } from '../utils/analyticsFormat';
import { downloadCsv } from '../utils/csv';
import sample from './fixtures/dashboard.json';
import sampleEmpty from './fixtures/dashboard.empty.json';

const getAnalyticsScope = vi.fn<() => Promise<ApiAnalyticsScope>>();
const getAnalyticsDashboard = vi.fn<(q: unknown) => Promise<ApiAnalyticsDashboard>>();
vi.mock('@/lib/api', () => ({ api: { getAnalyticsScope: () => getAnalyticsScope(), getAnalyticsDashboard: (q: unknown) => getAnalyticsDashboard(q) } }));
const auth = { canCreateClasses: false };
vi.mock('@/lib/auth', () => ({ useAuth: () => auth }));
vi.mock('../utils/csv', async (importOriginal) => ({ ...(await importOriginal<typeof import('../utils/csv')>()), downloadCsv: vi.fn() }));

import AnalyticsPage from '../pages/AnalyticsPage';

const DASHBOARD = sample as unknown as ApiAnalyticsDashboard;
const EMPTY = sampleEmpty as unknown as ApiAnalyticsDashboard;
const SCOPE: ApiAnalyticsScope = {
  institutions: [{ id: DASHBOARD.meta.institution.id, name: DASHBOARD.meta.institution.name, slug: 'ucsc', timezone: 'America/Los_Angeles', access: 'instructor',
    classes: [{ id: 'c1', name: 'CSE 115A', term: 'Fall 2026', start_date: '2026-09-21', label: 'CSE 115A · Fall 2026' }] }],
};
const renderPage = (path = `/app/analytics?institution=${DASHBOARD.meta.institution.id}`) =>
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/app/analytics" element={<AnalyticsPage />} /></Routes></MemoryRouter>);
const tile = (label: string) => screen.getByText(label, { selector: '.gt-stat-card__label' }).closest('.gt-stat-card') as HTMLElement;
const card = (title: RegExp) => screen.getByRole('heading', { name: title }).closest('.gt-chart-card') as HTMLElement;
const unavailable = () => new ApiError(503, 'Service unavailable', 'Request failed with status 503', 'database_unavailable');
/** The payload for CSE 115A: its team channels, and the school's direct messages beside them. */
const CLASS_VIEW: ApiAnalyticsDashboard = {
  ...DASHBOARD,
  meta: { ...DASHBOARD.meta, class: { id: 'c1', label: 'CSE 115A · Fall 2026' } },
  overview: { ...DASHBOARD.overview, trends: { ...DASHBOARD.overview.trends, team_messages: [40, 55] } },
};
const sparkVertices = (el: HTMLElement) => el.querySelector('.gt-stat-card__spark path')!.getAttribute('d')!.split(' ').length;
const SIGNED_IN_HINT = 'People of the school who signed in explicitly in the last 7 days (staying signed in does not count).';

beforeEach(() => {
  auth.canCreateClasses = false;
  getAnalyticsScope.mockResolvedValue(SCOPE);
  getAnalyticsDashboard.mockResolvedValue(DASHBOARD);
});
afterEach(() => vi.resetAllMocks()); // also drops queued ...Once answers a failing test left unused

describe('AnalyticsPage', () => {
  it('renders the tiles and cards from one payload, without any timeliness card', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText(DASHBOARD.meta.institution.name)).toBeInTheDocument());
    expect(screen.getByText('Classes')).toBeInTheDocument();
    expect(screen.getByText('Messages').closest('.gt-stat-card')).toBeTruthy();
    await waitFor(() => expect(within(tile('Classes')).getByText('4')).toBeInTheDocument()); // the payload's figures, not skeletons
    expect(within(tile('Messages')).getByText('1,284')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Conversations/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Scrum board/ })).toBeInTheDocument();
    expect(screen.getByText('LIVE')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Trends/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /By class/ })).toBeInTheDocument();
    expect(screen.queryByText(/Timeliness/)).toBeNull();
    expect(screen.queryByText(/On time/)).toBeNull();
    expect(screen.getByText(/Aggregates only\. No individual student is identified/)).toBeInTheDocument();
  });
  it('keeps each date of the Messages comparison whole, so a narrow tile never breaks it inside a date', async () => {
    renderPage();
    await waitFor(() => expect(within(tile('Messages')).getByText('1,284')).toBeInTheDocument());
    // textContent: Testing Library's text matcher would read a no-break space as a space
    expect(within(tile('Messages')).getByText(/^vs previous/).textContent).toBe('vs previous Aug 7 – Sep 5');
  });
  it('says what the tiles count: everything on record, and explicit sign-ins', async () => {
    renderPage();
    await waitFor(() => expect(within(tile('Classes')).getByText('4')).toBeInTheDocument());
    expect(within(tile('Classes')).getByText('All classes on record')).toBeInTheDocument();
    expect(within(tile('Teams')).getByText('All teams on record')).toBeInTheDocument();
    expect(within(tile('Students')).getByText('All students on record')).toBeInTheDocument();
    expect(within(tile('Signed in (7d)')).getByText(SIGNED_IN_HINT)).toBeInTheDocument();
    expect(screen.queryByText(/Active users/)).toBeNull();
  });
  it('explains the board\'s medians in the Scrum definition', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'How Scrum board is counted' }));
    expect(screen.getByText(/each column shows the median/)).toBeInTheDocument();
  });
  it('shows the school-wide Messages tile, its delta and its sparkline without a class', async () => {
    renderPage();
    await waitFor(() => expect(within(tile('Messages')).getByText('1,284')).toBeInTheDocument());
    expect(within(tile('Messages')).getByText('+18%')).toBeInTheDocument();
    expect(sparkVertices(tile('Messages'))).toBe(DASHBOARD.overview.trends.messages!.length);
    expect(screen.queryByText(/Direct messages are school-wide/)).toBeNull();
    expect(screen.getByText('1,284 messages · Sep 6 – Oct 5 · direct messages are school-wide')).toBeInTheDocument();
  });
  it('shows the class\'s team messages in that tile when a class is selected, with the school\'s direct messages as a hint', async () => {
    getAnalyticsDashboard.mockResolvedValue(CLASS_VIEW);
    renderPage(`/app/analytics?institution=${DASHBOARD.meta.institution.id}&class=c1`);
    await waitFor(() => expect(within(tile('Team messages')).getByText('572')).toBeInTheDocument());
    const messages = tile('Team messages');
    expect(within(messages).getByText('Direct messages are school-wide: 712')).toBeInTheDocument();
    expect(within(messages).getByText('+14%')).toBeInTheDocument(); // deltas.team_messages, not deltas.messages
    expect(sparkVertices(messages)).toBe(2); // trends.team_messages
    expect(screen.queryByText('Messages')).toBeNull();
    expect(screen.getByText('572 team messages · Sep 6 – Oct 5 · direct messages are school-wide')).toBeInTheDocument();
    // the class's own counts, still everything on record
    expect(within(tile('Classes')).getByText('The selected class')).toBeInTheDocument();
    expect(within(tile('Teams')).getByText('All teams on record in this class')).toBeInTheDocument();
    expect(within(tile('Students')).getByText('All students on record in this class')).toBeInTheDocument();
  });
  it('names a class\'s CSV export after the class too, so two classes\' exports of one range differ', async () => {
    getAnalyticsDashboard.mockResolvedValue(CLASS_VIEW);
    renderPage(`/app/analytics?institution=${DASHBOARD.meta.institution.id}&class=c1`);
    await userEvent.click(await screen.findByRole('button', { name: /Export CSV/ }));
    expect(vi.mocked(downloadCsv).mock.calls[0][0]).toBe('analytics-ucsc-cse-115a-fall-2026-2026-09-06-2026-10-05.csv');
  });
  it('switches the scrum unit without a request and keeps the other cards', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Points' })).toBeInTheDocument());
    const calls = getAnalyticsDashboard.mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Points' }));
    expect(screen.getByRole('button', { name: 'Points' })).toHaveAttribute('aria-pressed', 'true');
    expect(getAnalyticsDashboard.mock.calls.length).toBe(calls);
  });
  it('lists the board by sprint as a table in the active unit', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByRole('heading', { name: /Scrum board/ })).toBeInTheDocument());
    const board = card(/Scrum board/);
    await userEvent.click(within(board).getByRole('button', { name: 'Board as a table' }));
    expect(within(board).getByRole('columnheader', { name: 'In progress' })).toBeInTheDocument();
    const cells = () => {
      const row = within(board).getByRole('rowheader', { name: 'Sprint 1' }).closest('tr') as HTMLElement;
      return [within(row).getByRole('rowheader'), ...within(row).getAllByRole('cell')].map((c) => c.textContent);
    };
    expect(cells()).toEqual(['Sprint 1', '23', '11', '6', '118']);
    await userEvent.click(within(board).getByRole('button', { name: 'Points' }));
    expect(cells()).toEqual(['Sprint 1', '23', '19', '13', '226']); // the same rows in points
    expect(within(board).getByRole('table', { name: 'Story points on the board by sprint' })).toBeInTheDocument();
  });
  it('lists the conversations week by week as a table', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText(/1,284 messages/)).toBeInTheDocument());
    const conv = card(/Conversations/);
    await userEvent.click(within(conv).getByRole('button', { name: 'Conversations as a table' }));
    const table = within(conv).getByRole('table', { name: 'Messages per week' });
    expect(within(table).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(DASHBOARD.conversations.weekly.map((w) => dateLabel(w.week_start)));
    const first = within(table).getByRole('rowheader', { name: 'Sep 7, 2026' }).closest('tr') as HTMLElement;
    expect(within(first).getAllByRole('cell').map((c) => c.textContent)).toEqual(['21', '40']);
  });
  it('lists the trends week by week as a table, one column per panel', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText(/1,284 messages/)).toBeInTheDocument());
    const trends = card(/Trends/);
    const compare = within(trends).getByRole('checkbox', { name: 'Compare with previous range' });
    await userEvent.click(within(trends).getByRole('button', { name: 'Trends as a table' }));
    const table = within(trends).getByRole('table', { name: 'Trends by week' });
    const panels = DASHBOARD.trends.panels;
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Week', ...panels.map((p) => `${p.title} (${p.unit})`)]);
    expect(within(table).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(panels[0].current.map((c) => dateLabel(c.week_start)));
    const first = within(table).getByRole('rowheader', { name: 'Sep 14, 2026' }).closest('tr') as HTMLElement;
    expect(within(first).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2.5', '2.9', '2.1', '91%']);
    expect(compare).toBeDisabled(); // the table lists this range only
    expect(getAnalyticsDashboard).toHaveBeenCalledTimes(1);
  });
  it('puts a failed section into its card as an inline error and leaves the others alone', async () => {
    getAnalyticsDashboard.mockResolvedValue({ ...DASHBOARD, failures: ['scrum'] });
    renderPage();
    await waitFor(() => expect(within(card(/Scrum board/)).getByText('This card could not load.')).toBeInTheDocument());
    // a status, not an alert: the page's failure strip is the one alert, and this request did not fail
    expect(within(card(/Scrum board/)).getByText('This card could not load.')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(card(/Conversations/)).queryByText('This card could not load.')).toBeNull();
  });
  it('puts "Could not load" only under a tile whose own figure is missing', async () => {
    // the backend's list for a failed board, with one figure of the overview null
    getAnalyticsDashboard.mockResolvedValue({ ...DASHBOARD, overview: { ...DASHBOARD.overview, teams: null }, failures: ['breakdown', 'overview', 'scrum'] });
    renderPage();
    await waitFor(() => expect(within(tile('Classes')).getByText('4')).toBeInTheDocument());
    expect(screen.getAllByText('Could not load')).toHaveLength(1);
    expect(within(tile('Teams')).getByText('Could not load')).toBeInTheDocument();
    expect(within(tile('Teams')).getByText('—')).toBeInTheDocument();
    expect(within(tile('Signed in (7d)')).getByText(SIGNED_IN_HINT)).toBeInTheDocument();
  });
  it('states the answer’s smallest group size in the page footnote, and no number before it arrives', async () => {
    let answer: (d: ApiAnalyticsDashboard) => void = () => {};
    getAnalyticsDashboard.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    renderPage();
    const footnote = await screen.findByText(/^Aggregates only\./);
    expect(footnote).toHaveTextContent('Small groups are combined.');
    expect(footnote).not.toHaveTextContent(/\d/);
    await act(async () => answer({ ...DASHBOARD, meta: { ...DASHBOARD.meta, k_anonymity: 5 } }));
    expect(footnote).toHaveTextContent('Groups of fewer than 5 are combined.');
  });
  it('leaves the footnote off a card whose section failed', async () => {
    // the backend's list for failed conversations, whose counts arrive as null
    getAnalyticsDashboard.mockResolvedValue({
      ...DASHBOARD,
      overview: { ...DASHBOARD.overview, messages: null },
      conversations: { ...DASHBOARD.conversations, total: null, team_members: null, dm: null },
      failures: ['conversations', 'overview', 'breakdown'],
    });
    renderPage();
    await waitFor(() => expect(within(card(/Conversations/)).getByText('This card could not load.')).toBeInTheDocument());
    expect(within(card(/Conversations/)).queryByText(/messages ·/)).toBeNull();
    expect(within(card(/Scrum board/)).getByText(/61 stories \(188 pts\)/)).toBeInTheDocument();
  });
  it('shows every card\'s empty state and tiles of 0 or "—" for a school with nothing yet', async () => {
    getAnalyticsDashboard.mockResolvedValue({ ...EMPTY, failures: [] }); // the handoff's file marks the board failed; here every section answered
    renderPage();
    expect(await screen.findByText('No messages yet')).toBeInTheDocument();
    expect(screen.getByText('No sprints yet')).toBeInTheDocument();
    expect(screen.getByText('Trends appear after the first nightly rollup.')).toBeInTheDocument();
    expect(screen.getByText('Nothing to list')).toBeInTheDocument();
    expect(within(tile('Classes')).getByText('1')).toBeInTheDocument();
    expect(within(tile('Teams')).getByText('0')).toBeInTheDocument();
    expect(within(tile('Students')).getByText('0')).toBeInTheDocument();
    expect(within(tile('Signed in (7d)')).getByText('—')).toBeInTheDocument();
    expect(within(tile('Signed in (7d)')).getByText('Appears once sign-ins are recorded')).toBeInTheDocument();
    expect(within(tile('Messages')).getByText('0')).toBeInTheDocument();
    expect(screen.queryByText('Could not load')).toBeNull();
  });
  it('exports the breakdown as CSV named after the school and the range, in the table\'s columns', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Export CSV/ }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [filename, csv] = vi.mocked(downloadCsv).mock.calls[0];
    expect(filename).toBe('analytics-ucsc-2026-09-06-2026-10-05.csv');
    const [header, first] = csv.split('\r\n');
    expect(header).toBe(breakdownColumns('class').map((c) => c.label).join(','));
    expect(first).toBe('CSE 115A,8,41,228,24,118,61%');
  });
  it('asks for fresh figures on Refresh', async () => {
    renderPage();
    const refresh = await screen.findByRole('button', { name: 'Refresh' });
    await waitFor(() => expect(refresh).toBeEnabled());
    await userEvent.click(refresh);
    expect(getAnalyticsDashboard).toHaveBeenLastCalledWith(expect.objectContaining({ fresh: true }));
  });
  it('says so when a request fails, with the backend\'s reason for a refused one, keeping the previous figures when it has them', async () => {
    getAnalyticsDashboard
      .mockResolvedValueOnce(DASHBOARD)
      .mockRejectedValueOnce(new ApiError(422, 'a range may span at most 2 years', 'Request failed with status 422'))
      .mockRejectedValueOnce(new ApiError(500, 'Internal server error', 'Request failed with status 500', 'internal_error'))
      .mockRejectedValueOnce(new ApiError(422, [{ loc: ['query', 'from'], msg: 'Input should be a valid date' }], 'Request failed with status 422'));
    renderPage();
    await waitFor(() => expect(screen.getByRole('heading', { name: /Conversations/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('radio', { name: '7d' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The latest request failed: a range may span at most 2 years. Showing the previous figures.'));
    expect(screen.getByRole('heading', { name: /Conversations/ })).toBeInTheDocument(); // the previous frame stays
    fireEvent.click(screen.getByRole('radio', { name: '90d' })); // a server error keeps its status: its detail is not for the reader
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The latest request failed (HTTP 500). Showing the previous figures.'));
    fireEvent.click(screen.getByRole('radio', { name: 'All' })); // a validation list is no sentence either
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The latest request failed (HTTP 422). Showing the previous figures.'));
  });
  it('keeps the failure strip while a retry is in flight', async () => {
    getAnalyticsDashboard
      .mockResolvedValueOnce(DASHBOARD)
      .mockRejectedValueOnce(new ApiError(422, 'to must be on or after from', 'Request failed with status 422'))
      .mockImplementationOnce(() => new Promise(() => {}));
    renderPage();
    await waitFor(() => expect(screen.getByText(/1,284 messages/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('radio', { name: '7d' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The latest request failed: to must be on or after from.'));
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(getAnalyticsDashboard).toHaveBeenCalledTimes(3); // the retry is in flight
    expect(screen.getByRole('alert')).toHaveTextContent('The latest request failed: to must be on or after from. Showing the previous figures.');
  });

  it('shows every card as failed when the very first load fails', async () => {
    getAnalyticsDashboard.mockRejectedValue(new ApiError(404, 'institution does not exist', 'Request failed with status 404'));
    renderPage();
    await waitFor(() => expect(screen.getAllByText('This card could not load.').length).toBeGreaterThan(0));
    expect(screen.getAllByText('This card could not load.')).toHaveLength(4); // every chart card
    expect(screen.getAllByText('Could not load')).toHaveLength(5); // every tile ("—" with the hint)
    // An alert's name never comes from its text, so the page's strip is found by its words: no previous figures to keep.
    expect(screen.getByRole('alert')).toHaveTextContent('The latest request failed: institution does not exist.');
    expect(screen.getAllByRole('alert')).toHaveLength(1); // the cards' errors are statuses: one alert, not five
    screen.getAllByText('This card could not load.').forEach((node) => expect(node).toHaveAttribute('role', 'status'));
  });
  it('keeps every failed card and tile while a retry is in flight, so the alerts are not announced again', async () => {
    getAnalyticsDashboard
      .mockRejectedValueOnce(unavailable())
      .mockImplementationOnce(() => new Promise(() => {}));
    renderPage();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The latest request failed (HTTP 503).'));
    const regions = () => [screen.getByRole('alert'), ...screen.getAllByText('This card could not load.')];
    const before = regions();
    expect(before).toHaveLength(5); // the strip and the four cards
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(getAnalyticsDashboard).toHaveBeenCalledTimes(2); // the retry is in flight
    const during = regions();
    expect(during).toHaveLength(before.length);
    during.forEach((node, i) => expect(node).toBe(before[i])); // the same nodes, never unmounted
    expect(screen.getAllByText('Could not load')).toHaveLength(5); // the tiles keep their hint, not skeletons
  });
  it('shows a failed scope request as a failed load and recovers on Refresh', async () => {
    let answerScope!: (s: ApiAnalyticsScope) => void;
    getAnalyticsScope
      .mockRejectedValueOnce(unavailable())
      .mockImplementationOnce(() => new Promise((res) => { answerScope = res; }));
    const { container } = renderPage('/app/analytics');
    expect(await screen.findByRole('alert')).toHaveTextContent('The latest request failed (HTTP 503).');
    expect(screen.getAllByText('This card could not load.')).toHaveLength(4);
    expect(screen.getAllByText('Could not load')).toHaveLength(5);
    expect(getAnalyticsDashboard).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(container.querySelector('.gt-analytics')).toHaveAttribute('aria-busy', 'true'); // the scope is asked again
    await act(async () => answerScope(SCOPE));
    expect(await screen.findByText(/1,284 messages/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('says the server could not be reached when the scope request gets no answer', async () => {
    getAnalyticsScope.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderPage('/app/analytics');
    expect(await screen.findByRole('alert')).toHaveTextContent('The server could not be reached.');
  });
  it('is busy while the scope loads from the sidebar link', () => {
    getAnalyticsScope.mockReturnValue(new Promise(() => {}));
    const { container } = renderPage('/app/analytics');
    expect(container.querySelector('.gt-analytics')).toHaveAttribute('aria-busy', 'true');
  });

  it('tells a refused account who the page is for', async () => {
    getAnalyticsDashboard.mockRejectedValue(new ApiError(403, 'Analytics is available to instructors and maintainers', 'Request failed with status 403'));
    renderPage();
    await waitFor(() => expect(screen.getByText('Analytics is available to instructors and maintainers.')).toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: /Conversations/ })).toBeNull();
  });
  it('adds no main landmark of its own, refused or not: the app shell has the one main', async () => {
    const inShell = () => render(<main><MemoryRouter initialEntries={[`/app/analytics?institution=${DASHBOARD.meta.institution.id}`]}><Routes><Route path="/app/analytics" element={<AnalyticsPage />} /></Routes></MemoryRouter></main>);
    inShell();
    await waitFor(() => expect(screen.getByRole('heading', { name: /Conversations/ })).toBeInTheDocument());
    expect(screen.getAllByRole('main')).toHaveLength(1);
    cleanup();
    getAnalyticsDashboard.mockRejectedValue(new ApiError(403, 'Analytics is available to instructors and maintainers', 'Request failed with status 403'));
    inShell();
    await waitFor(() => expect(screen.getByText('Analytics is available to instructors and maintainers.')).toBeInTheDocument());
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });
  it('says so when the account has no institutions at all', async () => {
    getAnalyticsScope.mockResolvedValue({ institutions: [] });
    renderPage('/app/analytics');
    await waitFor(() => expect(screen.getByText('Analytics is available to instructors and maintainers.')).toBeInTheDocument());
    expect(getAnalyticsDashboard).not.toHaveBeenCalled();
  });
  it('tells an instructor with no class yet when analytics appears, also on a link that names an institution', async () => {
    auth.canCreateClasses = true;
    getAnalyticsScope.mockResolvedValue({ institutions: [] });
    getAnalyticsDashboard.mockRejectedValue(new ApiError(403, 'Analytics is available to instructors and maintainers', 'Request failed with status 403'));
    renderPage(); // ?institution=… asks before the empty scope arrives, and that request is refused
    expect(await screen.findByText('Analytics appears once you teach a class.')).toBeInTheDocument();
    await waitFor(() => expect(getAnalyticsDashboard).toHaveBeenCalled());
    expect(screen.getByText('Analytics appears once you teach a class.')).toBeInTheDocument(); // the empty scope decides
    expect(screen.queryByText('Analytics is available to instructors and maintainers.')).toBeNull();
  });
  it('tells an instructor with no class yet when analytics appears', async () => {
    auth.canCreateClasses = true;
    getAnalyticsScope.mockResolvedValue({ institutions: [] });
    renderPage('/app/analytics');
    expect(await screen.findByText('Analytics appears once you teach a class.')).toBeInTheDocument();
    expect(screen.queryByText('Analytics is available to instructors and maintainers.')).toBeNull();
  });
});

describe('AnalyticsPage motion', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
    getAnalyticsScope.mockResolvedValue(SCOPE);
    getAnalyticsDashboard.mockResolvedValue(DASHBOARD);
  });
  afterEach(() => {
    cleanup();
    motion.restore();
    vi.useRealTimers();
  });
  const drawnIn = (selector: string) => motion.played.filter(({ el }) => el.matches('.gt-draw') && el.closest(selector)).length;
  const drawings = () => motion.played.filter(({ el }) => el.matches('.gt-draw')).length;
  const loaded = async () => { expect(await screen.findByText(/1,284 messages/)).toBeInTheDocument(); };

  it('draws every chart once: the line and the split bar whole, the others mark by mark', async () => {
    renderPage();
    await loaded();
    expect(drawnIn('.gt-line')).toBe(1);
    expect(drawnIn('.gt-split')).toBe(1);
    expect(drawnIn('.gt-stack')).toBe(DASHBOARD.scrum.by_sprint.length);
    expect(drawnIn('.gt-cols')).toBe(DASHBOARD.scrum.chars.filter((c) => c.ordinal !== null).length);
    expect(drawnIn('.gt-trend__panel')).toBe(DASHBOARD.trends.panels.length);
  });

  it('draws nothing again on a new range, a new unit, or a table and back', async () => {
    renderPage();
    await loaded();
    const before = drawings();
    const lines = () => Array.from(document.querySelectorAll('.gt-trend__svg path'), (path) => path.getAttribute('d')).join();
    const was = lines();
    getAnalyticsDashboard.mockResolvedValue({
      ...DASHBOARD,
      trends: { ...DASHBOARD.trends, panels: DASHBOARD.trends.panels.map((panel) => ({ ...panel, current: panel.current.slice(1) })) },
    });
    await userEvent.click(screen.getByRole('radio', { name: '7d' }));
    await waitFor(() => expect(lines()).not.toBe(was));
    for (const name of ['Conversations as a table', 'Board as a table', 'Trends as a table']) {
      await userEvent.click(screen.getByRole('button', { name }));
      await userEvent.click(screen.getByRole('button', { name }));
    }
    await userEvent.click(screen.getByRole('checkbox', { name: 'Compare with previous range' }));
    expect(document.querySelectorAll('.gt-line__svg, .gt-stack__row, .gt-trend__svg').length).toBeGreaterThan(2);
    expect(drawings()).toBe(before);
  });

  it('shows no sign of the minute’s poll, and one for a refresh a person asks for, once it takes a moment', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = renderPage();
    await loaded();
    getAnalyticsDashboard.mockReturnValue(new Promise(() => {}));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(getAnalyticsDashboard).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[data-state="refetching"]')).toBeNull();
    expect(container.querySelector('.gt-analytics')).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(container.querySelectorAll('[data-state="refetching"]')).toHaveLength(4);
    expect(cssRules(".gt-chart-card[data-state='refetching'] .gt-chart-card__body").concat(cssRules('.gt-chart-card[data-state=refetching] .gt-chart-card__body'))[0]
      .getPropertyValue('transition-delay')).toBe('var(--gt-dur-slow)');
  });

  it('folds the failure note in and out, with its words', async () => {
    renderPage();
    await loaded();
    getAnalyticsDashboard.mockRejectedValueOnce(new ApiError(503, null, 'Request failed with status 503'));
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    const note = await screen.findByRole('alert');
    expect(note.closest('.gt-fold')).toHaveAttribute('data-folding');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(note.closest('.gt-fold__content')).toHaveAttribute('inert'));
    expect(note).toHaveTextContent('The latest request failed (HTTP 503). Showing the previous figures.');
    await motion.finish();
    expect(note).not.toBeInTheDocument();
  });
});
