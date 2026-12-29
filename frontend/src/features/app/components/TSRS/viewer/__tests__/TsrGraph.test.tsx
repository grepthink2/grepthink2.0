/** The graph with its section: names and lines by what they are called, picking, pointing, the contact card, the ⓘ. */
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import { stubResizeObserver } from '@features/analytics/test/resizeObserver';
import { toProjectMember } from '@features/app/components/Project/projectMembers';
import { labelsOf, type Kind, type PartChecks, type Question, type TsrPart } from '../model';
import { drawGraph } from '../geometry';
import { TsrGraph } from '../TsrGraph';
import { MEMBERS, partFrom, partOf, TEAM_A, TEAM_B } from './support';

vi.mock('@features/messages/components/MessageButton', () => ({
  MessageButton: ({ toUserName }: { toUserName?: string | null }) => <button type="button">{`Message ${toUserName}`}</button>,
}));

const PART = partOf(TEAM_A);
const members = new Map(MEMBERS.map((m) => [m.user_id, toProjectMember(m)]));

interface Options {
  part?: TsrPart;
  show?: Kind[];
  checks?: PartChecks;
  checked?: boolean;
  waiting?: boolean;
  animate?: boolean;
}
const onDrawn = vi.fn();

function Graph({ part = PART, show = [], checks, checked = false, waiting = false, animate = false }: Options) {
  const [question, setQuestion] = useState<Question>('went_well');
  return (
    <MemoryRouter>
      <TsrGraph
        part={part}
        title="TSR 4"
        question={question}
        onQuestion={setQuestion}
        show={show}
        checks={checks}
        checked={checked}
        waiting={waiting}
        members={members}
        currentUserId="prof"
        animate={animate}
        onDrawn={onDrawn}
      />
      <p>Elsewhere</p>
    </MemoryRouter>
  );
}

const drawing = () => screen.getByRole('group', { name: 'Who gave feedback to whom' });
const lineButtons = () => within(drawing()).getAllByRole('button');
const line = (name: RegExp) => within(drawing()).getByRole('button', { name });
const person = (name: string) => screen.getByRole('button', { name });
const DEE = 'Dee Marsh, receives, 1 of 5 shared';
const section = () => screen.getByRole('list');
const title = () => screen.getByRole('heading', { level: 4 });
const shownTexts = () => within(section()).getAllByRole('listitem');
/** Lines that are faded, by how many. */
const faded = () => document.querySelectorAll('.tsr-line--dim').length;

beforeEach(() => vi.clearAllMocks());

describe('what the graph says', () => {
  it('has a button for each person on each side, and for each line', () => {
    render(<Graph />);
    expect(person('Ana Ruiz, gives, 2 of 5 shared')).toHaveTextContent('Ana2 of 5 shared');
    expect(person('Ana Ruiz, receives, 4 of 5 shared')).toBeInTheDocument();
    expect(lineButtons()).toHaveLength(25);
    expect(line(/^Ben Okafor about Ana Ruiz, 30%, shared text$/)).toBeInTheDocument();
    expect(line(/^Dee Marsh about Cai Lindqvist, 20%, reworded$/)).toBeInTheDocument();
    expect(line(/^Ben Okafor's self-review, \d+%, own words$/)).toBeInTheDocument();
    expect(line(/^Ana Ruiz about Eli Tanaka, \d+%, too short to compare$/)).toBeInTheDocument();
    expect(screen.getByText('Gives feedback')).toBeInTheDocument();
    expect(screen.getByText('Receives feedback')).toBeInTheDocument();
  });

  it('says why someone has no line on a side', () => {
    const team = ['Ana', 'Ben', 'Cai', 'Dee'].map((name) => ({ id: name, name }));
    render(<Graph part={partFrom(team, [['Ana', 'Ben', ''], ['Ana', 'Dee', '']], [team[2]])} />);
    expect(person("Cai, gives, didn't submit")).toHaveTextContent("CaiDidn't submit");
    expect(person('Dee, gives, no TSR')).toHaveTextContent('DeeNo TSR');
    expect(person('Cai, receives, no feedback')).toHaveTextContent('CaiNo feedback');
  });

  it('says less on a phone', () => {
    const { report } = stubResizeObserver();
    try {
      render(<Graph />);
      report(601);
      expect(screen.getByText('Gives feedback')).toBeInTheDocument();
      report(600);
      expect(screen.getByText('Gives')).toBeInTheDocument();
      expect(screen.getByText('Receives')).toBeInTheDocument();
      // The names keep the counts for a screen reader.
      expect(person('Ana Ruiz, gives, 2 of 5 shared')).toHaveTextContent(/^Ana$/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hides what doesn’t pass the filter', () => {
    render(<Graph show={['reworded']} />);
    expect(lineButtons()).toHaveLength(1);
    expect(title()).toHaveTextContent('Shared text');
    expect(shownTexts()).toHaveLength(1);
    expect(shownTexts()[0]).toHaveTextContent('Dee Marsh about Cai Lindqvist, reworded');
  });

  it('shows the names and no lines while the check’s answers are awaited', () => {
    render(<Graph waiting animate />);
    expect(person(DEE)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Who gave feedback to whom' })).not.toBeInTheDocument();
  });
});

describe('the lines draw themselves in', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());
  const held = () => document.querySelector('.tsr-graph__columns--held') !== null;
  const turn = () => act(async () => {});

  it('once, and not before they are there', async () => {
    const { rerender } = render(<Graph animate waiting />);
    await motion.finish();
    expect(onDrawn).not.toHaveBeenCalled();
    rerender(<Graph animate />);
    await turn();
    expect(document.querySelectorAll('.tsr-line__ink')).toHaveLength(25);
    expect(held()).toBe(false);
    expect(onDrawn).not.toHaveBeenCalled();
    await motion.finish();
    expect(onDrawn).toHaveBeenCalledTimes(1);
  });

  it('once the card they are in has arrived, out of sight until then', async () => {
    render(<section className="tsr-section"><Graph animate /></section>);
    await turn();
    expect(held()).toBe(true);
    expect(cssRules('.tsr-graph__columns--held .tsr-line__ink')[0].getPropertyValue('animation-play-state')).toBe('paused');
    await motion.finish();
    expect(held()).toBe(false);
    expect(onDrawn).not.toHaveBeenCalled();
    await motion.finish();
    expect(onDrawn).toHaveBeenCalledTimes(1);
  });

  it('or are drawn at once when there are none, with the names there', async () => {
    const team = [{ id: 'ana', name: 'Ana' }, { id: 'ben', name: 'Ben' }];
    render(<Graph animate part={partFrom(team, [], team)} />);
    expect(person("Ana, gives, didn't submit")).toBeInTheDocument();
    await turn();
    expect(onDrawn).toHaveBeenCalledTimes(1);
  });

  it('stop when the check’s answers change the labels, and nothing starts over', async () => {
    const { rerender } = render(<Graph animate />);
    await turn();
    const no = new Map(['ana', 'ben', 'cai'].map((id) => [`t4/a-${id}-cai|t4/a-dee-cai`, 0.1]));
    rerender(<Graph animate checks={{ went_well: no }} />);
    expect(lineButtons()).toHaveLength(25);
    expect(document.querySelectorAll('.tsr-line__ink')).toHaveLength(0);
    expect(document.querySelector('.tsr-graph__columns--drawing')).toBeNull();
  });

  it('not without being asked to', async () => {
    render(<Graph />);
    expect(document.querySelectorAll('.tsr-line__ink')).toHaveLength(0);
    await motion.finish();
    expect(onDrawn).not.toHaveBeenCalled();
  });

  it('fade in together, and do not draw, when they come back from a wait', async () => {
    const { rerender } = render(<Graph />);
    expect(drawing()).not.toHaveClass('tsr-graph__drawing--fades');
    rerender(<Graph waiting />);
    rerender(<Graph />);
    expect(drawing()).toHaveClass('tsr-graph__drawing--fades');
    expect(document.querySelectorAll('.tsr-line__ink')).toHaveLength(0);
  });

  it('do not fade after they have drawn, though they waited before that', async () => {
    const { rerender } = render(<Graph animate waiting />);
    rerender(<Graph animate />);
    await turn();
    rerender(<Graph />);
    expect(drawing()).not.toHaveClass('tsr-graph__drawing--fades');
  });

  it('keep the filter’s fade under reduced motion', () => {
    render(<Graph />);
    const [rule] = cssRules('.tsr-line', 'prefers-reduced-motion');
    expect(rule.getPropertyValue('transition-duration')).toBe('var(--gt-dur-fast)');
    expect(rule.getPropertyPriority('transition-duration')).toBe('important');
  });
});

describe('the Shared text section', () => {
  it('lists each group, the largest first, then the reworded answers', () => {
    render(<Graph />);
    expect(title()).toHaveTextContent(/^Shared text$/);
    expect(screen.getByText(/^10 answers use mostly the same words, and 1 is reworded\. Select a line/)).toBeInTheDocument();
    expect(shownTexts().map((item) => item.querySelector('p')!.textContent)).toEqual([
      'Ana, Ben, Cai and Dee share text about Ana',
      'Ana, Ben and Cai share text about Cai',
      'Eli used the same text about Ben, Cai and Dee',
      'Dee Marsh about Cai Lindqvist, reworded',
    ]);
  });

  it('gives each entry one number, and none once the note has it', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    const numbers = () => shownTexts().map((item) => item.querySelector('.tsr-shared__match')?.textContent ?? null);
    expect(numbers()).toEqual([
      expect.stringMatching(/^(\d+–)?\d+% match$/), expect.stringMatching(/^(\d+–)?\d+% match$/),
      expect.stringMatching(/^(\d+–)?\d+% match$/), '90% match',
    ]);
    await user.click(screen.getByRole('button', { name: 'Compare the 2 texts' }));
    expect(screen.getByText("90% of the shorter text matches Ana Ruiz's answer")).toBeInTheDocument();
    expect(new Set(numbers())).toEqual(new Set([null]));
  });

  it('is a warning only when it reports something', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    const warns = () => section().closest('.tsr-shared--warning') !== null;
    expect(warns()).toBe(true);
    await user.click(person(DEE));
    expect(warns()).toBe(false);
    await user.keyboard('{Escape}');
    line(/^Ben Okafor's self-review/).focus();
    await user.keyboard('{Enter}');
    expect(warns()).toBe(false);
    line(/^Dee Marsh about Cai/).focus();
    await user.keyboard('{Enter}');
    expect(warns()).toBe(true);
  });

  it('shows a group in full from its button, whose focus goes to the heading', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Compare the 4 texts' }));
    expect(title()).toHaveTextContent("Ana Ruiz's self-review");
    expect(title()).toHaveFocus();
    expect(screen.getByText(/^Shares its text with 3 other answers, closest match \d+%$/)).toBeInTheDocument();
    expect(shownTexts()).toHaveLength(4);
    expect(shownTexts()[0]).toHaveTextContent("Ana Ruiz's self-review 25%");

    await user.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(title()).toHaveTextContent(/^Shared text$/);
    expect(title()).toHaveFocus();
    expect(faded()).toBe(0);
  });

  it('shows a person’s answers, each marked with what it is, and links to their page', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.click(person('Cai Lindqvist, receives, 4 of 5 shared'));
    expect(title()).toHaveTextContent('Feedback about Cai Lindqvist');
    expect(within(title()).getByRole('link', { name: 'Cai Lindqvist' })).toHaveAttribute('href', '/app/people/cai');
    expect(screen.getByText('5 answers, 4 with shared text')).toBeInTheDocument();
    const marks = shownTexts().map((item) => item.querySelector('em')?.textContent ?? null);
    expect(marks.sort()).toEqual(['Reworded', 'Shared text', 'Shared text', 'Shared text', 'Shared text']);
  });

  it('says it in a polite live region', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    const region = title().closest('[aria-live="polite"]')!;
    expect(region).toHaveTextContent('10 answers use mostly the same words');
    await user.click(person(DEE));
    expect(region).toHaveTextContent('Feedback about Dee Marsh');
    expect(region).not.toContainElement(section());
  });
});

describe('picking', () => {
  it('a person, and again to let go', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.click(person(DEE));
    expect(person(DEE)).toHaveAttribute('aria-pressed', 'true');
    expect(faded()).toBe(20);
    await user.click(person(DEE));
    await user.unhover(person(DEE));
    expect(person(DEE)).toHaveAttribute('aria-pressed', 'false');
    expect(faded()).toBe(0);
  });

  it('a line from the keyboard, with its tooltip on focus, and Esc to let go', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    // The last name of the left column is the stop before the lines.
    person('Eli Tanaka, gives, 3 of 5 shared').focus();
    await user.tab();
    const first = lineButtons()[0];
    expect(first).toHaveFocus();
    expect(first).toHaveAccessibleName(/^Ana Ruiz's self-review, 25%, shared text$/);
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent("Ana Ruiz's self-review25% contributionWent well");
    expect(tip).toHaveTextContent('Shares its text with 3 other answers');
    expect(first).toHaveAttribute('aria-describedby', tip.id);
    expect(faded()).toBe(21);

    await user.keyboard(' ');
    expect(title()).toHaveTextContent("Ana Ruiz's self-review");
    await user.keyboard('{Escape}');
    expect(title()).toHaveTextContent(/^Shared text$/);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('goes with the question', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.click(person(DEE));
    const question = screen.getByRole('radiogroup', { name: 'Question, TSR 4' });
    await user.click(within(question).getByRole('radio', { name: 'To improve 6 shared' }));
    expect(title()).toHaveTextContent(/^Shared text$/);
    expect(screen.getByText(/^6 answers use mostly the same words\./)).toBeInTheDocument();
    expect(person('Dee Marsh, receives, 2 of 5 shared')).toHaveAttribute('aria-pressed', 'false');
  });

  it('a line goes with a filter that hides it, a person doesn’t', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Compare the 4 texts' }));
    rerender(<Graph show={['shared']} />);
    expect(title()).toHaveTextContent("Ana Ruiz's self-review");
    rerender(<Graph show={['rest']} />);
    expect(title()).toHaveTextContent('Own words or too short');

    await user.click(person(DEE));
    rerender(<Graph show={['reworded']} />);
    expect(title()).toHaveTextContent('Feedback about Dee Marsh');
    expect(screen.getByText('5 answers, none match the filter.')).toBeInTheDocument();
  });

  it('stays when the check’s answers change the labels', async () => {
    const user = userEvent.setup();
    const part = partOf(TEAM_B);
    const { rerender } = render(<Graph part={part} />);
    line(/^Ana Ruiz about Ben Okafor/).focus();
    await user.keyboard('{Enter}');
    expect(title().nextElementSibling).toHaveTextContent('No similar text from anyone else');
    expect(shownTexts()).toHaveLength(1);
    rerender(<Graph part={part} checks={{ went_well: new Map([['t4/b-ana-ben|t4/b-cai-ben', 0.93]]) }} />);
    expect(title()).toHaveTextContent('Ana Ruiz about Ben Okafor');
    expect(title().nextElementSibling).toHaveTextContent(/^Clef 2 is 93% sure this says the same as Cai Lindqvist's answer$/);
    expect(shownTexts()).toHaveLength(2);
  });
});

describe('pointing', () => {
  // jsdom puts everything at 0, 0, so a point of a line is one of the window.
  const picture = drawGraph(PART.people, PART.entries, labelsOf(PART, 'went_well'), 420, false);
  const on = (id: string) => {
    const [clientX, clientY] = picture.lines.find((l) => l.entry.id === `t4/a-${id}`)!.points[1];
    return { clientX, clientY };
  };

  it('at a line with a mouse shows its tooltip and lights its group; a press picks it', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.pointer({ target: drawing(), coords: on('ben-ana') });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Ben Okafor about Ana Ruiz30% contribution');
    expect(faded()).toBe(21);
    await user.pointer({ keys: '[MouseLeft]', target: drawing(), coords: on('ben-ana') });
    expect(title()).toHaveTextContent('Ben Okafor about Ana Ruiz');
    await user.pointer({ target: screen.getByText('Elsewhere') });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(faded()).toBe(21);
  });

  describe('the tooltip', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => motion.restore());
    const tip = () => document.querySelector('.tsr-tip');
    const move = (id: string) => fireEvent.pointerMove(drawing(), { pointerType: 'mouse', ...on(id) });
    const leave = () => fireEvent.pointerLeave(drawing(), { pointerType: 'mouse' });

    it('keeps its text while it fades, inert, and then goes', async () => {
      render(<Graph />);
      move('ben-ana');
      expect(tip()).toHaveClass('tsr-tip--arriving');
      leave();
      expect(tip()).toHaveClass('tsr-tip--leaving');
      expect(tip()).toHaveAttribute('inert');
      expect(tip()).toHaveTextContent('Ben Okafor about Ana Ruiz30% contribution');
      await motion.finish();
      expect(tip()).toBeNull();
    });

    it('changes at once from line to line, also when it had begun to leave', async () => {
      render(<Graph />);
      move('ben-ana');
      const first = tip();
      move('eli-eli');
      expect(tip()).toBe(first);
      expect(tip()).toHaveTextContent("Eli Tanaka's self-review");
      leave();
      move('ben-ana');
      expect(tip()).toBe(first);
      expect(tip()).toHaveTextContent('Ben Okafor about Ana Ruiz');
      expect(tip()!.className).toBe('tsr-tip');
      expect(tip()).not.toHaveAttribute('inert');
      // Gone and back is an arrival again.
      leave();
      await motion.finish();
      move('ben-ana');
      expect(tip()).toHaveClass('tsr-tip--arriving');
    });

    it('never moves over time', () => {
      render(<Graph />);
      move('ben-ana');
      expect(cssRules('.tsr-tip').every((rule) => rule.getPropertyValue('transition') === '')).toBe(true);
    });
  });

  it('a click takes the line whose tooltip shows, wherever its own point is rounded to', () => {
    render(<Graph />);
    fireEvent.pointerMove(drawing(), { pointerType: 'mouse', ...on('ben-ana') });
    fireEvent.click(drawing(), on('eli-eli'));
    expect(title()).toHaveTextContent('Ben Okafor about Ana Ruiz');
    // Once the pointer has left, a click goes by its own point.
    fireEvent.pointerLeave(drawing(), { pointerType: 'mouse' });
    fireEvent.click(drawing(), on('eli-eli'));
    expect(title()).toHaveTextContent("Eli Tanaka's self-review");
  });

  it('where two lines cross, the one drawn on top answers, to a mouse and to a finger', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    // Half a pixel up is nearer to the plain line that crosses under it.
    const [x, y] = picture.lines.find((l) => l.entry.id === 't4/a-ben-ana')!.points[20];
    const crossing = { clientX: x + 0.4, clientY: y + 0.2 };
    await user.pointer({ target: drawing(), coords: crossing });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Ben Okafor about Ana Ruiz');
    await user.pointer({ target: screen.getByText('Elsewhere') });
    await user.pointer({ keys: '[TouchA]', target: drawing(), coords: crossing });
    expect(title()).toHaveTextContent('Ben Okafor about Ana Ruiz');
  });

  it('keyboard focus on a name or a group lights what pointing at it lights', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.tab();
    const ana = person('Ana Ruiz, gives, 2 of 5 shared');
    expect(ana).toHaveFocus();
    expect(faded()).toBe(20);
    expect(ana).toHaveClass('tsr-graph__name--lit');
    await user.tab();
    expect(ana).not.toHaveClass('tsr-graph__name--lit');
    expect(person('Ben Okafor, gives, 2 of 5 shared')).toHaveClass('tsr-graph__name--lit');

    act(() => screen.getByRole('button', { name: 'How shared text is found' }).focus());
    expect(faded()).toBe(0);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Compare the 4 texts' })).toHaveFocus();
    expect(faded()).toBe(21);
  });

  it('a press between the lines lets go', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.click(person(DEE));
    await user.pointer({ keys: '[MouseLeft]', target: drawing(), coords: { clientX: 5, clientY: 2000 } });
    expect(title()).toHaveTextContent(/^Shared text$/);
  });

  it('a tap picks a line and shows its tooltip, and a tap elsewhere closes only that', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.pointer({ keys: '[TouchA]', target: drawing(), coords: on('ben-ana') });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Ben Okafor about Ana Ruiz');
    expect(title()).toHaveTextContent('Ben Okafor about Ana Ruiz');
    await user.pointer({ keys: '[TouchA]', target: screen.getByText('Elsewhere') });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(title()).toHaveTextContent('Ben Okafor about Ana Ruiz');
  });

  it('at a text of the section lights its line', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.hover(shownTexts()[0]);
    expect(faded()).toBe(21);
    await user.unhover(shownTexts()[0]);
    expect(faded()).toBe(0);
  });
});

describe('the contact card', () => {
  const CAI = 'Cai Lindqvist, receives, 4 of 5 shared';
  const cardOf = (name: string) => screen.queryByRole('dialog', { name: `Contact ${name}` });
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  let user: ReturnType<typeof userEvent.setup>;

  beforeEach(() => {
    vi.useFakeTimers();
    // Testing Library steps fake timers through this name only.
    vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
    user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms), delay: null });
    render(<Graph />);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('opens for a mouse that rests on a name for 150 ms', async () => {
    await user.hover(person(CAI));
    wait(149);
    expect(cardOf('Cai Lindqvist')).not.toBeInTheDocument();
    wait(1);
    const card = within(cardOf('Cai Lindqvist')!);
    expect(card.getByRole('link', { name: 'Cai Lindqvist' })).toHaveAttribute('href', '/app/people/cai');
    expect(card.getByRole('link', { name: 'Email Cai Lindqvist' })).toHaveAttribute('href', 'mailto:cai@example.edu');
    expect(card.getByRole('button', { name: 'Message Cai Lindqvist' })).toBeInTheDocument();
    expect(card.getByText('Member')).toBeInTheDocument();
  });

  it('doesn’t open when the mouse only passes', async () => {
    await user.hover(person(CAI));
    wait(100);
    await user.unhover(person(CAI));
    wait(1000);
    expect(cardOf('Cai Lindqvist')).not.toBeInTheDocument();
  });

  it('closes 300 ms after the pointer leaves, unless it goes onto the card', async () => {
    await user.hover(person(CAI));
    wait(150);
    await user.unhover(person(CAI));
    wait(200);
    await user.hover(cardOf('Cai Lindqvist')!);
    wait(1000);
    expect(cardOf('Cai Lindqvist')).toBeInTheDocument();
    await user.unhover(cardOf('Cai Lindqvist')!);
    wait(299);
    expect(cardOf('Cai Lindqvist')).toBeInTheDocument();
    wait(1);
    expect(cardOf('Cai Lindqvist')).not.toBeInTheDocument();
  });

  it('goes at once with a press, which picks the person, and comes back when the pointer returns', async () => {
    await user.hover(person(CAI));
    wait(150);
    await user.click(person(CAI));
    expect(cardOf('Cai Lindqvist')).not.toBeInTheDocument();
    expect(person(CAI)).toHaveAttribute('aria-pressed', 'true');
    wait(2000);
    expect(cardOf('Cai Lindqvist')).not.toBeInTheDocument();

    await user.unhover(person(CAI));
    await user.hover(person(CAI));
    wait(150);
    expect(cardOf('Cai Lindqvist')).toBeInTheDocument();
  });

  it('that was about to open doesn’t after a press', async () => {
    await user.hover(person(CAI));
    wait(100);
    await user.click(person(CAI));
    wait(2000);
    expect(cardOf('Cai Lindqvist')).not.toBeInTheDocument();
  });

  it('takes Esc before the pick does', async () => {
    await user.click(person(CAI));
    await user.unhover(person(CAI));
    await user.hover(person(CAI));
    wait(150);
    await user.keyboard('{Escape}');
    expect(cardOf('Cai Lindqvist')).not.toBeInTheDocument();
    expect(person(CAI)).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{Escape}');
    expect(person(CAI)).toHaveAttribute('aria-pressed', 'false');
  });

  it('gives the focus back to the name when Esc closes it from inside', async () => {
    await user.hover(person(CAI));
    wait(150);
    act(() => within(cardOf('Cai Lindqvist')!).getByRole('link', { name: 'Email Cai Lindqvist' }).focus());
    await user.keyboard('{Escape}');
    expect(person(CAI)).toHaveFocus();
  });

  it('never opens by touch or by keyboard focus', async () => {
    await user.pointer({ keys: '[TouchA]', target: person(CAI) });
    wait(2000);
    expect(person(CAI)).toHaveAttribute('aria-pressed', 'true');
    expect(cardOf('Cai Lindqvist')).not.toBeInTheDocument();
    await user.tab();
    await user.tab({ shift: true });
    expect(person(CAI)).toHaveFocus();
    wait(2000);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('isn’t there for someone who left, and closes the one before', async () => {
    await user.hover(person(CAI));
    wait(150);
    await user.hover(person('Eli Tanaka, receives, 0 of 5 shared'));
    wait(150);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('the ⓘ', () => {
  const about = () => screen.getByRole('button', { name: 'How shared text is found' });
  const MEANING = 'Shared text means two answers use mostly the same words. Reworded means one says the same thing in other words. Neither shows who wrote it first, or why. A match is how much is the same: of both texts when shared, of the shorter one when reworded.';

  it('says that GrepThink compares the words, and names no model, with the check off', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.click(about());
    const panel = screen.getByRole('dialog', { name: 'How shared text is found' });
    expect(within(panel).getByText(MEANING)).toBeInTheDocument();
    expect(within(panel).getByText('GrepThink compares the words.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Clef|Cloudflare/);
  });

  it('says which model reads the close calls, and links to it, with the check on', async () => {
    const user = userEvent.setup();
    render(<Graph checked />);
    const link = screen.getByRole('link', { name: 'Powered by Cloudflare Clef 2 (opens in a new tab)' });
    expect(link).toHaveAttribute('href', 'https://developers.cloudflare.com/workers-ai/models/clef-2/');
    expect(link).toHaveAttribute('target', '_blank');
    await user.click(about());
    expect(
      within(screen.getByRole('dialog', { name: 'How shared text is found' })).getByText(
        "GrepThink compares the words. Clef 2, an AI model on Cloudflare, reads the close calls with names removed. It can only add \"reworded\", and then the percentage is how sure it is. When it isn't available, the words alone decide.",
      ),
    ).toBeInTheDocument();
  });

  it('takes Esc before the pick does', async () => {
    const user = userEvent.setup();
    render(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Compare the 4 texts' }));
    await user.click(about());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(title()).toHaveTextContent("Ana Ruiz's self-review");
  });
});
