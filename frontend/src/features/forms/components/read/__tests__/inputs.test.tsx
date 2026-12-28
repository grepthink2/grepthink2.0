import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { checkin, data, q, question, TIDEPOOL } from '../../../model/__tests__/sample';
import type { BurnupEvidence, EvidenceData, EvidenceSource, QuestionBlock } from '../../../model/types';
import { EvidenceCard } from '../EvidenceCard';
import { Md } from '../Md';
import { OneInput } from '../OneInput';

describe('Md', () => {
  it('renders the four marks, a link in a new tab', () => {
    const { container } = render(<Md className="more">{'**Bold**, *slanted*, `code | ~~x~~` and [the guide](https://example.edu/~tide).\n\nMore.'}</Md>);
    const link = screen.getByRole('link', { name: 'the guide' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('href', 'https://example.edu/~tide');
    expect(container.querySelector('strong')).toHaveTextContent('Bold');
    expect(container.querySelector('em')).toHaveTextContent('slanted');
    expect(container.querySelector('code')).toHaveTextContent('code | ~~x~~');
    expect(container.querySelectorAll('p')).toHaveLength(2);
  });

  it.each([
    '# Title', '#', '- one', '* one', '+ one', '1. one', '1) one', '> said', '~~gone~~', '~gone~', '---', '***', '* * *', '___',
    '| a | b |\n| --- | --- |\n| 1 | 2 |', 'a | b\n-|-\n1 | 2', 'a\n:-', 'Title\n===', 'Title\n=', 'Title\n---', 'Title\n-', '```\ncode\n```',
    '[a]: https://example.edu/a', '[^1]: a note', '- [ ] a task',
  ])('shows %j as typed', (typed) => {
    const { container } = render(<Md>{typed}</Md>);
    expect(container.textContent).toBe(typed);
    expect(container.querySelector('h1, h2, ul, ol, blockquote, table, del, hr, pre, input, section')).toBeNull();
  });

  it('shows an image as typed, and draws nothing when it is blank', () => {
    const { container, rerender } = render(<Md>![a chart](chart.png)</Md>);
    expect(container.textContent).toBe('![a chart](chart.png)');
    rerender(<Md>{'  '}</Md>);
    expect(container).toBeEmptyDOMElement();
    rerender(<Md>{undefined}</Md>);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('OneInput', () => {
  function Live({ block, ...rest }: { block: QuestionBlock; compact?: boolean; hideLabel?: boolean; invalid?: boolean | string }) {
    const [value, setValue] = useState<string | string[]>();
    return <><OneInput block={block} label="Answer" value={value} onChange={setValue} {...rest} /><output>{JSON.stringify(value)}</output></>;
  }
  const said = () => screen.getByRole('status').textContent;

  it('is a line of text, a paragraph or a number by its kind', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Live block={q({ kind: 'short_answer', placeholder: 'Jan 21' })} />);
    await user.type(screen.getByRole('textbox', { name: 'Answer' }), 'Yes');
    expect(said()).toBe('"Yes"');
    expect(screen.getByPlaceholderText('Jan 21')).toHaveProperty('tagName', 'INPUT');
    unmount();
    const long = render(<Live block={q()} compact />);
    expect(screen.getByRole('textbox', { name: 'Answer' })).toHaveAttribute('rows', '2');
    long.unmount();
    render(<Live block={question(checkin(), 'c-hours')} />);
    expect(screen.getByRole('textbox', { name: 'Answer' })).toHaveAttribute('inputmode', 'decimal');
    expect(screen.getByPlaceholderText('0 to 40')).toBeInTheDocument();
  });

  it('a compact Number shows its unit as a suffix', () => {
    render(<Live block={question(checkin(), 'c-hours')} compact />);
    expect(screen.getByText('h')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Answer' })).not.toHaveAttribute('placeholder');
  });

  it('leaves the minus sign on a phone for a Number that goes below zero', () => {
    render(<Live block={q({ kind: 'number', min: -5, max: 5, required: true })} />);
    expect(screen.getByRole('textbox', { name: 'Answer' })).not.toHaveAttribute('inputmode');
    expect(screen.getByRole('textbox', { name: 'Answer' })).toBeRequired();
  });

  it('a Choice of one is radios', async () => {
    const user = userEvent.setup();
    render(<Live block={question(checkin(), 'c-clarity')} invalid="Pick one" />);
    const group = screen.getByRole('group', { name: 'Answer' });
    expect(group).toHaveAccessibleDescription('Pick one');
    await user.click(within(group).getByRole('radio', { name: 'Unclear' }));
    expect(said()).toBe('"o-unclear"');
    expect(screen.getByRole('radio', { name: 'Unclear' })).toBeChecked();
  });

  it('a Choice of several is a group of checkboxes', async () => {
    const user = userEvent.setup();
    render(<Live block={question(checkin(), 'c-blockers')} hideLabel />);
    const group = screen.getByRole('group', { name: 'Answer' });
    await user.click(within(group).getByRole('checkbox', { name: 'Changing scope' }));
    await user.click(within(group).getByRole('checkbox', { name: 'Nothing this week' }));
    expect(said()).toBe('["o-scope","o-none"]');
    await user.click(within(group).getByRole('checkbox', { name: 'Changing scope' }));
    expect(said()).toBe('["o-none"]');
  });

  it('an inert input ignores typing', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<OneInput block={q()} label="Answer" />);
    await user.type(screen.getByRole('textbox', { name: 'Answer' }), 'Hello');
    expect(screen.getByRole('textbox', { name: 'Answer' })).toHaveValue('');
    expect(container.firstElementChild).toHaveAttribute('inert');
    const choice = question(checkin(), 'c-blockers');
    rerender(<OneInput block={choice} label="Answer" />);
    await user.click(screen.getByRole('checkbox', { name: 'Changing scope' }));
    expect(screen.getByRole('checkbox', { name: 'Changing scope' })).not.toBeChecked();
    rerender(<OneInput block={{ ...choice, multiple: false }} label="Answer" />);
    await user.click(screen.getByRole('radio', { name: 'Changing scope' }));
    expect(screen.getByRole('radio', { name: 'Changing scope' })).not.toBeChecked();
  });

  it('marks an answer, with a reason or without', () => {
    const { rerender } = render(<OneInput block={q()} label="Answer" invalid onChange={() => {}} />);
    expect(screen.getByRole('textbox')).toBeInvalid();
    rerender(<OneInput block={q()} label="Answer" invalid="Write something" disabled onChange={() => {}} />);
    expect(screen.getByRole('textbox')).toHaveAccessibleDescription('Write something');
    expect(screen.getByRole('textbox')).toBeDisabled();
  });

  it('says how much of a long text is left near the end of it, and marks one that is too long', () => {
    const { rerender } = render(<OneInput block={q()} label="Answer" value="Short" onChange={() => {}} />);
    expect(screen.queryByText('5 / 10000')).toBeNull();
    rerender(<OneInput block={q()} label="Answer" value={'x'.repeat(10001)} onChange={() => {}} />);
    expect(screen.getByText('10001 / 10000')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toBeInvalid();
  });
});

describe('EvidenceCard', () => {
  // Times with no zone: the card shows the viewer's day, whichever zone the tests run in.
  const doc = { updated_at: '2027-03-11T12:00:00', finalized_at: null, document_id: 'd-1' };
  const final = { state: 'final' as const, updated_at: '2027-03-09T12:00:00', finalized_at: '2027-03-10T12:00:00', document_id: 'd-1' };
  const burnup: BurnupEvidence = {
    state: 'data', sprint: { name: 'Sprint 4', starts_at: '2027-03-01', ends_at: '2027-03-12' }, unit: 'hours', done: 38, total: 42,
    days: [0, 12, 38].map((completed, i) => ({ day: `2027-03-0${i + 1}`, scope: 42, completed })),
  };
  const card = (source: EvidenceSource, held: EvidenceData | 'loading' | undefined, more = {}) =>
    render(<MemoryRouter><EvidenceCard source={source} data={held} teamName="Tidepool" people={TIDEPOOL} link={{ to: '/app/x', label: 'Open it' }} {...more} /></MemoryRouter>);

  it.each<[EvidenceSource, EvidenceData, string, string?]>([
    ['sprint_report', { ...final, sprint_name: 'Sprint 4', made: 4, sprints: 5 }, 'Sprint 4 · finalized Mar 10', 'Finalized'],
    ['sprint_report', { ...doc, state: 'draft', sprint_name: null, made: 1, sprints: 5 }, 'Last edited Mar 11', 'Draft'],
    ['release_summary', { ...doc, state: 'draft' }, 'Draft · last edited Mar 11', 'Draft'],
    ['test_report', { ...final, tests_passed: 14, tests_total: 16 }, 'Finalized Mar 10 · 14 of 16 tests passed', 'Finalized'],
    ['test_report', { ...final, finalized_at: null, tests_passed: null, tests_total: null }, 'Finalized', 'Finalized'],
    ['release_summary', { ...doc, updated_at: 'not a date', state: 'draft' }, 'Draft', 'Draft'],
    ['burnup', burnup, 'Sprint 4 · Mar 1 – Mar 12 · 38 of 42 hours done'],
    ['burnup', { ...burnup, sprint: null, unit: 'points', days: [] }, '38 of 42 points done'],
    ['attendance', { state: 'data', meetings: 9, by_member: [] }, '9 meetings'],
    ['repositories', { state: 'data', repos: [{ repo_url: 'https://github.com/example/tidepool', provider: 'github' }] }, '1 repository'],
  ])('%s says what it holds', (source, held, line, badge) => {
    const { container } = card(source, held);
    expect(container.querySelector('.fb-evidence__line')).toHaveTextContent(new RegExp(`^${line}$`));
    expect(container.querySelector('.gt-badge')?.textContent).toBe(badge);
    expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute('target', '_blank');
  });

  it('names the team in the card’s name', () => {
    card('attendance', undefined);
    expect(screen.getByText('Tidepool’s TA meeting attendance')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    card('test_report', undefined);
    expect(screen.getByText('Tidepool’s test plan and report')).toBeInTheDocument();
  });

  it('draws the burnup once there is a line to draw', () => {
    const { container, unmount } = card('burnup', burnup);
    expect(container.querySelector('.fb-burnup__done')).toHaveAttribute('d', expect.stringMatching(/^M0 48L100 35\.4\d+L200 8\.1\d+$/));
    unmount();
    expect(card('burnup', { ...burnup, days: burnup.days.slice(0, 1) }).container.querySelector('.fb-burnup')).toBeNull();
  });

  it('says who came to the TA meetings, late or not', () => {
    card('attendance', {
      state: 'data', meetings: 9,
      by_member: [{ user_id: 'u-1', present: 9, late: 0, absent: 0 }, { user_id: 'u-4', present: 5, late: 1, absent: 3 }],
    });
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Rhea Castellanos 9 of 9'), expect.stringContaining('Tomas Lindqvist 6 of 9'),
    ]);
  });

  it('lists the repositories', () => {
    card('repositories', { state: 'data', repos: ['a', 'b'].map((r) => ({ repo_url: `https://github.com/example/${r}`, provider: 'github' })) });
    expect(screen.getByText('github.com/example/a, github.com/example/b')).toBeInTheDocument();
  });

  it('says there is nothing yet, for each source', () => {
    (Object.keys(data.evidence_sources) as EvidenceSource[]).forEach((source) => {
      const { unmount } = card(source, { state: 'none' } as EvidenceData);
      expect(screen.getByText(data.evidence_sources[source].empty.line)).toBeInTheDocument();
      expect(screen.queryByRole('link')).toBeNull();
      unmount();
    });
  });

  it('is busy while loading, and says when attendance is withheld', () => {
    const { container, unmount } = card('burnup', 'loading');
    expect(container.querySelector('[aria-busy="true"] .gt-skeleton')).not.toBeNull();
    unmount();
    card('attendance', { state: 'withheld', meetings: 0, by_member: [] });
    expect(screen.getByText('Only the instructor and the Meeting TA see attendance')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
