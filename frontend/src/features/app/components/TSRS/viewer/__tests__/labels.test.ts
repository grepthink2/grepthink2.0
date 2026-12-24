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

  it('add "reworded" to a close call from 70% up, and nothing below', () => {
    const pair = pairKey('b-ana-ben', 'b-cai-ben');
    const own = { label: 'own', percent: null, match: null };
    expect(labelsWith(TEAM_B, new Map()).get('b-ana-ben')).toMatchObject(own);
    expect(labelsWith(TEAM_B, new Map([[pair, 0.69]])).get('b-ana-ben')).toMatchObject(own);
    expect(labelsWith(TEAM_B, new Map([[pair, 0.7]])).get('b-ana-ben')).toEqual({
      id: 'b-ana-ben', label: 'reworded', percent: 71, sure: 0.7, group: null, match: 'b-cai-ben',
    });
  });

  it.each([0, 0.69, 0.7, 1])('leave every label the words gave, with its match and percentage (%s)', (sameText) => {
    for (const { team, question } of both) {
      const answers = answersOf(team, question);
      const everyPair = new Map(answers.flatMap((a) => answers.map((b) => [pairKey(a.id, b.id), sameText] as const)));
      const now = new Map(labelTeam(answers, namesOf(team), everyPair).map((l) => [l.id, l]));
      for (const label of labelTeam(answers, namesOf(team))) if (label.label !== 'own') expect(now.get(label.id)).toEqual(label);
    }
  });

  it('say nothing about a pair that is no close call', () => {
    const names = new Set<string>();
    const a = prepareText('Wrote the whole login page and its tests', names);
    const b = prepareText('Planned a survey for the second user study', names);
    expect(comparePair(a, b, 1)).toEqual({ label: 'own', percent: 0 });
  });

  it('say how sure the check is only of what it added', () => {
    const everyPair = (team: CaseTeam) =>
      new Map(team.entries.flatMap((a) => team.entries.map((b) => [pairKey(a.id, b.id), 0.93] as const)));
    const sureOf = (team: CaseTeam, id: string) => labelsWith(team, everyPair(team)).get(id)!.sure;
    expect([sureOf(TEAM_A, 'a-ana-ana'), sureOf(TEAM_A, 'a-dee-cai')]).toEqual([undefined, undefined]);
    expect(sureOf(TEAM_B, 'b-ana-ben')).toBe(0.93);
  });
});
