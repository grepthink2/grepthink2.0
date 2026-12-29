import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { FIXED_SCORES } from '../../../model/fixedScores';
import { checkin, draft115b, q, question, TIDEPOOL } from '../../../model/__tests__/sample';
import type { Answer, AnswerMap, AnswerValue, Block, QuestionBlock } from '../../../model/types';
import { keyOf } from '../../../model/answers';
import { AnswerInput } from '../AnswerInput';
import { FormPaper, type FormPaperProps } from '../FormPaper';
import { MemberTable, type MemberTableProps } from '../MemberTable';

const reported = vi.fn<(key: string, value: AnswerValue) => void>();
beforeEach(() => reported.mockReset());

type PaperTest = Partial<FormPaperProps> & { blocks: Block[] };

/** The paper as a page holds it: what is typed comes back as `values`. */
function Paper({ values: first = {}, ...props }: PaperTest) {
  const [values, setValues] = useState<AnswerMap>(first);
  return (
    <MemoryRouter>
      <FormPaper
        use="final_review"
        teamName="Tidepool"
        people={TIDEPOOL}
        values={values}
        onChange={(key, value) => {
          reported(keyOf(key), value);
          setValues((v) => ({ ...v, [keyOf(key)]: value }));
        }}
        {...props}
      />
    </MemoryRouter>
  );
}
const paper = (props: PaperTest) => render(<Paper {...props} />);
const card = (title: string) => {
  const found = screen.getByRole('heading', { level: 2, name: title }).closest<HTMLElement>('.gt-card');
  if (!found) throw new Error(`No card ${title}`);
  return within(found);
};
const answer = (block_id: string, role: Answer['role'], value: AnswerValue, subject_id: string | null = null): Answer =>
  ({ block_id, role, subject_id, value });
const HOURS = question(checkin(), 'c-hours');

describe('FormPaper', () => {
  it('draws the 115B draft for the Review TA', () => {
    paper({ blocks: draft115b(), roles: ['review_ta'], evidence: { release_summary: 'loading' } });
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(9);
    const sponsor = card('Sponsor');
    expect(sponsor.getByText('release summary')).toHaveProperty('tagName', 'EM');
    expect(sponsor.getByText('Tidepool’s release summary')).toBeInTheDocument();
    expect(sponsor.getByRole('group', { name: /acceptance criteria/ })).toBeInTheDocument();
    expect(sponsor.getByRole('heading', { level: 3, name: /acceptance criteria\? Required$/ })).toBeInTheDocument();
    expect(sponsor.getByText('The Instructor also answers “Sponsor satisfaction”.')).toBeInTheDocument();
    expect(sponsor.queryByRole('heading', { name: 'Sponsor satisfaction' })).toBeNull();
    // The note for the team is for students.
    expect(screen.queryByText(/Bring the sponsor/)).toBeNull();
  });

  it('draws only the scores’ columns a role answers as inputs', () => {
    paper({ blocks: FIXED_SCORES, roles: ['meeting_ta'] });
    const rhea = within(screen.getByRole('row', { name: /Rhea/ }));
    expect(rhea.getAllByRole('textbox').map((i) => i.getAttribute('inputmode'))).toEqual(['decimal', 'decimal', 'decimal', null]);
    expect(rhea.getAllByText('not yours to answer')).toHaveLength(2);
    expect(screen.getByRole('columnheader', { name: /Overall Review TA/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Overall Instructor/ })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'For each team member: Product, Team, Scrum, Overall, Note' })).toBeInTheDocument();
  });

  it('reports a change with its key', async () => {
    const user = userEvent.setup();
    paper({ blocks: draft115b(), roles: ['review_ta'] });
    await user.type(screen.getByRole('textbox', { name: 'Role with the sponsor, Rhea Castellanos' }), 'PM');
    expect(reported).toHaveBeenLastCalledWith('b-sponsor-member|review_ta|u-1', 'PM');
    await user.click(screen.getByRole('radio', { name: 'Partly' }));
    expect(reported).toHaveBeenLastCalledWith('b-sponsor-criteria|review_ta|', 'o-partly');
    await user.clear(screen.getByRole('textbox', { name: 'Role with the sponsor, Rhea Castellanos' }));
    expect(reported).toHaveBeenLastCalledWith('b-sponsor-member|review_ta|u-1', null);
  });

  it('shows another role’s saved answer read-only, with the role named', () => {
    const { container } = paper({
      blocks: draft115b(),
      roles: ['review_ta'],
      others: [
        answer('b-sponsor-satisfaction', 'instructor', 4),
        answer('b-contrib-member', 'instructor', 'Built the map', 'u-2'),
        answer('b-contrib-member', 'instructor', 'Led the demo', 'u-1'),
        answer('b-comments', 'review_ta', 'My own, which I am typing'),
        answer('b-demo', 'instructor', '  '),
      ],
    });
    const sponsor = card('Sponsor');
    expect(sponsor.getByRole('heading', { name: 'Sponsor satisfaction' })).toBeInTheDocument();
    expect(sponsor.queryByRole('textbox', { name: 'Sponsor satisfaction' })).toBeNull();
    expect(sponsor.queryByText(/also answers/)).toBeNull();
    const saved = [...container.querySelectorAll('.fb-saved > div')].map((row) => [...row.children].map((x) => x.textContent));
    expect(saved).toEqual([
      ['Instructor, Rhea Castellanos', 'Led the demo'], ['Instructor, Jonah Whitfield', 'Built the map'], ['Instructor', '4'],
    ]);
  });

  it('shows other roles’ saved answers in the table’s cells', () => {
    paper({
      blocks: FIXED_SCORES,
      roles: ['meeting_ta'],
      others: [answer('b-overall', 'review_ta', 4, 'u-1'), answer('b-score-note', 'instructor', 'Strong finish', 'u-1')],
    });
    const rhea = within(screen.getByRole('row', { name: /Rhea/ }));
    expect(rhea.getByText('4.0')).toBeInTheDocument();
    expect(rhea.getByText('Strong finish')).toHaveTextContent('Instructor Strong finish');
    expect(rhea.getAllByText('not yours to answer')).toHaveLength(1);
  });

  it('leaves a Section out when the viewer has nothing in it and nobody answered', () => {
    const { unmount } = paper({ blocks: draft115b(), roles: ['instructor'] });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Sponsor']);
    unmount();
    // Someone who only reads has the Sections with an answer, and nothing to type in.
    paper({ blocks: draft115b(), roles: [], others: [answer('b-demo', 'review_ta', 'It worked')] });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Demo']);
    expect(screen.getByText('It worked')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('keeps a Section that only tells, and drops an empty one', () => {
    paper({
      roles: ['review_ta'],
      blocks: [
        { id: 't', kind: 'text', body_md: 'Read this first.' }, { id: 's1', kind: 'section', title: 'Before', intro_md: 'Be on time.' },
        { id: 's2', kind: 'section', title: 'Nothing', intro_md: '' },
      ],
    });
    expect(screen.getByText('Read this first.')).toBeInTheDocument();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Before']);
  });

  it('names who else answers, one sentence for each set of roles', () => {
    const blocks = [
      q({ id: '1', question: 'Mine', answered_by: ['review_ta'] }),
      q({ id: '2', question: 'Product', answered_by: ['meeting_ta'] }),
      q({ id: '3', question: 'Plan', answered_by: ['meeting_ta'] }),
      q({ id: '4', question: 'Overall', answered_by: ['meeting_ta', 'instructor'] }),
    ];
    paper({ blocks, roles: ['review_ta'] });
    expect(screen.getByText('The Meeting TA also answers “Product” and “Plan”. The Meeting TA and the Instructor also answer “Overall”.')).toBeInTheDocument();
  });

  it('names a per-member Number that stands alone, instead of drawing it empty', () => {
    const blocks = [
      q({ id: '1', question: 'Mine', answered_by: ['review_ta'] }),
      q({ id: '2', question: 'Hours', kind: 'number', asked: 'each_member', answered_by: ['meeting_ta'] }),
    ];
    paper({ blocks, roles: ['review_ta'] });
    expect(screen.getByText('The Meeting TA also answers “Hours”.')).toBeInTheDocument();
  });

  it('draws the sponsor check-in for a student, teammates only', () => {
    const { container } = paper({ blocks: checkin(), use: 'assignment', people: TIDEPOOL.slice(1), roles: undefined });
    const [opening, ...rest] = [...container.querySelectorAll<HTMLElement>('.gt-card')];
    expect(rest).toHaveLength(1);
    expect(within(opening).queryByRole('heading', { level: 2 })).toBeNull();
    expect(within(opening).getAllByRole('heading', { level: 3 })).toHaveLength(5);
    expect(card('Your teammates').getAllByRole('textbox')).toHaveLength(3);
    expect(screen.queryByText('Rhea Castellanos')).toBeNull();
    expect(screen.queryByText(/also answer/)).toBeNull();
  });

  it('draws nothing for a per-member question when there is nobody', () => {
    const { unmount } = paper({ blocks: checkin(), use: 'assignment', people: [] });
    expect(screen.queryByText('Your teammates')).toBeNull();
    expect(screen.queryByText(/One thing this teammate did/)).toBeNull();
    unmount();
    const { container } = paper({ blocks: FIXED_SCORES, roles: ['meeting_ta'], people: [] });
    expect(container.querySelector('.gt-card')).toBeNull();
  });

  it.each(['4,5', 'abc', '41', '7.3'])('marks a Number that is not on its range: %s', async (typed) => {
    const user = userEvent.setup();
    paper({ blocks: [HOURS], use: 'assignment' });
    const input = screen.getByRole('textbox', { name: HOURS.question });
    await user.type(input, typed);
    expect(input).toHaveValue(typed);
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription(typed === '7.3' ? 'Use steps of 0.5' : 'Use 0 to 40 h');
    expect(reported).toHaveBeenLastCalledWith('c-hours||', typed);
  });

  it('lets a decimal be typed, and reports it as a number', async () => {
    const user = userEvent.setup();
    paper({ blocks: FIXED_SCORES, roles: ['meeting_ta'] });
    const input = screen.getByRole('textbox', { name: 'Product, Rhea Castellanos' });
    await user.type(input, '4.0');
    expect(input).toHaveValue('4.0');
    expect(reported).toHaveBeenLastCalledWith('b-product|meeting_ta|u-1', 4);
    await user.type(input, '{Backspace}3');
    expect(input).toHaveValue('4.3');
    expect(reported).toHaveBeenLastCalledWith('b-product|meeting_ta|u-1', 4.3);
    await user.clear(input);
    expect(reported).toHaveBeenLastCalledWith('b-product|meeting_ta|u-1', null);
  });

  it('is inert without onChange', async () => {
    const user = userEvent.setup();
    const { container } = paper({ blocks: [...FIXED_SCORES, ...checkin()], onChange: undefined, values: { 'c-hours||': 12 } });
    const inputs = screen.getAllByRole('textbox');
    await user.type(inputs[0], '4');
    expect(inputs[0]).toHaveValue('');
    expect(screen.getByRole('textbox', { name: HOURS.question })).toHaveValue('12');
    inputs.forEach((input) => expect(input.closest('[inert]')).not.toBeNull());
    expect(container.querySelectorAll('.fb-input:not([inert])')).toHaveLength(0);
  });

  it('draws a draft block with no options and with another kind’s leftovers', () => {
    const bare = { id: 'x', question: '', guidelines_md: '', required: false, asked: 'once' } as const;
    const blocks: Block[] = [
      { ...bare, id: '1', kind: 'choice', multiple: false, options: [] }, { ...bare, id: '2', kind: 'choice', multiple: true, options: [] },
      { ...bare, id: '3', kind: 'choice', multiple: false, options: [{ id: 'o', label: '' }], min: 5, max: 1 },
      { ...bare, id: '4', kind: 'number', min: null, max: null, step: 1, unit: '', options: [], placeholder: 'left over' },
      { ...bare, id: '5', kind: 'long_answer', min: 1, max: 5, answered_by: [] },
      { ...bare, id: '6', kind: 'choice', multiple: true, options: [{ id: 'o', label: '' }] },
    ];
    // A value of the kind the block had before.
    paper({ blocks, onChange: undefined, values: { '1||': 4, '2||': 'text', '4||': ['o'], '5||': 3 } });
    expect(screen.getAllByRole('heading', { name: 'Untitled question' })).toHaveLength(6);
    expect(screen.getByRole('radio', { name: 'Empty option' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Empty option' })).toBeInTheDocument();
  });

  it('shows the guidelines of a table’s questions above it, and which are required', () => {
    const column: Partial<QuestionBlock> = { kind: 'number', asked: 'each_member', answered_by: ['review_ta'], min: 1, max: 5, step: 1 };
    paper({
      roles: ['review_ta'],
      blocks: [q({ ...column, id: '1', question: 'Effort', guidelines_md: 'Over the **whole** term.', required: true }), q({ ...column, id: '2', question: 'Skill' })],
    });
    expect(screen.getByRole('heading', { name: 'Effort' }).nextElementSibling).toHaveTextContent('Over the whole term.');
    expect(screen.queryByRole('heading', { name: 'Skill' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: /Effort/ })).toHaveTextContent('1 to 5 · Required');
  });

  it('puts an error on its answer, or on the whole question', () => {
    paper({ blocks: checkin(), use: 'assignment', errors: { 'c-last-met||': 'Answer this question', 'c-clarity||': 'Pick one', 'c-asked': 'Ask your team', 'c-teammate': 'Say something of each' } });
    expect(screen.getByRole('textbox', { name: /last meet the sponsor/ })).toHaveAccessibleDescription('Answer this question');
    expect(screen.getByRole('group', { name: /How clear/ })).toHaveAccessibleDescription('Pick one');
    expect(screen.getByRole('textbox', { name: /What did the sponsor ask/ })).toHaveAccessibleDescription('Ask your team');
    expect(screen.getByText('Say something of each')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    paper({ blocks: [...FIXED_SCORES, ...checkin()], disabled: true });
    [...screen.getAllByRole('textbox'), ...screen.getAllByRole('radio'), ...screen.getAllByRole('checkbox')]
      .forEach((input) => expect(input).toBeDisabled());
  });
});

describe('AnswerInput', () => {
  const both = q({ answered_by: ['meeting_ta', 'review_ta'] });

  it('has an input for each role the viewer types as', () => {
    const { rerender, container } = render(<AnswerInput block={both} people={TIDEPOOL} values={{}} />);
    const group = within(screen.getByRole('group', { name: 'How did it go?' }));
    expect(group.getByRole('textbox', { name: 'Meeting TA' })).toBeInTheDocument();
    expect(group.getByRole('textbox', { name: 'Review TA' })).toBeInTheDocument();
    rerender(<AnswerInput block={both} people={TIDEPOOL} roles={['review_ta']} values={{ 'q|review_ta|': 'Well' }} />);
    expect(screen.getByRole('textbox', { name: 'How did it go?' })).toHaveValue('Well');
    rerender(<AnswerInput block={both} people={TIDEPOOL} roles={['instructor']} values={{}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks each role about each person', () => {
    render(<AnswerInput block={{ ...both, asked: 'each_member' }} people={TIDEPOOL} values={{}} />);
    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')))
      .toEqual(TIDEPOOL.map((p) => `How did it go?, ${p.name}`));
  });
});

describe('MemberTable', () => {
  const [, product, , , overall, note] = FIXED_SCORES as QuestionBlock[];
  const table = (props: Partial<MemberTableProps> = {}) =>
    render(<MemberTable columns={[product, overall, note]} people={TIDEPOOL} {...props} />);

  it('is a picture of its columns at rest: one input in a cell, whoever answers', () => {
    const { container } = table();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Student', 'ProductMeeting TA1.0 to 5.0', 'OverallReview TA1.0 to 5.0', 'OverallInstructor1.0 to 5.0', 'Note3 peopleShort answer',
    ]);
    expect(within(screen.getByRole('row', { name: /Rhea/ })).getAllByRole('textbox')).toHaveLength(4);
    expect(container.querySelectorAll('.fb-input:not([inert])')).toHaveLength(0);
  });

  it('shows at rest what each role answered in a shared column', () => {
    table({ values: { 'b-score-note|meeting_ta|u-1': 'Early', 'b-score-note|instructor|u-1': 'Late' } });
    expect(screen.getByRole('textbox', { name: 'Note, Rhea Castellanos, Meeting TA' })).toHaveValue('Early');
    expect(screen.getByRole('textbox', { name: 'Note, Rhea Castellanos, Instructor' })).toHaveValue('Late');
    expect(screen.queryByRole('textbox', { name: 'Note, Rhea Castellanos, Review TA' })).toBeNull();
  });

  it('gives a shared column an input for each role the viewer types as', () => {
    table({ roles: ['review_ta', 'instructor'], onChange: () => {} });
    expect(screen.getByRole('textbox', { name: 'Note, Rhea Castellanos, Review TA' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Note, Rhea Castellanos, Instructor' })).toBeInTheDocument();
    expect(screen.getAllByText('not yours to answer')[0].parentElement).toHaveAttribute('title', 'Meeting TA answers this');
  });

  it('says in a shared column nobody here answers who does', () => {
    table({ columns: [{ ...note, answered_by: ['meeting_ta', 'instructor'] }], roles: ['review_ta'] });
    expect(screen.getAllByText('not yours to answer')[0].parentElement).toHaveAttribute('title', 'Meeting TA and Instructor answer this');
  });

  it('opens a block from its heading, with its error and its mark', async () => {
    const onOpen = vi.fn();
    table({ onOpen, openId: 'b-product', errors: { 'b-product': 'Write the question' }, marks: { 'b-score-note': <em>New</em> } });
    const head = within(screen.getByRole('columnheader', { name: /Product/ }));
    expect(head.getByRole('button', { name: 'Edit Product' })).toHaveAttribute('aria-pressed', 'true');
    expect(head.getByText('Write the question')).toBeInTheDocument();
    expect(within(screen.getByRole('columnheader', { name: /Note/ })).getByText('New')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Edit Note' }));
    expect(onOpen).toHaveBeenCalledWith('b-score-note');
  });

  it('draws nothing when there is nobody, or no column', () => {
    expect(table({ people: [] }).container).toBeEmptyDOMElement();
    expect(table({ columns: [] }).container).toBeEmptyDOMElement();
  });
});

describe('FormPaper, read only', () => {
  it('shows answers as text under their questions, about whom, and says where there is none', () => {
    paper({
      blocks: checkin(), use: 'assignment', readOnly: true,
      values: { 'c-hours||': 7.5, 'c-clarity||': 'o-clear', [keyOf({ block_id: 'c-teammate', role: null, subject_id: TIDEPOOL[1].user_id })]: 'Ran the demo' },
    });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByText('Clear')).toBeInTheDocument();
    expect(screen.getByText('Ran the demo')).toBeInTheDocument();
    expect(screen.getAllByText('No answer').length).toBeGreaterThan(0);
  });
});
