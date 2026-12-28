/** The viewer as a page shows it: its menus, filters and sections, what it reads and when, and what it says when a read fails. */
import { useState } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAssignment, ApiTeamTsrs, ApiTsrOverview } from '@/lib/api';
import { stubMotion } from '@/test/motion';
import {
  askedFor, CLASS_ID, later, MEMBERS, overviewAnswer, serveClass, stubScrolling, teamAnswer, TEAMS, TSR3, TSR4,
} from './support';

const api = vi.hoisted(() => ({
  getTeamTsrs: vi.fn(),
  getAssignmentTsrOverview: vi.fn(),
  getProjectMembers: vi.fn(),
  getClassProjects: vi.fn(),
  checkTsrTexts: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'prof' } }) }));
vi.mock('@features/messages/components/MessageButton', () => ({ MessageButton: () => null }));

import { TsrViewer } from '../TsrViewer';

interface Start {
  tsrId?: string;
  teamId?: string;
  teams?: typeof TEAMS | null;
  teamsError?: string;
  onRetryTeams?: () => void;
  active?: boolean;
  sectionTop?: (tsr: ApiAssignment, replaceTsr: (tsr: ApiAssignment) => void) => React.ReactNode;
}
const onTsr = vi.fn();

/** The viewer with an address of its own. */
function Viewer({ tsrId = '', teamId = '', teams = TEAMS, ...rest }: Start) {
  const [at, setAt] = useState({ tsrId, teamId });
  return (
    <MemoryRouter>
      <TsrViewer
        classId={CLASS_ID}
        teams={teams}
        {...at}
        onTeam={(team) => setAt({ ...at, teamId: team })}
        onTsr={(tsr, team, title) => {
          onTsr(tsr, team, title);
          setAt({ tsrId: tsr, teamId: team });
        }}
        {...rest}
      />
    </MemoryRouter>
  );
}

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
async function show(start: Start = {}) {
  const user = userEvent.setup();
  const view = render(<Viewer {...start} />);
  await settle();
  return { user, ...view };
}

const menu = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}: `) });
const options = () => screen.getAllByRole('option').map((o) => o.textContent);
const chip = (name: RegExp) => within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name });
const header = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title} Due`) });
const isOpen = (title: string) => header(title).getAttribute('aria-expanded') === 'true';
const teamTitle = () => screen.getByRole('heading', { level: 2 }).textContent;
const raw = () => screen.getByRole('radio', { name: 'Raw responses' });
const previous = () => screen.getByRole('button', { name: 'Previous team' });
const next = () => screen.getByRole('button', { name: 'Next team' });
const graphs = () => screen.queryAllByRole('group', { name: 'Who gave feedback to whom' });

beforeEach(() => {
  vi.resetAllMocks();
  stubScrolling();
  serveClass(api);
});

describe('all TSRs of a team', () => {
  it('starts with the first team, its newest answered TSR open, and reads nobody else’s', async () => {
    await show();
    expect(teamTitle()).toBe('Atlas');
    expect(header('TSR 4')).toHaveTextContent('TSR 4 Due Dec 2 5 of 5 submitted 16 shared answers');
    expect(header('TSR 3')).toHaveTextContent('TSR 3 Due Nov 13 4 of 5 submitted Missing: Eli Tanaka');
    expect([isOpen('TSR 4'), isOpen('TSR 3')]).toEqual([true, false]);
    expect(graphs()).toHaveLength(1);

    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);
    expect(askedFor(api.getProjectMembers)).toEqual(['atlas']);
    expect(api.getAssignmentTsrOverview).not.toHaveBeenCalled();
    expect(api.checkTsrTexts).not.toHaveBeenCalled();
  });

  it('opens the newest one the team answered, not one nobody has', async () => {
    await show({ teamId: 'birch' });
    expect(header('TSR 4')).toHaveTextContent(/^TSR 4 Due Dec 2 0 of 5 submitted$/);
    expect([isOpen('TSR 4'), isOpen('TSR 3')]).toEqual([false, true]);
  });

  it('keeps what is open from team to team, and says when nobody submitted', async () => {
    const { user } = await show();
    await user.click(next());
    await settle();
    expect(teamTitle()).toBe('Birch');
    expect([isOpen('TSR 4'), isOpen('TSR 3')]).toEqual([true, false]);
    expect(screen.getByText('No submissions for this team yet.')).toBeInTheDocument();
  });

  it('opens and closes each from its header, or all at once', async () => {
    const { user } = await show();
    await user.click(header('TSR 3'));
    expect(graphs()).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Close all' }));
    expect(graphs()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Open all' }));
    expect(graphs()).toHaveLength(2);
    await user.click(header('TSR 4'));
    expect([isOpen('TSR 4'), isOpen('TSR 3')]).toEqual([false, true]);
  });

  it('steps from team to team, stopping at the ends, and asks for each once', async () => {
    const { user } = await show();
    expect(previous()).toBeDisabled();
    await user.click(next());
    await user.click(next());
    await settle();
    expect(teamTitle()).toBe('Cedar');
    expect(next()).toBeDisabled();
    await user.click(previous());
    await user.click(previous());
    await settle();
    expect(teamTitle()).toBe('Atlas');
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas', 'birch', 'cedar']);
    expect(askedFor(api.getProjectMembers)).toEqual(['atlas', 'birch', 'cedar']);
  });

  it('each TSR keeps its own question', async () => {
    const { user } = await show();
    await user.click(header('TSR 3'));
    const asked = (title: string) => within(screen.getByRole('radiogroup', { name: `Question, ${title}` }));
    await user.click(asked('TSR 4').getByRole('radio', { name: /^To improve/ }));
    expect(asked('TSR 4').getByRole('radio', { name: /^To improve/ })).toBeChecked();
    expect(asked('TSR 3').getByRole('radio', { name: 'Went well' })).toBeChecked();
  });

  it('without any TSR says so', async () => {
    api.getTeamTsrs.mockResolvedValue({ tsrs: [], text_checks: false });
    await show();
    expect(screen.getByText('No TSR has opened yet.')).toBeInTheDocument();
  });

  it('without any team says so', async () => {
    await show({ teams: [] });
    expect(screen.getByText('No projects in this class yet.')).toBeInTheDocument();
    expect(api.getTeamTsrs).not.toHaveBeenCalled();
  });

});

describe('its moves', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());
  const drawing = () => document.querySelectorAll('.tsr-line__ink').length > 0;
  const sectionOf = (title: string) => header(title).closest('section')!;
  const body = (title: string) => sectionOf(title).querySelector('.gt-fold__content');

  it('draws the lines in on the first view only', async () => {
    const { user } = await show();
    expect(drawing()).toBe(true);
    await user.click(raw());
    await user.click(screen.getByRole('radio', { name: 'Graph' }));
    expect(drawing()).toBe(false);
    await user.click(next());
    await settle();
    await user.click(header('TSR 3'));
    await motion.finish();
    expect(graphs()).toHaveLength(1);
    expect(drawing()).toBe(false);
  });

  it('the TSRs arrive with the first answer, and with no other', async () => {
    const { user } = await show();
    expect(motion.played.map(({ el }) => el)).toEqual([sectionOf('TSR 4'), sectionOf('TSR 3')]);
    await motion.finish();
    await user.click(next());
    await settle();
    await user.click(chip(/^Shared text/));
    await user.click(raw());
    await user.click(menu('TSR'));
    await user.click(screen.getByRole('option', { name: /^TSR 3/ }));
    await settle();
    expect(motion.played).toHaveLength(2);
  });

  it('nor when a retry brings the first ones', async () => {
    const read = later<ApiTeamTsrs>();
    api.getTeamTsrs.mockRejectedValueOnce(new Error('Down')).mockReturnValueOnce(read.promise);
    const { user } = await show();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => read.answer(teamAnswer('atlas')));
    expect(header('TSR 4')).toBeInTheDocument();
    expect(motion.played).toEqual([]);
  });

  it('the TSR of a link arrives too when its answer is in before the teams are', async () => {
    const { rerender } = await show({ tsrId: 't4', teamId: 'atlas', teams: null });
    expect(motion.played).toEqual([]);
    rerender(<Viewer tsrId="t4" teamId="atlas" />);
    await settle();
    expect(motion.played).toHaveLength(1);
  });

  it('choosing one TSR in the menu, and all of them again, folds nothing', async () => {
    const { user } = await show();
    await motion.finish();
    const choose = async (name: RegExp) => {
      await user.click(menu('TSR'));
      await user.click(screen.getByRole('option', { name }));
      await settle();
    };
    await choose(/^TSR 3/);
    expect(graphs()).toHaveLength(1);
    expect(document.querySelector('.tsr-section [data-folding], .tsr-section .gt-fold--shut')).toBeNull();
    await choose(/^All TSRs/);
    expect([isOpen('TSR 4'), isOpen('TSR 3')]).toEqual([true, false]);
    expect(document.querySelector('.tsr-section [data-folding], .tsr-section .gt-fold--shut')).toBeNull();
  });

  it('a TSR folds shut with what it held, inert, and folds open again', async () => {
    const { user } = await show();
    await motion.finish();
    await user.click(header('TSR 4'));
    expect(isOpen('TSR 4')).toBe(false);
    expect(body('TSR 4')).toHaveAttribute('inert');
    expect(body('TSR 4')!.querySelectorAll('.tsr-line')).toHaveLength(25);
    await motion.finish();
    expect(body('TSR 4')).toBeNull();
    await user.click(header('TSR 4'));
    expect(sectionOf('TSR 4').querySelector('.gt-fold')).toHaveAttribute('data-folding');
    expect(graphs()).toHaveLength(1);
  });

  it('the one open from the start does not fold', async () => {
    await show();
    expect(sectionOf('TSR 4').querySelector('.gt-fold')).not.toHaveAttribute('data-folding');
  });

  it('closed from a header stuck to the top, its top goes there at once; from one in its place, nothing scrolls', async () => {
    const { user } = await show();
    const section = sectionOf('TSR 4');
    section.scrollIntoView = vi.fn();
    section.style.scrollMarginTop = '80px';
    const place = vi.spyOn(section, 'getBoundingClientRect');
    place.mockReturnValue({ top: 200 } as DOMRect);
    await user.click(header('TSR 4'));
    await user.click(header('TSR 4'));
    expect(section.scrollIntoView).not.toHaveBeenCalled();
    place.mockReturnValue({ top: -300 } as DOMRect);
    await user.click(header('TSR 4'));
    expect(section.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'start' });
  });

  it('the Member menu and its switch fade as they leave, with their last words', async () => {
    const { user } = await show();
    await user.click(raw());
    await user.click(menu('Member'));
    await user.click(screen.getByRole('option', { name: 'Eli Tanaka' }));
    await motion.finish();
    await user.click(next());
    const leaving = () => Array.from(document.querySelectorAll('.tsrv-joining--leaving'));
    expect(leaving().map((el) => el.textContent)).toEqual(['About EliFrom Eli']);
    expect(leaving()[0]).toHaveAttribute('inert');
    await motion.finish();
    expect(leaving()).toEqual([]);
    await user.click(screen.getByRole('radio', { name: 'Graph' }));
    expect(leaving().map((el) => el.textContent)).toEqual(['MemberAll members']);
    await motion.finish();
    expect(screen.queryByRole('button', { name: /^Member: / })).not.toBeInTheDocument();
  });
});

describe('the Team menu', () => {
  it('lists the teams at once, and counts their shared texts when every overview is in', async () => {
    const reads = new Map(['t3', 't4'].map((id) => [id, later<ApiTsrOverview>()]));
    api.getAssignmentTsrOverview.mockImplementation((id: string) => reads.get(id)!.promise);
    const { user } = await show();
    await user.click(menu('Team'));
    expect(askedFor(api.getAssignmentTsrOverview)).toEqual(['t3', 't4']);
    expect(screen.getByRole('status')).toHaveTextContent('Comparing answers…');
    expect(options()).toEqual(['Atlas 5 members', 'Birch 5 members', 'Cedar 5 members']);

    await act(async () => reads.get('t4')!.answer(overviewAnswer('t4')));
    expect(options()).toEqual(['Atlas 5 members', 'Birch 5 members', 'Cedar 5 members']);
    await act(async () => reads.get('t3')!.answer(overviewAnswer('t3')));
    expect(options()).toEqual(['Atlas 5 members · 16 shared', 'Birch 5 members · 16 shared', 'Cedar 5 members']);
    expect(screen.queryByText('Comparing answers…')).not.toBeInTheDocument();

    await user.keyboard('{Escape}');
    await user.click(menu('Team'));
    expect(api.getAssignmentTsrOverview).toHaveBeenCalledTimes(2);
  });

  it('says when a team couldn’t be compared, and tries only what failed again', async () => {
    api.getAssignmentTsrOverview.mockImplementation((id: string) =>
      id === 't3' ? Promise.reject(new Error('Down')) : Promise.resolve(overviewAnswer(id)));
    const { user } = await show();
    await user.click(menu('Team'));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent("Some teams couldn't be compared.");
    expect(options()).toEqual(['Atlas 5 members', 'Birch 5 members', 'Cedar 5 members']);
    // The page itself is as it was.
    expect(graphs()).toHaveLength(1);

    api.getAssignmentTsrOverview.mockImplementation((id: string) => Promise.resolve(overviewAnswer(id)));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(askedFor(api.getAssignmentTsrOverview)).toEqual(['t3', 't3', 't4']);
    expect(options()[1]).toBe('Birch 5 members · 16 shared');
  });

  it('"With shared text" lists only those teams, and the arrows skip the others', async () => {
    const { user } = await show();
    await user.click(next());
    await user.click(menu('Team'));
    await settle();
    await user.click(screen.getByRole('button', { name: 'With shared text' }));
    expect(options()).toEqual(['Atlas 5 members · 16 shared', 'Birch 5 members · 16 shared']);
    expect(screen.getByText('Team · with shared text')).toBeInTheDocument();
    expect(next()).toBeDisabled();
    expect(previous()).toBeEnabled();
  });

  it('says when no team has any', async () => {
    const { user } = await show({ teams: [TEAMS[2]] });
    await user.click(menu('Team'));
    await settle();
    await user.click(screen.getByRole('button', { name: 'With shared text' }));
    expect(screen.getByText('No team has shared text.')).toBeInTheDocument();
    expect(teamTitle()).toBe('Cedar');
  });
});

describe('one TSR', () => {
  it('reads its overview, then the team’s other TSRs for the menu', async () => {
    const overview = later<ApiTsrOverview>();
    api.getAssignmentTsrOverview.mockReturnValue(overview.promise);
    const { user } = await show({ tsrId: 't4', teamId: 'atlas' });
    expect(askedFor(api.getAssignmentTsrOverview)).toEqual(['t4']);
    expect(api.getTeamTsrs).not.toHaveBeenCalled();
    await act(async () => overview.answer(overviewAnswer('t4')));
    await settle();
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);

    // Its section is always open: no button in its header.
    expect(screen.getByRole('heading', { level: 3, name: /^TSR 4 Due Dec 2/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^TSR 4 Due/ })).not.toBeInTheDocument();
    expect(graphs()).toHaveLength(1);
    await user.click(menu('TSR'));
    expect(options()).toEqual(['All TSRs 2 so far', 'TSR 4 Due Dec 2 · 16 shared', 'TSR 3 Due Nov 13']);
  });

  it('counts its texts in the Team menu without another read', async () => {
    const { user } = await show({ tsrId: 't4', teamId: 'atlas' });
    await user.click(menu('Team'));
    expect(options()).toEqual(['Atlas 5 submitted · 16 shared', 'Birch 0 submitted', 'Cedar 4 submitted']);
    expect(askedFor(api.getAssignmentTsrOverview)).toEqual(['t4']);
  });

  it('starts with the first team that answered it', async () => {
    api.getAssignmentTsrOverview.mockImplementation((id: string) => {
      const answer = overviewAnswer(id);
      return Promise.resolve({ ...answer, entries: answer.entries.filter((e) => e.project_id === 'cedar') });
    });
    await show({ tsrId: 't4' });
    expect(teamTitle()).toBe('Cedar');
    expect(askedFor(api.getTeamTsrs)).toEqual(['cedar']);
  });

  it('shows the server’s message when it can’t be read, and tries again', async () => {
    api.getAssignmentTsrOverview.mockRejectedValueOnce(new Error('Assignment not found'));
    api.getTeamTsrs.mockResolvedValue({ tsrs: [], text_checks: false });
    const { user } = await show({ tsrId: 't4', teamId: 'atlas' });
    expect(screen.getByRole('alert')).toHaveTextContent('Assignment not found');
    expect(menu('TSR')).toHaveAccessibleName('TSR: Not loaded');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(graphs()).toHaveLength(1);
  });

  it('changes TSR with the team and the title', async () => {
    const { user } = await show();
    await user.click(menu('TSR'));
    await user.click(screen.getByRole('option', { name: 'TSR 3 Due Nov 13' }));
    expect(onTsr).toHaveBeenCalledWith('t3', 'atlas', 'TSR 3');
    await user.click(menu('TSR'));
    await user.click(screen.getByRole('option', { name: /^All TSRs/ }));
    expect(onTsr).toHaveBeenLastCalledWith('', 'atlas', undefined);
  });
});

describe('failed and pending reads', () => {
  it('a team’s: the server’s message, a way to try again, and the other teams still there', async () => {
    api.getTeamTsrs.mockImplementation((id: string) =>
      id === 'atlas' ? Promise.reject(new Error('Too many requests')) : Promise.resolve(teamAnswer(id)));
    const { user } = await show();
    expect(screen.getByRole('alert')).toHaveTextContent('Too many requests');
    await user.click(next());
    await settle();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(previous());
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas', 'birch']);

    api.getTeamTsrs.mockImplementation((id: string) => Promise.resolve(teamAnswer(id)));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas', 'atlas', 'birch']);
    expect(header('TSR 4')).toBeInTheDocument();
  });

  it('the teams’: the message, and nothing else is asked', async () => {
    const onRetryTeams = vi.fn();
    const { user } = await show({ teams: null, teamsError: 'Failed to load teams', onRetryTeams });
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load teams');
    expect(menu('Team')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetryTeams).toHaveBeenCalledTimes(1);
    expect(api.getTeamTsrs).not.toHaveBeenCalled();
  });

  it('the member list’s: no contact cards, and no error', async () => {
    api.getProjectMembers.mockRejectedValue(new Error('Down'));
    await show();
    expect(graphs()).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('while it loads, the page says it is busy', async () => {
    api.getTeamTsrs.mockReturnValue(new Promise(() => {}));
    await show();
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(teamTitle()).toBe('Atlas');
  });

  it('nothing is asked while another tab hides it', async () => {
    const { rerender } = await show({ active: false });
    for (const read of [api.getTeamTsrs, api.getProjectMembers, api.getAssignmentTsrOverview]) expect(read).not.toHaveBeenCalled();
    rerender(<Viewer active />);
    await settle();
    expect(askedFor(api.getTeamTsrs)).toEqual(['atlas']);
  });
});

describe('the filters', () => {
  it('count both questions of every TSR on the page', async () => {
    await show();
    expect(chip(/^Shared text/)).toHaveTextContent('Shared text 16');
    expect(chip(/^Reworded/)).toHaveTextContent('Reworded 1');
    // 50 texts in TSR 4 and 40 in TSR 3.
    expect(chip(/^Own words/)).toHaveTextContent('Own words or too short 73');
  });

  it('open the TSRs that have some, and say so where there is nothing', async () => {
    const { user } = await show();
    await user.click(header('TSR 3'));
    await user.click(header('TSR 4'));
    await user.click(chip(/^Shared text/));
    expect([isOpen('TSR 4'), isOpen('TSR 3')]).toEqual([true, true]);
    expect(screen.getByText('No shared text in this TSR.')).toBeInTheDocument();
    expect(within(graphs()[0]).getAllByRole('button')).toHaveLength(10);

    await user.click(chip(/^Reworded/));
    expect(screen.getByText('No shared or reworded text in this TSR.')).toBeInTheDocument();
    await user.click(chip(/^Shared text/));
    expect(screen.getByText('No reworded text in this TSR.')).toBeInTheDocument();
  });
});

describe('the raw responses', () => {
  const table = () => screen.getByRole('table');
  const rowOf = (from: string, about: string) =>
    within(table()).getAllByRole('row').find((r) => {
      const [a, b] = within(r).queryAllByRole('cell');
      return a?.textContent === from && b?.textContent === about;
    })!;

  it('have no notes until a filter is pressed, and then on what matches', async () => {
    const { user } = await show();
    await user.click(raw());
    expect(within(table()).getAllByRole('row')).toHaveLength(26);
    expect(table()).not.toHaveTextContent(/Shared with|Same text|close to/);

    await user.click(chip(/^Shared text/));
    expect(rowOf('Ben Okafor', 'Ana Ruiz')).toHaveTextContent('Shared with Ana, Cai and Dee');
    expect(rowOf('Eli Tanaka', 'Ben Okafor')).toHaveTextContent('Same text about Cai and Dee');
    expect(rowOf('Ben Okafor', 'Ben Okafor')).toBeUndefined();
    await user.click(chip(/^Shared text/));
    await user.click(chip(/^Reworded/));
    expect(within(table()).getAllByRole('row')).toHaveLength(2);
    expect(rowOf('Dee Marsh', 'Cai Lindqvist')).toHaveTextContent("Reworded, close to Ana's answer");
  });

  it('of one member open every TSR, in either direction, and go with the team', async () => {
    const { user } = await show();
    await user.click(raw());
    await user.click(menu('Member'));
    expect(options()).toEqual(['All members', 'Ana Ruiz', 'Ben Okafor', 'Cai Lindqvist', 'Dee Marsh', 'Eli Tanaka']);
    await user.click(screen.getByRole('option', { name: 'Eli Tanaka' }));
    expect(teamTitle()).toBe('What teammates said about Eli Tanaka');
    expect([isOpen('TSR 4'), isOpen('TSR 3')]).toEqual([true, true]);
    expect(screen.getAllByRole('table')).toHaveLength(2);

    await user.click(screen.getByRole('radio', { name: 'From Eli' }));
    expect(teamTitle()).toBe('What Eli Tanaka said about teammates');
    expect(screen.getByText('Nothing from Eli Tanaka in this TSR.')).toBeInTheDocument();

    await user.click(next());
    await settle();
    expect(teamTitle()).toBe('Birch');
    expect(menu('Member')).toHaveAccessibleName('Member: All members');
    expect(raw()).toBeChecked();
  });

  it('carry the ⓘ beside the filters', async () => {
    const { user } = await show();
    await user.click(raw());
    await user.click(screen.getByRole('button', { name: 'How shared text is found' }));
    expect(screen.getByRole('dialog', { name: 'How shared text is found' })).toHaveTextContent('GrepThink compares the words.');
  });
});

describe('with the check on', () => {
  const PAIR = { a: 't3/b-ana-ben', b: 't3/b-cai-ben' };
  const asked = () => api.checkTsrTexts.mock.calls.map(([tsr, question]) => `${tsr} ${question}`).sort();
  beforeEach(() => serveClass(api, true));

  it('a graph asks for its chosen question once it is open', async () => {
    api.checkTsrTexts.mockImplementation((tsr: string) =>
      Promise.resolve({ checks: tsr === 't3' ? [{ ...PAIR, same_text: 0.9 }] : [] }));
    const { user } = await show();
    // The words settle every pair of TSR 4 themselves.
    expect(asked()).toEqual([]);
    expect(chip(/^Reworded/)).toHaveTextContent('Reworded 1');
    await user.click(header('TSR 3'));
    await settle();
    expect(asked()).toEqual(['t3 went_well']);
    expect(screen.getByRole('button', { name: /^Ana Ruiz about Ben Okafor, \d+%, reworded$/ })).toBeInTheDocument();
    expect(chip(/^Reworded/)).toHaveTextContent('Reworded 3');
    // Shared counts never move.
    expect(chip(/^Shared text/)).toHaveTextContent('Shared text 16');
  });

  it('the raw responses ask once a filter is pressed', async () => {
    const { user } = await show();
    api.checkTsrTexts.mockClear();
    await user.click(raw());
    await user.click(header('TSR 3'));
    expect(asked()).toEqual([]);
    await user.click(chip(/^Reworded/));
    expect(asked()).toEqual(['t3 went_well']);
  });

  it('a failure leaves the words’ labels and shows no error', async () => {
    api.checkTsrTexts.mockRejectedValue(new Error('500'));
    const { user } = await show();
    await waitFor(() => expect(graphs()).toHaveLength(1));
    await user.click(header('TSR 3'));
    await settle();
    expect(asked()).toEqual(['t3 went_well']);
    expect(chip(/^Reworded/)).toHaveTextContent('Reworded 1');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

it('a page can start each open TSR with a line of its own, and change the TSR’s row', async () => {
  const sectionTop = (tsr: ApiAssignment, replaceTsr: (tsr: ApiAssignment) => void) => (
    <button type="button" onClick={() => replaceTsr({ ...tsr, due_at: null })}>{`${tsr.Title} ${tsr.due_at}`}</button>
  );
  const { user } = await show({ sectionTop });
  await user.click(screen.getByRole('button', { name: `TSR 4 ${TSR4.due_at}` }));
  expect(screen.getByRole('button', { name: 'TSR 4 null' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: `TSR 3 ${TSR3.due_at}` })).not.toBeInTheDocument();
});

it('a contact card shows for a member of the team shown', async () => {
  const { user } = await show();
  await user.hover(screen.getByRole('button', { name: /^Cai Lindqvist, receives/ }));
  expect(await screen.findByRole('dialog', { name: 'Contact Cai Lindqvist' })).toHaveTextContent('Member');
  expect(MEMBERS.map((m) => m.user_id)).toContain('cai');
});
