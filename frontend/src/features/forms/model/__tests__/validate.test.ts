import messages from '../messages.json';
import type { Block } from '../types';
import { badLink, errorsOf, firstError, optionErrors, publishErrors } from '../validate';
import { checkin, data, draft115b, q, withErrors, worksheet } from './sample';

const long = 'x'.repeat(2001);

it('the errors case has exactly its four errors', () => {
  expect(publishErrors(withErrors()).map((e) => [e.block_id, e.message]))
    .toEqual(data.cases.draft_with_errors.errors.map((e) => [e.block, e.message]));
});

it('the 115B draft has none', () => {
  expect(publishErrors(draft115b())).toEqual([]);
  expect(publishErrors(worksheet())).toEqual([]);
  expect(publishErrors(checkin())).toEqual([]);
});

it('a form with no question has one error, on no block', () => {
  const none = { block_id: null, field: 'form', message: messages.no_question };
  expect(publishErrors([])).toEqual([none]);
  expect(publishErrors([{ id: 't', kind: 'text', body_md: 'Read this.' }])).toEqual([none]);
});

it('a link without http is an error on its own field', () => {
  const bad = 'See [the guide](example.edu/guide).';
  expect(errorsOf(q({ guidelines_md: bad }))).toEqual({ guidelines_md: messages.link });
  expect(errorsOf(q({ team_note_md: bad }))).toEqual({ team_note_md: messages.link });
  expect(errorsOf({ id: 's', kind: 'section', title: 'Code', intro_md: bad })).toEqual({ intro_md: messages.link });
  expect(errorsOf({ id: 't', kind: 'text', body_md: bad })).toEqual({ body_md: messages.link });
  expect(badLink('[a](https://example.edu) and [b](javascript:alert(1))')).toBe(true);
  expect(badLink('[a](HTTP://example.edu) and [not a link]')).toBe(false);
});

it('finds what is missing or too long', () => {
  const blocks: [Block, object][] = [
    [{ id: 's', kind: 'section', title: ' ', intro_md: long }, { title: messages.title_empty, intro_md: messages.markdown_long }],
    [{ id: 't', kind: 'text', body_md: ' ' }, { body_md: messages.text_empty }],
    [{ id: 'e', kind: 'evidence', source: 'burnup' }, {}],
    [q({ question: 'x'.repeat(201) }), { question: messages.question_long }],
    [q({ question: 'x'.repeat(200) }), {}],
    [q({ kind: 'number' }), { range: messages.range }],
    [q({ kind: 'number', min: null, max: 5, step: 1, unit: '' }), { range: messages.range }],
    [q({ kind: 'choice' }), { options: messages.options_few }],
  ];
  blocks.forEach(([b, errors]) => expect(errorsOf(b)).toEqual(errors));
  expect(firstError(blocks[0][0])).toBe(messages.title_empty);
  expect(firstError(q())).toBeUndefined();
});

it('does not hold a question to the settings of a kind it used to have', () => {
  expect(errorsOf(q({ kind: 'long_answer', min: 5, max: 1, options: [] }))).toEqual({});
});

it('says which option repeats another', () => {
  expect(optionErrors([{ id: '1', label: 'Yes' }, { id: '2', label: 'No' }, { id: '3', label: ' yes ' }]))
    .toEqual({ message: messages.options_same, at: '3' });
  expect(optionErrors([{ id: '1', label: 'Yes' }, { id: '2', label: 'No' }])).toBeNull();
});
