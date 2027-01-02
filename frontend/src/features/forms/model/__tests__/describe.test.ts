import { keyOf } from '../answers';
import { describe as write, missing, missingIn, readBack } from '../describe';
import type { AnswerMap, AnswerValue, Block } from '../types';
import { q } from './sample';

const key = (block_id: string) => keyOf({ block_id, role: null, subject_id: null });
const answers = (given: Record<string, AnswerValue>): AnswerMap =>
  Object.fromEntries(Object.entries(given).map(([id, value]) => [key(id), value]));
const section = (id: string, title: string, intro_md = ''): Block => ({ id, kind: 'section', title, intro_md });

/** GrepThink's start, as the server sends it (backend/app/forms/templates.py). */
const START: Block[] = [
  section('s-overview', 'Project Overview', 'A concise summary of the problem, goals, scope, and tools behind this project.'),
  q({ id: 'd-problem', question: 'Problem Statement' }),
  q({ id: 'd-goals', question: 'Project Goals' }),
  q({ id: 'd-scope', question: 'Scope of Work' }),
  q({ id: 'd-stack', kind: 'short_answer', question: 'Tech Stack' }),
];
const FOUR = { 'd-problem': 'Tides', 'd-goals': 'A map\n\n- of beaches', 'd-scope': 'The app', 'd-stack': 'React, Postgres' };

/** What Create Project wrote when its four prompts were fixed: descriptions like this are in the database. */
const wroteBefore = (problem: string, goals: string, scope: string, stack: string) => `### Project Overview

A concise summary of the problem, goals, scope, and tools behind this project.

#### Problem Statement

${problem || '{{what_are_you_solving}}'}


#### Project Goals

${goals || '{{project_goals}}'}


#### Scope of Work

${scope || '{{what_you_are_working_on}}'}


#### Tech Stack

${stack || '{{tech_stack}}'}


`;

const TWO: Block[] = [
  { id: 't', kind: 'text', body_md: 'Write for a future teammate.' },
  section('s1', 'Product', 'What and for whom.'),
  q({ id: 'who', question: 'Who is it for?', required: true }),
  q({
    id: 'where', kind: 'choice', question: 'Where does it run?', multiple: true, required: true,
    options: [{ id: 'w', label: 'Web' }, { id: 'm', label: 'iOS, Android' }, { id: 'd', label: 'Desktop' }],
  }),
  q({ id: 'one', kind: 'choice', question: 'Stage', multiple: false, options: [{ id: 'i', label: 'Idea' }, { id: 'p', label: 'Prototype' }] }),
  q({ id: 'n1', question: 'Notes' }),
  section('s2', 'Team'),
  q({ id: 'n2', question: 'Notes' }),
];

const tidy = (text: string) => text.trim().replace(/\n{3,}/g, '\n\n');

describe('describe', () => {
  it('writes today’s description for today’s four answers', () => {
    expect(write(START, answers(FOUR))).toBe(tidy(wroteBefore('Tides', 'A map\n\n- of beaches', 'The app', 'React, Postgres')));
  });

  it('is empty while nothing is answered', () => {
    expect(write(START, {})).toBe('');
    expect(write(START, answers({ 'd-problem': '  \n', 'd-goals': null }))).toBe('');
  });

  it('leaves out an empty optional question, and a Text block', () => {
    expect(write(TWO, answers({ who: ' Beachgoers ', n2: 'Four of us' })))
      .toBe('### Product\n\nWhat and for whom.\n\n#### Who is it for?\n\nBeachgoers\n\n### Team\n\n#### Notes\n\nFour of us');
  });

  it('writes a Choice as its labels', () => {
    const text = write(TWO, answers({ where: ['w', 'm', 'gone'], one: 'p' }));
    expect(text).toContain('#### Where does it run?\n\nWeb, iOS, Android\n\n#### Stage\n\nPrototype');
  });
});

describe('readBack', () => {
  it('reads back what it wrote', () => {
    const cases: [Block[], AnswerMap][] = [
      [START, answers(FOUR)],
      [START, answers({ 'd-scope': 'Only this' })],
      [TWO, answers({ who: 'Beachgoers\n\n### Not a section of ours\n\nand surfers', where: ['m', 'w'], one: 'i', n1: 'First', n2: 'Second' })],
      [TWO, answers({ n2: 'Second' })],
      [START, {}],
    ];
    cases.forEach(([blocks, values]) => expect(readBack(blocks, write(blocks, values))).toEqual({ values, fits: true }));
  });

  it('reads a description the old function wrote, tokens dropped', () => {
    expect(readBack(START, wroteBefore('p', '', 's', ''))).toEqual({ values: answers({ 'd-problem': 'p', 'd-scope': 's' }), fits: true });
    expect(readBack(START, wroteBefore('', '', '', ''))).toEqual({ values: {}, fits: true });
    expect(readBack(START, wroteBefore('p', 'g', 's', 't')).values)
      .toEqual(answers({ 'd-problem': 'p', 'd-goals': 'g', 'd-scope': 's', 'd-stack': 't' }));
  });

  it('drops a token wherever it stands, and leaves a person’s own double braces alone', () => {
    const text = write(START, answers({ 'd-problem': 'We render {{ name }} {{what_are_you_solving}}' }));
    expect(readBack(START, text).values).toEqual(answers({ 'd-problem': 'We render {{ name }}' }));
  });

  it('takes other spacing and line ends for the same', () => {
    const text = write(START, answers(FOUR)).replace('#### Problem Statement\n\n', '####  Problem Statement \n').replace(/\n/g, '\r\n');
    const read = readBack(START, text);
    expect(read.fits).toBe(true);
    expect(read.values[key('d-problem')]).toBe('Tides');
    expect(read.values[key('d-goals')]).toBe('A map\n\n- of beaches');
  });

  it('says it does not fit when a heading was renamed or text sits outside every prompt', () => {
    const text = write(START, answers(FOUR));
    [
      text.replace('#### Project Goals', '#### Our goals'),
      text.replace('### Project Overview', '### Overview'),
      text.replace('### Project Overview\n\n', ''),
      `Hello.\n\n${text}`,
      text.replace('behind this project.', 'behind this project.\n\nAnd more.'),
      text.replace('A concise summary', 'A summary'),
      '# Ours\n\nOur own words.',
    ].forEach((changed) => expect(readBack(START, changed).fits).toBe(false));
  });

  it('keeps the text under a renamed heading with the prompt above it', () => {
    const { values } = readBack(START, write(START, answers(FOUR)).replace('#### Project Goals', '#### Our goals'));
    expect(values[key('d-problem')]).toBe('Tides\n\n#### Our goals\n\nA map\n\n- of beaches');
  });

  it('finds prompts written in another order, and says it does not fit', () => {
    const read = readBack(START, '### Project Overview\n\n#### Tech Stack\n\nReact\n\n#### Project Goals\n\nA map');
    expect(read).toEqual({ values: answers({ 'd-stack': 'React', 'd-goals': 'A map' }), fits: false });
  });

  it('says it does not fit when an answer holds a #### line', () => {
    ['Tides\n#### Why\nThey turn', 'Tides\n#### Problem Statement\nagain', '#### Project Goals'].forEach((problem) => {
      const text = write(START, answers({ ...FOUR, 'd-problem': problem }));
      expect(readBack(START, text).fits).toBe(false);
    });
  });

  it('says it does not fit when two prompts of a Section share a heading', () => {
    const twins = [section('s', 'Plan'), q({ id: 'a', question: 'Notes' }), q({ id: 'b', question: 'Notes' })];
    const both = readBack(twins, write(twins, answers({ a: 'One', b: 'Two' })));
    expect(both).toEqual({ values: answers({ a: 'One', b: 'Two' }), fits: false });
    expect(readBack(twins, write(twins, answers({ b: 'Two' }))).fits).toBe(false);
  });

  it('says it does not fit when a Short answer has several lines, and joins them', () => {
    expect(readBack(START, wroteBefore('', '', '', '- React\n- Postgres')))
      .toEqual({ values: answers({ 'd-stack': '- React - Postgres' }), fits: false });
  });

  it('says it does not fit when a Choice says something else', () => {
    const text = write(TWO, answers({ where: ['w'], one: 'i' }));
    [text.replace('Web', 'Web, Watch'), text.replace('Web', 'Web, Web'), text.replace('Idea', 'Idea, Prototype')]
      .forEach((changed) => expect(readBack(TWO, changed).fits).toBe(false));
  });

  it('reads an introduction that has headings of its own', () => {
    const blocks = [section('s', 'Plan', 'Read this:\n\n#### How to\n\nBriefly.'), q({ id: 'a', question: 'Notes' })];
    expect(readBack(blocks, write(blocks, answers({ a: 'One' })))).toEqual({ values: answers({ a: 'One' }), fits: true });
  });
});

describe('what else a text may hold', () => {
  const options = [{ id: 'w', label: 'Web' }, { id: 'm', label: 'Mobile' }, { id: 'both', label: 'Web, Mobile' }];

  it('reads a single Choice whose label is two others, joined', () => {
    const blocks = [q({ id: 'c', kind: 'choice', question: 'Where?', options, multiple: false })];
    const given = answers({ c: 'both' });
    expect(readBack(blocks, write(blocks, given))).toEqual({ values: given, fits: true });
  });

  it('says it does not fit when several options can be read in two ways', () => {
    const blocks = [q({ id: 'c', kind: 'choice', question: 'Where?', options, multiple: true })];
    expect(readBack(blocks, write(blocks, answers({ c: ['both'] })))).toEqual({ values: answers({ c: ['both'] }), fits: false });
    expect(readBack(blocks, write(blocks, answers({ c: ['m', 'w'] })))).toEqual({ values: answers({ c: ['m', 'w'] }), fits: true });
  });

  it.each(['```', '~~~'])('leaves a prompt’s heading in fenced code (%s) where it is, and says it does not fit', (fence) => {
    const given = answers({ 'd-problem': `Example:\n${fence}md\n#### Project Goals\nnot one\n${fence}\nDone`, 'd-goals': 'A map' });
    expect(readBack(START, write(START, given))).toEqual({ values: given, fits: false });
  });

  it('still finds the prompts after a fence that is never closed', () => {
    const given = answers({ 'd-problem': 'Example:\n```\nx', 'd-goals': 'A map' });
    expect(readBack(START, write(START, given))).toEqual({ values: given, fits: true });
  });
});

describe('missingIn', () => {
  it('takes an answer under a heading two prompts of a Section share for either', () => {
    const blocks = [q({ id: 'a', question: 'Goals', required: false }), q({ id: 'b', question: 'Goals', required: true })];
    expect(missingIn(blocks, '#### Goals\n\nA map')).toEqual([]);
    expect(missingIn(blocks, 'Something else')).toEqual(['b']);
  });
});

describe('missing', () => {
  it('finds required questions left empty', () => {
    expect(missing(TWO, {})).toEqual(['who', 'where']);
    expect(missing(TWO, answers({ who: '  ', where: [] }))).toEqual(['who', 'where']);
    expect(missing(TWO, answers({ who: 'Us', where: ['w'] }))).toEqual([]);
    expect(missing(START, {})).toEqual([]);
  });
});
