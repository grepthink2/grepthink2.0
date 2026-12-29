import { fireEvent, screen, within } from '@testing-library/react';
import type { QuestionBlock } from '../../../model/types';
import { checkin, draft115b, q, question, withErrors } from '../../../model/__tests__/sample';
import { renderEditor } from './host';

const column = (id: string, name: string, rest: Partial<QuestionBlock> = {}) =>
  q({ id, kind: 'number', question: name, asked: 'each_member', answered_by: ['review_ta'], min: 0, max: 10, step: 1, unit: '', ...rest });
const region = (name: string) => screen.getByRole('region', { name });
const names = (el: HTMLElement) => within(el).getAllByRole('button', { name: /^Edit / }).map((b) => b.textContent);
const pick = async (user: ReturnType<typeof renderEditor>['user'], kind: string) =>
  user.click(screen.getByRole('menuitem', { name: kind }));
const sixty = () => Array.from({ length: 60 }, (_, i) => q({ id: `q-${i}`, question: `Question ${i}`, answered_by: ['review_ta'] }));

describe('the form at rest', () => {
  it('draws each Section as a region named after it, with its blocks', () => {
    renderEditor(draft115b());
    expect(names(region('Code'))).toEqual(['Edit Code', 'Edit Code review', 'Edit From GrepThink', 'Edit Testing & CI/CD']);
    expect(names(region('Team'))).toEqual(['Edit Team', 'Edit Overall contributions', 'Edit Contribution']);
  });

  it('draws a block as a button named after its question, with its summary line', () => {
    const { row } = renderEditor(draft115b());
    expect(within(row('b-testing')).getByRole('button', { name: 'Edit Testing & CI/CD' })).toBeInTheDocument();
    expect(row('b-testing')).toHaveTextContent('Long answer · Once · Review TA');
  });

  it('shows an input for each member, named and inert, under a per-member question', () => {
    const { row } = renderEditor(draft115b());
    const inputs = within(row('b-contrib-member')).getAllByRole('textbox', { hidden: true });
    expect(inputs).toHaveLength(4);
    inputs.forEach((input) => expect(input.closest('[inert]')).not.toBeNull());
    expect(row('b-contrib-member')).toHaveTextContent('Rhea Castellanos');
  });

  it('draws neighbouring per-member Numbers as one table, with a button for each column', async () => {
    const { user, row } = renderEditor([column('n-a', 'Hours'), column('n-b', 'Effort')]);
    const table = screen.getByRole('table', { name: 'For each team member: Hours, Effort' });
    await user.click(within(table).getByRole('button', { name: 'Edit Effort' }));
    expect(within(row('n-b')).getByRole('textbox', { name: 'Question' })).toHaveValue('Effort');
    await user.click(within(table).getByRole('button', { name: 'Edit Effort' }));
    expect(screen.queryByRole('textbox', { name: 'Question' })).not.toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Edit Effort' })).toHaveFocus();
  });

  it('adds a column to the table', async () => {
    const { user, blocks } = renderEditor([column('n-a', 'Hours'), column('n-b', 'Effort'), q({ id: 'last' })]);
    await user.click(screen.getByRole('button', { name: 'Add a column' }));
    expect(blocks()[2]).toMatchObject({ kind: 'number', asked: 'each_member', question: '', max: 10 });
  });

  it('keeps every block in reach in a class with no team', () => {
    renderEditor([column('n-a', 'Hours'), column('n-b', 'Effort')], { team: null });
    expect(screen.getByRole('button', { name: 'Edit Hours' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Effort' })).toBeInTheDocument();
    expect(screen.getAllByText('An answer for each student, once the class has a team.')).toHaveLength(2);
  });

  it('shows the fixed scores folded, and unfolds them to look at', async () => {
    const { user } = renderEditor(draft115b());
    const scores = region('Scores, the same in every class');
    expect(scores).toHaveTextContent('Same in every class');
    expect(within(scores).queryByRole('table', { hidden: true })).not.toBeInTheDocument();
    await user.click(within(scores).getByRole('button', { name: 'Unfold Scores' }));
    expect(within(scores).getByRole('table', { hidden: true }).closest('[inert]')).not.toBeNull();
    expect(within(scores).queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument();
  });

  it('has no scores on an assignment', () => {
    renderEditor(checkin(), { use: 'assignment' });
    expect(screen.queryByText('Same in every class')).not.toBeInTheDocument();
    expect(region('Before the first section')).toBeInTheDocument();
  });

  it('shows a block’s error once the block has been seen', () => {
    const { row } = renderEditor(withErrors(), { seen: ['x-one'] });
    expect(row('x-one')).toHaveTextContent('Add at least two options');
    expect(row('x-empty')).not.toHaveTextContent('Write the question');
  });

  it('folds a Section to its name and what it holds, and folds or unfolds them all', async () => {
    const { user } = renderEditor(draft115b());
    await user.click(screen.getByRole('button', { name: 'Fold Code' }));
    expect(region('Code')).toHaveTextContent('3 blocks: Code review, Repositories, Testing & CI/CD');
    expect(screen.queryByRole('button', { name: 'Edit Code review' })).not.toBeInTheDocument();
    // jsdom's window is 1024px wide, where the rail is two buttons.
    await user.click(screen.getByRole('button', { name: 'Sections' }));
    await user.click(screen.getByRole('button', { name: 'Fold all, to rearrange' }));
    expect(screen.queryByRole('button', { name: 'Edit Overall contributions' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unfold all' }));
    expect(screen.getByRole('button', { name: 'Edit Code review' })).toBeInTheDocument();
  });
});

describe('adding', () => {
  it('adds a block of a chosen kind after a block, opens it and announces it', async () => {
    const { user, ids, blocks, said, row } = renderEditor(draft115b());
    const at = ids().indexOf('b-code-review');
    const [add] = within(row('b-code-review')).getAllByRole('button', { name: 'Add a block' });
    await user.click(add);
    await pick(user, 'Short answer');
    expect(blocks()[at + 1]).toMatchObject({ kind: 'short_answer', question: '' });
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveFocus();
    expect(said()).toBe('Short answer added');
  });

  it('gives a new question the people of the question above', async () => {
    const { user, ids, blocks, row } = renderEditor(draft115b());
    const at = ids().indexOf('b-sponsor-satisfaction');
    await user.click(within(row('b-sponsor-satisfaction')).getByRole('button', { name: 'Add a block' }));
    await pick(user, 'Long answer');
    expect(blocks()[at + 1]).toMatchObject({ kind: 'long_answer', answered_by: ['instructor'] });
  });

  it('offers no Section at a Section’s own end, and "Add a section" at the form’s', async () => {
    const { user, blocks } = renderEditor(draft115b());
    const adds = within(region('Code')).getAllByRole('button', { name: 'Add a block' });
    await user.click(adds[adds.length - 1]);
    expect(screen.queryByRole('menuitem', { name: 'Section' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'From GrepThink' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Add a section' }));
    expect(blocks()[blocks().length - 1]).toMatchObject({ kind: 'section', title: '' });
    expect(screen.getByRole('textbox', { name: 'Section title' })).toHaveFocus();
  });

  it('offers no From GrepThink on an assignment', async () => {
    const { user } = renderEditor(checkin(), { use: 'assignment' });
    await user.click(screen.getAllByRole('button', { name: 'Add a block' })[0]);
    expect(screen.getByRole('menuitem', { name: 'Choice' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'From GrepThink' })).not.toBeInTheDocument();
  });

  it('says why nothing can be added at 60 blocks', async () => {
    const { user, blocks, row } = renderEditor(sixty());
    expect(screen.getByText(/60 blocks is the most a form can have\. Delete one/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a block' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a section' })).toBeDisabled();
    await user.click(within(row('q-3')).getByRole('button', { name: 'Actions for Question 3' }));
    await pick(user, 'Duplicate');
    expect(blocks()).toHaveLength(60);
    expect(screen.getByText('60 blocks is the most a form can have.')).toBeInTheDocument();
  });

  it('says that an empty form is empty, and offers its first block', async () => {
    const { user, blocks } = renderEditor([]);
    expect(screen.getByText(/This form is empty/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add the first block' }));
    await pick(user, 'Number');
    expect(blocks()).toHaveLength(1);
  });
});

describe('deleting and duplicating', () => {
  const act = async (view: ReturnType<typeof renderEditor>, id: string, name: string, action: string) => {
    await view.user.click(within(view.row(id)).getAllByRole('button', { name: `Actions for ${name}` })[0]);
    await pick(view.user, action);
  };

  it('deletes a block, and Undo puts it back where it was without touching later edits', async () => {
    const view = renderEditor(draft115b());
    const before = view.ids();
    await act(view, 'b-testing', 'Testing & CI/CD', 'Delete');
    expect(view.ids()).not.toContain('b-testing');
    expect(screen.getByRole('button', { name: 'Edit Team' })).toHaveFocus();
    await view.user.click(screen.getByRole('button', { name: 'Edit Code review' }));
    await view.user.type(screen.getByRole('textbox', { name: 'Question' }), '!');
    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(view.ids()).toEqual(before);
    expect(question(view.blocks(), 'b-code-review').question).toBe('Code review!');
    expect(view.said()).toBe('Testing & CI/CD, 3 of 3 in Code');
    expect(screen.getByRole('button', { name: 'Edit Testing & CI/CD' })).toHaveFocus();
  });

  it('deletes the block that is open', async () => {
    const view = renderEditor(draft115b(), { open: 'b-testing' });
    await view.user.click(screen.getByRole('button', { name: 'Delete Testing & CI/CD' }));
    expect(view.ids()).not.toContain('b-testing');
    expect(screen.queryByRole('textbox', { name: 'Question' })).not.toBeInTheDocument();
    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(view.ids()).toEqual(draft115b().map((b) => b.id));
  });

  it('keeps the blocks of a Section it deletes', async () => {
    const view = renderEditor(draft115b());
    await act(view, 's-code', 'Code', 'Delete');
    expect(view.ids()).toEqual(draft115b().map((b) => b.id).filter((id) => id !== 's-code'));
    expect(screen.getByText('Deleted “Code”. Its blocks stay')).toBeInTheDocument();
  });

  it('asks before removing a question teams have answered', async () => {
    const view = renderEditor(draft115b(), { published: draft115b(), answers: { 'b-demo': 5 } });
    await act(view, 'b-demo', 'Demo walkthrough', 'Delete');
    expect(view.onRemoveAnswered).toHaveBeenCalledWith(expect.objectContaining({ id: 'b-demo' }));
    expect(view.ids()).toContain('b-demo');
  });

  it('duplicates a block below it, with ids of its own', async () => {
    const view = renderEditor(draft115b());
    const at = view.ids().indexOf('b-sponsor-criteria');
    await act(view, 'b-sponsor-criteria', 'Did the product meet the sponsor\'s acceptance criteria?', 'Duplicate');
    const [was, copy] = view.blocks().slice(at, at + 2) as QuestionBlock[];
    expect(copy.question).toBe(was.question);
    expect(copy.id).not.toBe(was.id);
    const optionIds = [...was.options!, ...copy.options!].map((o) => o.id);
    expect(new Set(optionIds).size).toBe(optionIds.length);
  });

  it('duplicates a Section with its blocks, after them', async () => {
    const view = renderEditor(draft115b());
    const before = view.ids();
    await act(view, 's-code', 'Code', 'Duplicate');
    const at = before.indexOf('s-team');
    expect(view.ids().slice(0, at)).toEqual(before.slice(0, at));
    expect(view.blocks().slice(at, at + 4).map((b) => b.kind)).toEqual(['section', 'long_answer', 'evidence', 'long_answer']);
    expect(view.ids().slice(at + 4)).toEqual(before.slice(at));
  });
});

describe('a block that is open', () => {
  it('closes on a press outside, keeps what was typed, and shows its errors from then on', async () => {
    const view = renderEditor(draft115b());
    await view.user.click(screen.getByRole('button', { name: 'Edit Code review' }));
    await view.user.clear(screen.getByRole('textbox', { name: 'Question' }));
    expect(view.row('b-code-review')).not.toHaveTextContent('Write the question');
    await view.user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('textbox', { name: 'Question' })).not.toBeInTheDocument();
    expect(view.row('b-code-review')).toHaveTextContent('Write the question');
  });

  it('gives way to the next one that is pressed', async () => {
    const view = renderEditor(draft115b(), { open: 'b-code-review' });
    await view.user.click(screen.getByRole('button', { name: 'Edit Testing & CI/CD' }));
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('Testing & CI/CD');
    expect(screen.getAllByRole('button', { name: 'Done' })).toHaveLength(1);
  });

  it('stays open while text is selected out of it, and as its options come and go', async () => {
    const view = renderEditor(draft115b(), { open: 'b-sponsor-criteria' });
    fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Question' }));
    fireEvent.click(document.body);
    expect(screen.getByRole('textbox', { name: 'Question' })).toBeInTheDocument();
    await view.user.click(screen.getAllByRole('button', { name: /^Remove / })[0]);
    expect(screen.getByRole('textbox', { name: 'Question' })).toBeInTheDocument();
  });

  it('sets who answers all of a Section’s questions', async () => {
    const view = renderEditor(draft115b(), { open: 's-code' });
    await view.user.click(screen.getByRole('button', { name: 'Everything in this section is answered by: Review TA' }));
    await view.user.click(screen.getByRole('menuitemcheckbox', { name: 'Instructor' }));
    expect(question(view.blocks(), 'b-code-review').answered_by).toEqual(['review_ta', 'instructor']);
    expect(question(view.blocks(), 'b-testing').answered_by).toEqual(['review_ta', 'instructor']);
    expect(question(view.blocks(), 'b-demo').answered_by).toEqual(['review_ta']);
  });

  it('adds what GrepThink holds under the question that names it', async () => {
    const view = renderEditor(draft115b(), { open: 'b-testing' });
    await view.user.click(screen.getByRole('button', { name: 'Show it here' }));
    expect(view.blocks()[view.ids().indexOf('b-testing') + 1]).toMatchObject({ kind: 'evidence', source: 'test_report' });
    expect(screen.queryByRole('button', { name: 'Show it here' })).not.toBeInTheDocument();
  });

  it('adds another of the same kind on Ctrl+Enter; a Section after its own blocks', async () => {
    const view = renderEditor(draft115b(), { open: 's-code' });
    await view.user.click(screen.getByRole('textbox', { name: 'Section title' }));
    await view.user.keyboard('{Control>}{Enter}{/Control}');
    const at = view.ids().indexOf('s-team') - 1;
    expect(view.blocks()[at]).toMatchObject({ kind: 'section', title: '' });
    expect(view.ids()[at - 1]).toBe('b-testing');
  });
});

describe('edits after answers', () => {
  const published = () => draft115b();
  const answers = { 'b-demo': 5, 'b-ai-tools': 4, 'b-sponsor-satisfaction': 2 };

  it('says how many teams answered a block', () => {
    const { row } = renderEditor(draft115b(), { published: published(), answers });
    expect(row('b-demo')).toHaveTextContent('5 teams answered');
    expect(row('b-testing')).not.toHaveTextContent('answered');
  });

  it('puts an answered question back as it was, and focus in it', async () => {
    const edited = draft115b().map((b) => (b.id === 'b-sponsor-satisfaction' ? { ...b, max: 10 } as QuestionBlock : b));
    const view = renderEditor(edited, { published: published(), answers });
    await view.user.click(screen.getByRole('button', { name: 'Edit Sponsor satisfaction' }));
    await view.user.click(screen.getByRole('button', { name: 'Put it back as it was' }));
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveFocus();
  });

  it('says what is asked of each teammate when the team has the one person', () => {
    renderEditor(checkin(), { use: 'assignment', people: [] });
    expect(screen.getAllByText('An answer for each teammate. Tidepool has one person.').length).toBeGreaterThan(0);
  });

  it('counts the students of an assignment each student fills in', () => {
    renderEditor(checkin(), { use: 'assignment', published: checkin(), answers: { 'c-hours': 1 }, unit: 'student' });
    expect(screen.getByText('1 student answered')).toBeInTheDocument();
  });

  it('leaves a line where a removed question was, and puts it back', async () => {
    const without = draft115b().filter((b) => b.id !== 'b-ai-tools' && b.id !== 'b-dod');
    const view = renderEditor(without, { published: published(), answers });
    expect(view.row('e-attendance')).toHaveTextContent('Use of AI tools is removed. 4 teams answered it: their answers are kept');
    expect(view.row('b-style-guides')).toHaveTextContent('Definition of Done is removed. Nobody had answered it.');
    await view.user.click(screen.getByRole('button', { name: 'Put back Use of AI tools' }));
    expect(view.ids()).toEqual(draft115b().map((b) => b.id).filter((id) => id !== 'b-dod'));
    expect(screen.getByRole('button', { name: 'Edit Use of AI tools' })).toHaveFocus();
  });

  it('marks an edit that touches answers, and takes it back', async () => {
    const edited = draft115b().map((b) => (b.id === 'b-sponsor-satisfaction' ? { ...b, max: 10 } as QuestionBlock : b));
    const view = renderEditor(edited, { published: published(), answers });
    expect(view.row('b-sponsor-satisfaction')).toHaveTextContent('2 teams answered when it was 1 to 5');
    await view.user.click(screen.getByRole('button', { name: 'Edit Sponsor satisfaction' }));
    await view.user.click(screen.getByRole('button', { name: 'Put it back as it was' }));
    expect(question(view.blocks(), 'b-sponsor-satisfaction').max).toBe(5);
    expect(screen.getByRole('textbox', { name: 'Highest' })).toHaveValue('5');
  });

  it('marks what is new and what is reworded', () => {
    const edited = draft115b().map((b) => (b.id === 'b-demo' ? { ...b, question: 'The demo' } as QuestionBlock : b));
    const { row } = renderEditor([...edited, q({ id: 'new', answered_by: ['review_ta'] })], { published: published(), answers });
    expect(row('b-demo')).toHaveTextContent('Reworded');
    expect(row('new')).toHaveTextContent('New');
  });
});

describe('a description template', () => {
  it('offers its five kinds, and adds a prompt asked once with nobody named', async () => {
    const { user, blocks } = renderEditor([q({ id: 'a', question: 'Goals' })], { use: 'project_description', team: null });
    await user.click(screen.getAllByRole('button', { name: 'Add a block' })[0]);
    expect(screen.getAllByRole('menuitem').map((m) => m.getAttribute('aria-label') ?? m.textContent)).toEqual([
      expect.stringContaining('Section'), expect.stringContaining('Short answer'), expect.stringContaining('Long answer'),
      expect.stringContaining('Choice'), expect.stringContaining('Text'),
    ]);
    await pick(user, 'Short answer');
    expect(blocks()[1]).toMatchObject({ kind: 'short_answer', asked: 'once' });
    expect(blocks()[1]).not.toHaveProperty('answered_by');
  });

  it('says a removed prompt is gone, and nothing of answers', () => {
    renderEditor([q({ id: 'a', question: 'Goals' })], {
      use: 'project_description', team: null, published: [q({ id: 'a', question: 'Goals' }), q({ id: 'b', question: 'Risks' })],
    });
    expect(screen.getByText('Risks').closest('.fb-gone')).toHaveTextContent('Risks is removed. Put it back');
  });
});
