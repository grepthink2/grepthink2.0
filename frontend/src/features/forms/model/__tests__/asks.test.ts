/** What a form asks, an outline read, the four marks, the fixed scores, and answers. */
import { answerInWords, isEmpty, keyOf, missingRequired, numberProblem, parseNumber, toMap } from '../answers';
import { isQuestion } from '../blocks';
import { FIXED_SCORES } from '../fixedScores';
import { asked, evidenceFor, guideOf, load, studentsRead } from '../load';
import { fourMarks } from '../marks';
import { readOutline } from '../outline';
import type { Block } from '../types';
import { checkin, draft115b, q, question, sampleScores, TIDEPOOL, worksheet } from './sample';

it('has the sample’s fixed scores', () => {
  expect(FIXED_SCORES).toEqual(sampleScores());
});

describe('what a form asks', () => {
  it('counts what each role is asked for a team of four, the fixed scores included', () => {
    expect(load([...FIXED_SCORES, ...draft115b()], 4)).toEqual([
      { role: 'meeting_ta', questions: 4, answers: 16 },
      { role: 'review_ta', questions: 21, answers: 33 },
      { role: 'instructor', questions: 3, answers: 9 },
    ]);
  });

  it('counts what an assignment asks of one student, and of one with nobody to answer about', () => {
    expect(asked(checkin(), 3)).toBe(8);
    expect(asked(checkin(), 0)).toBe(5);
  });

  it('a student sees only questions that have a note', () => {
    expect(studentsRead(draft115b()).map((b) => b.id)).toEqual(['b-demo', 'b-testing', 'b-sponsor-criteria']);
    expect(studentsRead([q({ team_note_md: '  ' })])).toEqual([]);
  });

  it('builds the guide by Section, and null without a note', () => {
    const draft = draft115b();
    const guide = guideOf('Final review form', [q({ team_note_md: 'Come early.' }), ...draft]);
    expect(guide?.title).toBe('Final review form');
    expect(guide?.sections.map((s) => [s.title, s.items.map((i) => i.question)])).toEqual([
      [null, ['How did it go?']],
      ['Demo', ['Demo walkthrough']],
      ['Code', ['Testing & CI/CD']],
      ['Sponsor', ['Did the product meet the sponsor\'s acceptance criteria?']],
    ]);
    expect(guide?.sections[1].items[0]).toEqual({
      question: 'Demo walkthrough', note_md: question(draft, 'b-demo').team_note_md,
    });
    expect(guideOf('Final review form', worksheet())).toBeNull();
  });

  it('suggests the test report for "Testing & CI/CD" and nothing once its Section shows it', () => {
    const draft = draft115b();
    const testing = question(draft, 'b-testing');
    expect(evidenceFor(draft, testing)).toBe('test_report');
    const at = draft.indexOf(testing);
    const shown: Block[] = [...draft.slice(0, at), { id: 'e', kind: 'evidence', source: 'test_report' }, ...draft.slice(at)];
    expect(evidenceFor(shown, testing)).toBeNull();
    expect(evidenceFor(draft, question(draft, 'b-comments'))).toBeNull();
    expect(evidenceFor(draft, question(draft, 'b-contrib-member'))).toBeNull();
    expect(evidenceFor(draft, draft[0])).toBeNull();
  });
});

describe('an outline', () => {
  const lines = (text: string) => readOutline(text).map((l) => [l.as, l.text]);

  it('reads an outline', () => {
    const example = `Product
  - What did the team ship?
  - Does it hold up on a phone?
Code
  - How is it organized?
  - Is there one test per story?
Sponsor
  - What did the sponsor say?`;
    const read = readOutline(example);
    expect(read.filter((l) => l.as === 'section').map((l) => l.text)).toEqual(['Product', 'Code', 'Sponsor']);
    expect(read.filter((l) => l.as === 'long_answer')).toHaveLength(5);
    expect(read[1].text).toBe('What did the team ship?');
  });

  it('reads every line of unmarked text as a question', () => {
    expect(lines('What shipped?\n\nWhat broke?\r\n')).toEqual([['long_answer', 'What shipped?'], ['long_answer', 'What broke?']]);
  });

  it('reads headings, numbers and bullets, and drops their marks', () => {
    expect(lines('## Code:\n1. Is it tested?\n2) Who reviews?\n• Anything else?\n-\n-----\n')).toEqual([
      ['section', 'Code'], ['long_answer', 'Is it tested?'], ['long_answer', 'Who reviews?'], ['long_answer', 'Anything else?'],
    ]);
  });

  it('reads plain lines under a heading as its questions', () => {
    expect(lines('# Product\nWhat did the team ship?')).toEqual([['section', 'Product'], ['long_answer', 'What did the team ship?']]);
  });

  it('keeps what only looks like a mark', () => {
    expect(lines('3.5 hours of work?\n*Why* now?')).toEqual([['long_answer', '3.5 hours of work?'], ['long_answer', '*Why* now?']]);
  });
});

describe('the four marks', () => {
  it('escapes a heading, a list, a quote, a table row and a strike, and leaves the four marks', () => {
    expect(fourMarks('# Title')).toBe('\\# Title');
    expect(fourMarks('- one\n2. two')).toBe('\\- one\n2\\. two');
    expect(fourMarks('> said')).toBe('\\> said');
    expect(fourMarks('| a | b |')).toBe('\\| a \\| b \\|');
    expect(fourMarks('~~gone~~')).toBe('\\~\\~gone\\~\\~');
    const marks = '**bold**, *italics*, `a | b ~~c~~` and [a link](https://example.edu/~tide)\n\nAnother paragraph';
    expect(fourMarks(marks)).toBe(marks);
  });
});

describe('answers', () => {
  const score = q({ kind: 'number', min: 1, max: 5, step: 0.1 });
  const hours = question(checkin(), 'c-hours');

  it('parses a number on its step and range', () => {
    expect(parseNumber('4.3', score)).toBe(4.3);
    expect(parseNumber(' 5 ', score)).toBe(5);
    ['4,5', 'abc', '5.1', '0.9', '', '1e0', '4.35', '.'].forEach((text) => expect(parseNumber(text, score)).toBeNull());
    expect(parseNumber('7.5', hours)).toBe(7.5);
    expect(parseNumber('7.3', hours)).toBeNull();
    expect(parseNumber('-3', q({ kind: 'number', min: -5, max: 5, step: 1 }))).toBe(-3);
    // A draft whose range is not set yet.
    expect(parseNumber('12', q({ kind: 'number' }))).toBe(12);
  });

  it('takes every tenth of a score', () => {
    for (let n = 10; n <= 50; n += 1) expect(parseNumber((n / 10).toFixed(1), score)).toBe(n / 10);
  });

  it('says what is wrong with a number', () => {
    expect(numberProblem('9', score)).toBe('Use 1.0 to 5.0');
    expect(numberProblem('4,5', hours)).toBe('Use 0 to 40 h');
    expect(numberProblem('7.3', hours)).toBe('Use steps of 0.5');
    expect(numberProblem('7.3', q({ kind: 'number' }))).toBe('Use steps of 1');
    expect(numberProblem('7.5', hours)).toBeNull();
    expect(numberProblem(' ', hours)).toBeNull();
  });

  it('keys an answer by its block, role and person', () => {
    expect(keyOf({ block_id: 'b', role: 'review_ta', subject_id: 'u-1' })).toBe('b|review_ta|u-1');
    expect(toMap([{ block_id: 'b', role: null, subject_id: null, value: 3 }])).toEqual({ 'b||': 3 });
  });

  it('knows an empty answer', () => {
    [null, undefined, '', '  ', []].forEach((v) => expect(isEmpty(v)).toBe(true));
    [0, 'a', ['o']].forEach((v) => expect(isEmpty(v)).toBe(false));
  });

  it('puts an answer in words', () => {
    const choice = question(checkin(), 'c-blockers');
    expect(answerInWords(score, 4)).toBe('4.0');
    expect(answerInWords(hours, 7.5)).toBe('7.5 h');
    expect(answerInWords(choice, ['o-access', 'o-scope'])).toBe('Access to the sponsor\'s systems, Changing scope');
    expect(answerInWords(choice, 'o-none')).toBe('Nothing this week');
    expect(answerInWords({ ...choice, options: undefined }, 'o-none')).toBe('o-none');
    expect(answerInWords(q(), 'As typed')).toBe('As typed');
    expect(answerInWords(q(), ['a', 'b'])).toBe('a, b');
    expect(answerInWords(q(), null)).toBe('');
  });

  it('finds required questions left empty, once per person where asked for each', () => {
    const each = q({ id: 'each', required: true, asked: 'each_member', answered_by: ['meeting_ta', 'review_ta'] });
    const once = q({ id: 'once', required: true, answered_by: ['review_ta'] });
    const optional = q({ id: 'optional', answered_by: ['review_ta'] });
    const blocks = [once, each, optional];
    const people = TIDEPOOL.slice(0, 2);
    const missing = missingRequired(blocks, { 'each|review_ta|u-1': 'Yes' }, people, ['review_ta']);
    expect(missing.map(keyOf)).toEqual(['once|review_ta|', 'each|review_ta|u-2']);
    expect(missingRequired(blocks, {}, [], ['meeting_ta'])).toEqual([]);
    // A text that reads as no number is not an answer yet.
    const number = q({ kind: 'number', required: true, min: 1, max: 5 });
    expect(missingRequired([number], { 'q||': '4,5' }, [], null)).toHaveLength(1);
    expect(missingRequired([number], { 'q||': 4 }, [], null)).toEqual([]);
    const required = checkin().filter(isQuestion).filter((b) => b.required).map((b) => `${b.id}||`);
    expect(missingRequired(checkin(), {}, people, null).map(keyOf)).toEqual(required);
  });
});
