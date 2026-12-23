/** The labels against teams and pairs with known answers: a change to a rule or a limit shows here. */
import { describe, expect, it } from 'vitest';
import type { TsrQuestion } from '@/lib/api';
import { closeCalls, comparePair, labelTeam, nameWords, pairKey, prepareText, type LabelledAnswer } from '../labels';
import cases from './fixtures/cases.json';
import calls from './fixtures/close-calls.json';
import { TEAM_A, TEAM_B, type CaseTeam } from './support';

const QUESTIONS: TsrQuestion[] = ['went_well', 'to_improve'];
const answersOf = (team: CaseTeam, question: TsrQuestion): LabelledAnswer[] =>
  team.entries.map((e) => ({ id: e.id, from: e.from, about: e.about, text: e[question] }));
const namesOf = (team: CaseTeam) => nameWords(team.people.map((p) => p.name));
const both = [TEAM_A, TEAM_B].flatMap((team) =>
  QUESTIONS.map((question) => ({ team, question, title: `${team.name}, ${question}` })),
);

describe('a team’s labels', () => {
  it.each(both)('are the known ones: $title', ({ team, question }) => {
    expect(labelTeam(answersOf(team, question), namesOf(team))).toEqual(team.expected[question]);
  });

  it.each(both)('come with the known close calls: $title', ({ team, question }) => {
    const known = calls.teams.find((t) => t.name === team.name)![question];
    const found = closeCalls(answersOf(team, question), namesOf(team));
    const inPercent = found.map((c) => ({ ...c, held: Math.round(c.held * 100) }));
    expect(inPercent.sort((x, y) => y.held - x.held)).toEqual(known);
  });
});

describe('a pair', () => {
  it.each(cases.pairs)('$what', ({ a, b, names, expected }) => {
    // As two people's answers about one teammate.
    const answers = [
      { id: 'one', from: 'p1', about: 'p3', text: a },
      { id: 'two', from: 'p2', about: 'p3', text: b },
    ];
    const labels = labelTeam(answers, nameWords(names));
    if (expected.label === 'short') expect(labels).toContainEqual(expect.objectContaining(expected));
    else for (const label of labels) expect(label).toMatchObject(expected);
  });
});

describe('the check’s answers', () => {
  const labelsWith = (team: CaseTeam, checks: Map<string, number>) =>
    new Map(labelTeam(answersOf(team, 'went_well'), namesOf(team), checks).map((l) => [l.id, l]));

  it.each([0, 0.5, 1])('leave shared and short answers as they are, whichever pairs they are about (%s)', (sameText) => {
    for (const { team, question } of both) {
      const answers = answersOf(team, question);
      const everyPair = new Map(answers.flatMap((a) => answers.map((b) => [pairKey(a.id, b.id), sameText] as const)));
      const settled = (labels: readonly { label: string }[]) => labels.filter((l) => l.label === 'shared' || l.label === 'short');
      expect(settled(labelTeam(answers, namesOf(team), everyPair))).toEqual(settled(team.expected[question]));
    }
  });

  it('make a close call reworded from 50% up, and own words below', () => {
    const pair = pairKey('b-ana-ben', 'b-cai-ben');
    const own = { label: 'own', percent: null, match: null };
    expect(labelsWith(TEAM_B, new Map()).get('b-ana-ben')).toMatchObject(own);
    expect(labelsWith(TEAM_B, new Map([[pair, 0.49]])).get('b-ana-ben')).toMatchObject(own);
    expect(labelsWith(TEAM_B, new Map([[pair, 0.5]])).get('b-ana-ben')).toEqual({
      id: 'b-ana-ben', label: 'reworded', percent: 71, sure: 0.5, group: null, match: 'b-cai-ben',
    });
  });

  it('take "reworded" away only when no other pair of the answer holds it', () => {
    const no = (...ids: string[]) => new Map(ids.map((id) => [pairKey(id, 'a-dee-cai'), 0.1]));
    expect(labelsWith(TEAM_A, no('a-ana-cai')).get('a-dee-cai')).toMatchObject({ label: 'reworded', match: 'a-ben-cai' });
    expect(labelsWith(TEAM_A, no('a-ana-cai', 'a-ben-cai', 'a-cai-cai')).get('a-dee-cai')).toMatchObject({ label: 'own', match: null });
  });

  it('say nothing about a pair that is no close call', () => {
    const names = new Set<string>();
    const a = prepareText('Wrote the whole login page and its tests', names);
    const b = prepareText('Planned a survey for the second user study', names);
    expect(comparePair(a, b, 1)).toEqual({ label: 'own', percent: 0 });
  });

  it('say how sure the check is only of what it decided', () => {
    const { entries } = TEAM_A;
    const everyPair = new Map(entries.flatMap((a) => entries.map((b) => [pairKey(a.id, b.id), 0.93] as const)));
    const sureOf = (id: string, checks: Map<string, number>) => labelsWith(TEAM_A, checks).get(id)!.sure;
    expect([sureOf('a-ana-ana', everyPair), sureOf('a-dee-cai', everyPair)]).toEqual([undefined, 0.93]);
    expect(sureOf('a-dee-cai', new Map())).toBeUndefined();
  });
});
