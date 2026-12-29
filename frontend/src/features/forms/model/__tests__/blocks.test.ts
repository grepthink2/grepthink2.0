import {
  blankBlock, canMove, counts, dropAt, groups, isQuestion, move, nameOf, newId, ownerOf, range, runs, summary, whereabouts,
  withKind,
} from '../blocks';
import { FIXED_SCORES } from '../fixedScores';
import { KIND_ABOUT, KIND_LABEL, ROLE_LABEL, SOURCE_LABEL } from '../labels';
import { LIMITS } from '../limits';
import type { Block, QuestionBlock } from '../types';
import { checkin, data, draft115b, q, question, worksheet } from './sample';

const ids = (blocks: Block[]) => blocks.map((b) => b.id);
const section = (id: string, title = id): Block => ({ id, kind: 'section', title, intro_md: '' });
const a = q({ id: 'a' });
const b = q({ id: 'b' });
const c = q({ id: 'c' });
/** An opening of one, then two Sections. */
const small: Block[] = [a, section('S'), b, section('T'), c];

it('has the sample’s limits and labels', () => {
  expect(LIMITS).toMatchObject({
    blocks: data.limits.blocks_max, question: data.limits.question_max, markdown: data.limits.markdown_max,
    optionsMin: data.limits.options_min, optionsMax: data.limits.options_max, option: data.limits.option_max,
    steps: data.limits.number_steps,
  });
  expect(data.block_kinds.map((k) => [k.kind, k.label, k.about]))
    .toEqual(Object.keys(KIND_LABEL).map((k) => [k, KIND_LABEL[k as Block['kind']], KIND_ABOUT[k as Block['kind']]]));
  expect(ROLE_LABEL).toEqual(Object.fromEntries(data.answered_by.map((r) => [r.value, r.label])));
  expect(SOURCE_LABEL).toEqual(Object.fromEntries(Object.entries(data.evidence_sources).map(([k, s]) => [k, s.label])));
});

describe('grouping', () => {
  it('groups blocks under their Section, and the first ones under none', () => {
    const gs = groups(checkin());
    expect(gs.map((g) => [g.section?.id ?? null, g.items.length])).toEqual([[null, 6], ['s-teammates', 1]]);
    expect(groups([])).toEqual([]);
    expect(groups([section('S')])).toEqual([{ section: section('S'), items: [] }]);
  });

  it('finds the group of a block and of a Section', () => {
    expect(ownerOf(small, 'a')?.section).toBeNull();
    expect(ownerOf(small, 'b')?.section?.id).toBe('S');
    expect(ownerOf(small, 'T')?.items).toEqual([c]);
    expect(ownerOf(small, 'gone')).toBeUndefined();
  });

  it('makes one run of neighbouring per-member Numbers and Short answers', () => {
    const [run, ...rest] = runs(FIXED_SCORES.slice(1));
    expect(rest).toEqual([]);
    expect('columns' in run && run.columns.map(nameOf)).toEqual(['Product', 'Team', 'Scrum', 'Overall', 'Note']);
  });

  it('leaves a lone per-member Number as a block', () => {
    const lone = q({ id: 'n', kind: 'number', asked: 'each_member' });
    expect(runs([a, lone, b])).toEqual([{ block: a }, { block: lone }, { block: b }]);
  });

  it('counts Sections and questions', () => {
    expect(counts(worksheet())).toEqual({ sections: 8, questions: 17 });
  });
});

describe('moving', () => {
  it('moves a block past a heading into the neighbouring Section', () => {
    const up = move(small, 'b', 'up');
    expect(ids(up)).toEqual(['a', 'b', 'S', 'T', 'c']);
    expect(ownerOf(up, 'b')?.section).toBeNull();
    const down = move(small, 'b', 'down');
    expect(ownerOf(down, 'b')?.section?.id).toBe('T');
    expect(ids(small)).toEqual(['a', 'S', 'b', 'T', 'c']);
  });

  it('moves a Section with its blocks, and not past the opening', () => {
    expect(ids(move(small, 'T', 'up'))).toEqual(['a', 'T', 'c', 'S', 'b']);
    expect(ids(move(small, 'S', 'down'))).toEqual(['a', 'T', 'c', 'S', 'b']);
    expect(canMove(small, 'S', 'up')).toBe(false);
    expect(canMove(small, 'T', 'down')).toBe(false);
    expect(move(small, 'S', 'up')).toBe(small);
  });

  it('cannot move the first block up or the last down', () => {
    expect(canMove(small, 'a', 'up')).toBe(false);
    expect(canMove(small, 'c', 'down')).toBe(false);
    expect(canMove(small, 'a', 'down')).toBe(true);
    expect(canMove(small, 'gone', 'down')).toBe(false);
    // First and last on the form are Sections here: each is held by its neighbours alone.
    expect(canMove([section('S'), a, section('T')], 'S', 'up')).toBe(false);
    expect(canMove([section('S'), a, section('T')], 'T', 'down')).toBe(false);
  });

  it('drops a Section with its blocks before another block, and never inside itself', () => {
    expect(ids(dropAt(small, 'T', 'S'))).toEqual(['a', 'T', 'c', 'S', 'b']);
    expect(ids(dropAt(small, 'S', null))).toEqual(['a', 'T', 'c', 'S', 'b']);
    expect(dropAt(small, 'S', 'b')).toBe(small);
    expect(dropAt(small, 'S', 'S')).toBe(small);
  });

  it('drops a block, and leaves the form alone when either block is gone', () => {
    expect(ids(dropAt(small, 'c', 'a'))).toEqual(['c', 'a', 'S', 'b', 'T']);
    expect(ids(dropAt(small, 'a', null))).toEqual(['S', 'b', 'T', 'c', 'a']);
    expect(dropAt(small, 'a', 'gone')).toBe(small);
    expect(dropAt(small, 'gone', 'a')).toBe(small);
  });
});

describe('saying what a block is', () => {
  it('says where a block is', () => {
    const code = [section('s', 'Code'), a, b, q({ id: 'x', question: 'Testing & CI/CD' }), c, q({ id: 'd' })];
    expect(whereabouts(code, 'x')).toBe('Testing & CI/CD, 3 of 5 in Code');
    expect(whereabouts(draft115b(), 's-demo')).toBe('Demo, section 2 of 9');
    expect(whereabouts(checkin(), 'c-hours')).toBe('Hours you worked on the project this week, 3 of 6 in the opening');
    expect(whereabouts(small, 'gone')).toBe('');
  });

  it('names a block, and one with no name yet', () => {
    expect(nameOf(section('s', ' '))).toBe('Untitled section');
    expect(nameOf(q({ question: '' }))).toBe('Untitled question');
    expect(nameOf({ id: 't', kind: 'text', body_md: 'Hello' })).toBe('Text');
    expect(nameOf({ id: 'e', kind: 'evidence', source: 'attendance' })).toBe('TA meeting attendance');
  });

  it('summarises a block', () => {
    const draft = draft115b();
    expect(summary(FIXED_SCORES[1], 'final_review')).toBe('Number, 1.0 to 5.0 · For each team member · Meeting TA');
    expect(summary(question(draft, 'b-demo'), 'final_review')).toBe('Long answer · Once · Review TA · Required');
    expect(summary(question(draft, 'b-sponsor-criteria'), 'final_review')).toBe('Choice, one · Once · Review TA · Required');
    expect(summary(question(checkin(), 'c-blockers'), 'assignment')).toBe('Choice, several · Once');
    expect(summary(question(checkin(), 'c-hours'), 'assignment')).toBe('Number, 0 to 40 h · Once · Required');
    expect(summary({ id: 't', kind: 'text', body_md: '' }, 'assignment')).toBe('Text · nothing to answer');
    expect(summary({ id: 'e', kind: 'evidence', source: 'burnup' }, 'final_review')).toBe('From GrepThink · nothing to answer');
    expect(summary(section('s'), 'final_review')).toBe('Section');
    expect(summary(q(), 'final_review')).toBe('Long answer · Once');
  });

  it('gives a range with a side missing', () => {
    expect(range(q({ kind: 'number', max: 5, step: 0.1 }))).toBe('… to 5.0');
  });
});

describe('making', () => {
  it('a new question copies who answers from the one above, and how often', () => {
    const like = q({ kind: 'number', answered_by: ['meeting_ta', 'instructor'], asked: 'each_member', min: 0, max: 40, step: 0.5, unit: 'h' });
    const next = blankBlock('number', like, 'final_review') as QuestionBlock;
    expect(next).toMatchObject({
      question: '', required: false, team_note_md: '', answered_by: ['meeting_ta', 'instructor'], asked: 'each_member',
      min: 0, max: 40, step: 0.5, unit: 'h',
    });
    expect(next.answered_by).not.toBe(like.answered_by);
    expect(blankBlock('long_answer', like, 'final_review')).not.toHaveProperty('min');
    expect(blankBlock('long_answer', undefined, 'final_review')).toMatchObject({ answered_by: ['review_ta'], asked: 'once' });
  });

  it('a question of an assignment has no roles and no note', () => {
    const next = blankBlock('short_answer', undefined, 'assignment');
    expect(next).not.toHaveProperty('answered_by');
    expect(next).not.toHaveProperty('team_note_md');
  });

  it('makes each kind that asks nothing', () => {
    expect(blankBlock('section', undefined, 'assignment')).toMatchObject({ kind: 'section', title: '', intro_md: '' });
    expect(blankBlock('text', undefined, 'assignment')).toMatchObject({ kind: 'text', body_md: '' });
    expect(blankBlock('evidence', undefined, 'final_review')).toMatchObject({ kind: 'evidence', source: 'sprint_report' });
    expect(isQuestion(blankBlock('choice', undefined, 'assignment'))).toBe(true);
  });

  it('changing kind keeps the old kind’s settings and gives the new one its own', () => {
    const number = q({ kind: 'number', min: 0, max: 40, step: 0.5, unit: 'h' });
    const long = withKind(number, 'long_answer');
    expect(long).toMatchObject({ kind: 'long_answer', min: 0, max: 40, placeholder: '' });
    expect(withKind(long, 'number')).toMatchObject({ min: 0, max: 40, step: 0.5, unit: 'h' });
    const choice = withKind(number, 'choice');
    expect(choice.options).toHaveLength(2);
    expect(choice.multiple).toBe(false);
    expect(withKind(withKind(choice, 'number'), 'choice').options).toEqual(choice.options);
    expect(withKind(q({ options: [] }), 'choice').options).toHaveLength(2);
    expect(withKind(q(), 'number')).toMatchObject({ min: 1, max: 5, step: 1, unit: '' });
  });

  it('makes ids that fit ^[A-Za-z0-9_-]{1,40}$ and do not repeat', () => {
    const made = Array.from({ length: 1000 }, newId);
    expect(new Set(made).size).toBe(1000);
    made.forEach((id) => expect(id).toMatch(/^[A-Za-z0-9_-]{1,40}$/));
  });
});

describe('a prompt of a description template', () => {
  it('starts asked once with nobody named, whatever is above it', () => {
    const like = { ...(blankBlock('short_answer', undefined, 'final_review') as QuestionBlock), asked: 'each_member' as const };
    const b = blankBlock('long_answer', like, 'project_description');
    expect(b).toMatchObject({ asked: 'once' });
    expect(b).not.toHaveProperty('answered_by');
    expect(b).not.toHaveProperty('team_note_md');
    expect(summary({ ...b, required: true } as QuestionBlock, 'project_description')).toBe('Long answer · Required');
  });
});
