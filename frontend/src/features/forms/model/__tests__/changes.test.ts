import { move } from '../blocks';
import { changesInWords, changesOf, orderChanged, touches } from '../changes';
import type { Block, QuestionBlock } from '../types';
import { data, draft115b, q, question } from './sample';

const sample = data.cases.review_form_published_with_answers;

/** The sample's published blocks: its draft with every listed change taken back. */
function published(): Block[] {
  let out = draft115b();
  sample.changes.forEach((c) => {
    if (c.change === 'added') out = out.filter((b) => b.id !== c.block);
    if (c.change === 'reworded') question(out, c.block).question = c.was as string;
    if (c.change === 'range') Object.assign(question(out, c.block), c.was);
    if (c.change === 'options') {
      const b = question(out, c.block);
      b.options = (c.was as string[]).map((label) => b.options?.find((o) => o.label === label) ?? { id: 'o-new', label });
    }
  });
  return out;
}
const draft = () => draft115b().filter((b) => b.id !== 'b-ai-tools');
const one = (was: Partial<QuestionBlock>, now: Partial<QuestionBlock>, teams = 3) => changesOf([q(was)], [q(now)], { q: teams });

it('finds each kind of change', () => {
  const changes = changesOf(published(), draft(), sample.answers_by_block);
  expect(changes.map((c) => [c.id, c.change, c.teams])).toEqual([
    ['b-testing', 'reworded', 5],
    ['b-sponsor-criteria', 'options', 5],
    ['b-sponsor-satisfaction', 'range', 2],
    ['b-sponsor-member', 'added', 0],
    ['b-ai-tools', 'removed', 4],
  ]);
  expect(changes.filter(touches).map((c) => c.id)).toEqual(['b-sponsor-criteria', 'b-sponsor-satisfaction', 'b-ai-tools']);
  expect(changes[1].line).toBe('when the options were Yes, No');
  expect(changes[2].line).toBe('when it was 1 to 10');
  expect(changes[4]).toMatchObject({ name: 'Use of AI tools', was: { id: 'b-ai-tools' } });
  expect(orderChanged(published(), draft())).toBe(false);
});

it('an edit touches answers only when a team answered and the answer’s shape changed', () => {
  const choice: Partial<QuestionBlock> = { kind: 'choice', options: [{ id: '1', label: 'Yes' }, { id: '2', label: 'No' }] };
  const shapes: [Partial<QuestionBlock>, Partial<QuestionBlock>, string, string][] = [
    [{}, { kind: 'number' }, 'kind', 'when it was a Long answer'],
    [{ kind: 'number', min: 1, max: 5, step: 1 }, { kind: 'number', min: 1, max: 5, step: 0.5 }, 'range', 'when it was 1 to 5'],
    [choice, { ...choice, multiple: true }, 'options', 'when they could pick one'],
    [{ ...choice, multiple: true }, choice, 'options', 'when they could pick several'],
    [{}, { asked: 'each_member' }, 'asked', 'when it was asked once'],
    [{ asked: 'each_member' }, {}, 'asked', 'when it was asked for each team member'],
    [{ answered_by: ['meeting_ta', 'review_ta'] }, { answered_by: ['review_ta'] }, 'answered_by',
      'when the Meeting TA and the Review TA answered it'],
  ];
  shapes.forEach(([was, now, change, line]) => {
    const [found] = one(was, now);
    expect(found).toMatchObject({ change, line });
    expect(touches(found)).toBe(true);
    expect(touches(one(was, now, 0)[0])).toBe(false);
  });
  const words: Partial<QuestionBlock>[] = [
    { question: 'Another wording' }, { guidelines_md: 'More' }, { team_note_md: 'Bring it' }, { required: true }, { placeholder: 'e.g.' },
  ];
  words.forEach((now) => expect(one({}, now).map(touches)).toEqual([false]));
});

it('takes the order of roles and of options for what it is', () => {
  expect(one({ answered_by: ['review_ta', 'instructor'] }, { answered_by: ['instructor', 'review_ta'] })).toEqual([]);
  const [yes, no] = [{ id: '1', label: 'Yes' }, { id: '2', label: 'No' }];
  expect(one({ kind: 'choice', options: [yes, no] }, { kind: 'choice', options: [no, yes] })[0].change).toBe('edited');
});

it('an option under a new id is another option', () => {
  const kind = 'choice';
  expect(one({ kind, options: [{ id: '1', label: 'Yes' }] }, { kind, options: [{ id: '9', label: 'Yes' }] })[0].change).toBe('options');
});

it('does not count what is left from another kind, or a setting written out empty', () => {
  expect(one({}, { min: 1, max: 5, unit: 'h', options: [], placeholder: '', team_note_md: '' })).toEqual([]);
  expect(one({ kind: 'number', unit: '' }, { kind: 'number', placeholder: 'left over' })).toEqual([]);
  expect(one({ kind: 'number' }, { kind: 'number', unit: 'h' })[0].change).toBe('edited');
});

it('finds edits to the blocks that ask nothing', () => {
  const was: Block[] = [
    { id: 's', kind: 'section', title: 'Code', intro_md: '' }, { id: 's2', kind: 'section', title: 'Team', intro_md: '' },
    { id: 't', kind: 'text', body_md: 'One' }, { id: 'e', kind: 'evidence', source: 'burnup' },
  ];
  const now: Block[] = [
    { id: 's', kind: 'section', title: 'The code', intro_md: '' }, { id: 's2', kind: 'section', title: 'Team', intro_md: 'Hello' },
    { id: 't', kind: 'text', body_md: 'Two' }, { id: 'e', kind: 'evidence', source: 'attendance' },
  ];
  expect(changesOf(was, now, {}).map((c) => c.change)).toEqual(['reworded', 'edited', 'edited', 'edited']);
});

it('a move alone is an order change and no Change', () => {
  const now = move(draft115b(), 's-code', 'down');
  expect(changesOf(draft115b(), now, {})).toEqual([]);
  expect(orderChanged(draft115b(), now)).toBe(true);
  expect(orderChanged(draft115b(), draft115b())).toBe(false);
});

it('has nothing to compare before a first publish', () => {
  expect(changesOf(null, draft115b(), {})).toEqual([]);
  expect(orderChanged(null, draft115b())).toBe(false);
});

it('puts the changes in words', () => {
  const changes = changesOf(published(), draft(), {});
  expect(changesInWords(changes, false)).toBe('1 block added, 1 reworded, 2 changed, 1 removed');
  expect(changesInWords(changes, true)).toBe('1 block added, 1 reworded, 2 changed, 1 removed, order changed');
  expect(changesInWords([], true)).toBe('order changed');
  expect(changesInWords([], false)).toBe('');
  expect(changesInWords([changes[3], changes[3], changes[4]], false)).toBe('2 blocks added, 1 removed');
});

it('counts neither an option with no words yet nor spaces around a text', () => {
  const was = q({ id: 'c', kind: 'choice', question: 'Met?', multiple: false, options: [{ id: 'y', label: 'Yes' }, { id: 'n', label: 'No' }] });
  const now = { ...was, guidelines_md: ' ', options: [...(was.options ?? []), { id: 'x', label: '  ' }] } as typeof was;
  expect(changesOf([was], [now], { c: 3 })).toEqual([]);
  expect(changesOf([was], [{ ...now, options: [...(was.options ?? []), { id: 'x', label: 'Partly' }] } as typeof was], { c: 3 }))
    .toMatchObject([{ change: 'options', line: 'when the options were Yes, No' }]);
});
