import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { Block, Change, FormUse, QuestionBlock } from '../../../model/types';
import { checkin, draft115b, q, TIDEPOOL, withErrors } from '../../../model/__tests__/sample';
import { BlockEditor, type BlockEditorProps } from '../BlockEditor';

function setup(start: Block, options: Partial<Omit<BlockEditorProps, 'block'>> & { use?: FormUse } = {}) {
  const latest = { block: start };
  const calls = {
    onClose: vi.fn(), onDuplicate: vi.fn(), onDelete: vi.fn(), onAddLike: vi.fn(), onAddEvidence: vi.fn(), onSection: vi.fn(), onUndoChange: vi.fn(),
  };
  function Host() {
    const [block, setBlock] = useState(start);
    latest.block = block;
    const blocks = options.blocks?.map((b) => (b.id === block.id ? block : b)) ?? [block];
    return (
      <BlockEditor
        use="final_review"
        showErrors={false}
        unit="team"
        order={<span>Order</span>}
        focusKey={1}
        evidence={{}}
        teamName="Tidepool"
        people={TIDEPOOL}
        {...calls}
        {...options}
        block={block}
        blocks={blocks}
        onChange={(patch) => setBlock((b) => ({ ...b, ...patch } as Block))}
      />
    );
  }
  render(<MemoryRouter><Host /></MemoryRouter>);
  return { ...calls, user: userEvent.setup(), block: () => latest.block as QuestionBlock };
}

const from = (blocks: Block[], id: string) => blocks.find((b) => b.id === id) as Block;
const box = (name: string) => screen.getByRole('textbox', { name });
const review = (rest: Partial<QuestionBlock> = {}) => q({ answered_by: ['review_ta'], team_note_md: '', ...rest });

describe('a prompt of a description template', () => {
  it('has no "who answers", no "how often" and no note: its last line is the kind and Required', async () => {
    const { user, block } = setup(q({ id: 'p' }), { use: 'project_description' });
    const line = screen.getByRole('button', { name: /^Kind/ }).closest('.fb-sentence');
    expect(line).toHaveTextContent('Answered with aLong answerRequired');
    expect(screen.queryByRole('button', { name: /^(Asked|Answered by)/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a note for the team' })).not.toBeInTheDocument();
    expect(box('Guidelines')).toHaveAccessibleDescription(/to whoever creates a project\./);
    await user.click(screen.getByRole('button', { name: /^Kind/ }));
    expect(screen.getAllByRole('menuitemradio').map((o) => o.textContent)).toEqual(['Short answer', 'Long answer', 'Choice']);
    await user.click(screen.getByRole('menuitemradio', { name: 'Choice' }));
    expect(block()).toMatchObject({ kind: 'choice', asked: 'once', multiple: false });
  });

  it('is offered nothing GrepThink holds', () => {
    setup(q({ id: 'p', question: 'Sprint report' }), { use: 'project_description' });
    expect(screen.queryByRole('button', { name: 'Show it here' })).not.toBeInTheDocument();
  });
});

describe('a question', () => {
  it('has its question, its guidelines, and a sentence that says who gives what, and how often', () => {
    setup(from(draft115b(), 'b-testing'));
    expect(box('Question')).toHaveValue('Testing & CI/CD');
    expect(box('Question')).toHaveFocus();
    expect(box('Guidelines')).toHaveAccessibleDescription(/Shown under the question, to the Review TA\./);
    expect(screen.getByRole('button', { name: 'Answered by: Review TA' }).closest('.fb-sentence')).toHaveTextContent('Review TAgives aLong answerOnceRequired');
    expect(screen.getByRole('switch', { name: 'Required' })).not.toBeChecked();
  });

  it('closes on Enter, and adds another of its kind on Ctrl+Enter', async () => {
    const { user, onClose, onAddLike, block } = setup(review());
    await user.type(box('Question'), '{Enter}');
    expect(onClose).toHaveBeenCalledWith(true);
    await user.type(box('Question'), '{Control>}{Enter}{/Control}');
    expect(onAddLike).toHaveBeenCalledTimes(1);
    expect(block().question).toBe('How did it go?');
  });

  it('leaves an Enter that ends a composition to the text', () => {
    const { onClose } = setup(review());
    fireEvent.keyDown(box('Question'), { key: 'Enter', isComposing: true });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('never holds a line break', () => {
    const { block } = setup(review());
    fireEvent.change(box('Question'), { target: { value: 'One\n  two\r\nthree' } });
    expect(block().question).toBe('One two three');
  });

  it('sets how often it is asked, and whether an answer is needed', async () => {
    const { user, block } = setup(review());
    await user.click(screen.getByRole('button', { name: 'Asked: Once' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'For each team member' }));
    await user.click(screen.getByRole('switch', { name: 'Required' }));
    expect(block()).toMatchObject({ asked: 'each_member', required: true });
  });

  it('keeps its question, its guidelines and its old settings when its kind changes', async () => {
    const { user, block } = setup(from(draft115b(), 'b-sponsor-satisfaction'));
    const was = block();
    await user.click(screen.getByRole('button', { name: 'Kind: Number' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Long answer' }));
    expect(block()).toMatchObject({ kind: 'long_answer', question: was.question, guidelines_md: was.guidelines_md, min: 1, max: 5 });
    expect(screen.getByText('Its range, 1 to 5, is kept: choose Number again and it comes back.')).toBeInTheDocument();
    expect(box('Placeholder, shown until someone types')).toBeInTheDocument();
  });

  it('is answered by one, two or three roles, and never by none', async () => {
    const { user, block } = setup(review());
    await user.click(screen.getByRole('button', { name: 'Answered by: Review TA' }));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Review TA' })).toBeDisabled();
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Instructor' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Meeting TA' }));
    expect(block().answered_by).toEqual(['meeting_ta', 'review_ta', 'instructor']);
    expect(screen.getByText('each give a')).toBeInTheDocument();
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Review TA' }));
    expect(block().answered_by).toEqual(['meeting_ta', 'instructor']);
  });

  it('opens a note for the team, with what students never see', async () => {
    const { user, block } = setup(review());
    await user.click(screen.getByRole('button', { name: 'Add a note for the team' }));
    expect(box('For the team')).toHaveFocus();
    expect(box('For the team')).toHaveAccessibleDescription('Students read this before the review, with the question. They never see your guidelines or the answers.');
    await user.keyboard('Bring a laptop');
    expect(block().team_note_md).toBe('Bring a laptop');
  });

  it('on an assignment is given by students, with nobody to choose and no note', () => {
    setup(from(checkin(), 'c-asked'), { use: 'assignment', blocks: checkin() });
    expect(screen.getByText('Students').closest('.fb-sentence')).toHaveTextContent('Studentsgive aLong answer');
    expect(screen.queryByRole('button', { name: /^Answered by/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a note for the team' })).not.toBeInTheDocument();
    expect(box('Guidelines')).toHaveAccessibleDescription(/to the students/);
  });

  it('offers what GrepThink holds about it', async () => {
    const { user, onAddEvidence } = setup(from(draft115b(), 'b-testing'), { blocks: draft115b() });
    expect(screen.getByText(/GrepThink holds each team’s test plan and report/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show it here' }));
    expect(onAddEvidence).toHaveBeenCalledWith('test_report');
  });

  it('shows what is wrong only once it may', () => {
    setup(from(withErrors(), 'x-empty'));
    expect(screen.queryByText('Write the question')).not.toBeInTheDocument();
  });

  it('says what is wrong, on the field', () => {
    setup(from(withErrors(), 'x-empty'), { showErrors: true });
    expect(box('Question')).toHaveAccessibleDescription('Write the question');
  });
});

describe('a Number', () => {
  it('has its range, steps and unit, and reads them back', async () => {
    const { user, block } = setup(review({ kind: 'number', min: 1, max: 5, step: 1, unit: '' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'In steps of' }), '0.1');
    expect(screen.getByText('Reads as “1.0 to 5.0”.')).toBeInTheDocument();
    await user.clear(box('Highest'));
    expect(block().max).toBeNull();
    await user.type(box('Highest'), '7.5');
    await user.type(screen.getByRole('textbox', { name: /^Unit/ }), 'h');
    expect(block()).toMatchObject({ min: 1, max: 7.5, step: 0.1, unit: 'h' });
    expect(screen.getByText('Reads as “1.0 to 7.5 h”.')).toBeInTheDocument();
  });

  it('keeps a number that is half typed, and refuses one that is too far', async () => {
    const { user, block } = setup(review({ kind: 'number', min: 0, max: 5, step: 1, unit: '' }));
    await user.clear(box('Lowest'));
    await user.type(box('Lowest'), '-');
    expect(box('Lowest')).toHaveValue('-');
    expect(block().min).toBeNull();
    await user.type(box('Lowest'), '2,5');
    expect(block().min).toBe(-2.5);
    fireEvent.change(box('Highest'), { target: { value: '1000001' } });
    expect(block().max).toBeNull();
    expect(box('Highest')).toHaveAccessibleDescription('Between -1,000,000 and 1,000,000');
  });

  it('says that the range is the wrong way round', () => {
    setup(from(withErrors(), 'x-range'), { showErrors: true });
    expect(screen.getByText('The lowest value must be below the highest')).toBeInTheDocument();
  });
});

describe('a Choice', () => {
  const choice = (...labels: string[]) => review({ kind: 'choice', multiple: false, options: labels.map((label, i) => ({ id: `o-${i}`, label })) });
  const labels = (b: QuestionBlock) => b.options?.map((o) => o.label);

  it('adds, renames, moves and removes options, and takes one or several', async () => {
    const { user, block } = setup(choice('Yes', 'No'));
    await user.click(screen.getByRole('button', { name: 'Add an option' }));
    expect(box('Option 3')).toHaveFocus();
    await user.keyboard('Partly');
    await user.click(screen.getByRole('button', { name: 'Move Partly up' }));
    expect(labels(block())).toEqual(['Yes', 'Partly', 'No']);
    expect(screen.getByRole('button', { name: 'Move Partly up' })).toHaveFocus();
    expect(block().options?.slice(0, 1)).toEqual([{ id: 'o-0', label: 'Yes' }]);
    await user.click(screen.getByRole('button', { name: 'Remove Yes' }));
    expect(labels(block())).toEqual(['Partly', 'No']);
    expect(box('Option 1')).toHaveFocus();
    await user.click(screen.getByRole('radio', { name: 'Pick several' }));
    expect(block().multiple).toBe(true);
  });

  it('adds the next option on Enter, and says why there is no thirteenth', async () => {
    const { user, block } = setup(choice(...'abcdefghijk'));
    await user.type(box('Option 1'), '{Enter}');
    expect(box('Option 2')).toHaveFocus();
    expect(labels(block())).toHaveLength(12);
    expect(screen.getByRole('button', { name: '12 options is the most' })).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(labels(block())).toHaveLength(12);
  });

  it('points at an option that repeats another, and says when there are too few', () => {
    setup(choice('Yes', 'yes '), { showErrors: true });
    expect(box('Option 2')).toHaveAccessibleDescription('Two options are the same');
  });

  it('says when there are too few', () => {
    setup(choice('Yes'), { showErrors: true });
    expect(screen.getByText('Add at least two options')).toBeInTheDocument();
  });
});

describe('the other kinds', () => {
  it('a Section has a title and an introduction, and sets who answers all of it', async () => {
    const blocks = draft115b().map((b) => (b.id === 'b-code-review' ? { ...b, answered_by: ['instructor'] } as QuestionBlock : b));
    const { user, onSection } = setup(from(blocks, 's-code'), { blocks });
    expect(box('Section title')).toHaveFocus();
    expect(box('Introduction')).toBeInTheDocument();
    expect(screen.getByText('All 2 questions here are answered by')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Everything in this section is answered by: Different people' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Meeting TA' }));
    expect(onSection).toHaveBeenCalledWith(['meeting_ta']);
  });

  it('a Text is its words alone', () => {
    setup(from(checkin(), 't-intro'), { use: 'assignment' });
    expect(box('Text')).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^Kind/ })).not.toBeInTheDocument();
  });

  it('a From GrepThink block chooses its source, and shows that team’s card', async () => {
    const { user, block } = setup(from(draft115b(), 'e-burnup'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'Repositories');
    expect(block()).toMatchObject({ kind: 'evidence', source: 'repositories' });
    expect(screen.getByText(/Tidepool/)).toBeInTheDocument();
  });
});

describe('an edit after answers', () => {
  const change: Change = { id: 'q', name: 'How did it go?', change: 'range', line: 'when it was 1 to 10', teams: 2 };

  it('says what it does to them, and can be put back', async () => {
    const { user, onUndoChange } = setup(review(), { change });
    const alert = screen.getByText('2 teams answered when it was 1 to 10').closest('.gt-alert') as HTMLElement;
    expect(alert).toHaveTextContent('Their answers stay exactly as given');
    await user.click(within(alert).getByRole('button', { name: 'Put it back as it was' }));
    expect(onUndoChange).toHaveBeenCalledTimes(1);
  });

  it('says nothing when it touches none', () => {
    setup(review(), { change: { ...change, change: 'reworded' } });
    expect(screen.queryByRole('button', { name: 'Put it back as it was' })).not.toBeInTheDocument();
  });
});
