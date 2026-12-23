/** A team's part of a TSR as the viewer uses it, and what lights up with a pick. */
import { describe, expect, it } from 'vitest';
import type { ApiAssignmentTsrEntry } from '@/lib/api';
import { pairKey } from '../labels';
import { byNewestDeadline, closeCallsOf, countOf, labelsOf, lateCount, makePart, sharedCount } from '../model';
import { endKey, litBy, litEnds, samePick, type Pick } from '../selection';
import { partOf, TEAM_A, TEAM_B, tsrRow } from './support';

const row = (from: string, about: string, more: Partial<ApiAssignmentTsrEntry> = {}): ApiAssignmentTsrEntry => ({
  tsr_id: `${from}-${about}`,
  evaluator_id: from,
  evaluator_name: from,
  evaluatee_id: about,
  evaluatee_name: about,
  percent_contribution: 50,
  positive_feedback: '',
  ...more,
});

describe('a part', () => {
  it('has everyone who gave or got an answer, and those who should have submitted, by name', () => {
    const part = makePart('p', 't', [row('Dee', 'Ana'), row('Dee', 'Omar')], [{ id: 'Cai', name: 'Cai' }, { id: 'Ana', name: 'Ana' }], 'Dee');
    expect(part.people.map((p) => p.name)).toEqual(['Ana', 'Cai', 'Dee', 'Omar']);
    expect(part.missing.map((p) => p.name)).toEqual(['Ana', 'Cai']);
    expect(part.submitted).toBe(1);
    expect(part.scrumMasterId).toBe('Dee');
  });

  it('counts the people who submitted late, not their answers', () => {
    const late = { submitted_at: '2026-11-14T01:00:00Z' };
    const early = { submitted_at: '2026-11-12T01:00:00Z', updated_at: '2026-11-14T01:00:00Z' };
    const part = makePart('p', 't', [row('Ana', 'Ben', late), row('Ana', 'Ana', late), row('Ben', 'Ana', early)], [], null);
    expect(lateCount(part, '2026-11-13T23:00:00Z')).toBe(1);
    expect(lateCount(part, null)).toBe(0);
  });

  it('counts texts of both questions, or of one', () => {
    const part = partOf(TEAM_A);
    expect(sharedCount(part)).toBe(16);
    expect(countOf(part, 'shared', {}, 'went_well')).toBe(10);
    expect(countOf(part, 'reworded')).toBe(1);
    expect(countOf(part, 'rest')).toBe(50 - 17);
  });

  it('leaves the names of the TSR’s people out of the comparison, the missing ones’ too', () => {
    const say = (name: string) => `${name} drew the map and joined it to our places`;
    const rows = [
      row('Ana', 'Cai', { positive_feedback: say('Maximiliana Oluwaseun Haddad Fitzgerald') }),
      row('Ben', 'Cai', { positive_feedback: say('') }),
    ];
    const labels = (missing: string) => labelsOf(makePart('p', 't', rows, [{ id: 'x', name: missing }], null), 'went_well');
    expect(labels('Maximiliana Oluwaseun Haddad Fitzgerald').get('Ana-Cai')).toMatchObject({ label: 'shared', percent: 100 });
    expect(labels('Somebody Else').get('Ana-Cai')).not.toMatchObject({ percent: 100 });
  });

  it('is compared once, and again only for new answers of the check', () => {
    const part = partOf(TEAM_B);
    expect(labelsOf(part, 'went_well')).toBe(labelsOf(part, 'went_well'));
    const [call] = closeCallsOf(part, 'went_well');
    const checks = new Map([[pairKey(call.a, call.b), 0.9]]);
    const checked = labelsOf(part, 'went_well', checks);
    expect(checked.get(call.a)!.label).toBe('reworded');
    expect(labelsOf(part, 'went_well', checks)).toBe(checked);
    expect(labelsOf(part, 'went_well').get(call.a)!.label).toBe('own');
  });
});

it('TSRs go by deadline, newest first, and one without a deadline last', () => {
  const [old, recent] = [tsrRow('1', 'TSR 1', '2026-10-01'), tsrRow('2', 'TSR 2', '2026-11-01')];
  const open = tsrRow('0', 'TSR 0', '2026-12-01', { due_at: null });
  expect([open, old, recent].sort(byNewestDeadline)).toEqual([recent, old, open]);
});

describe('what lights up', () => {
  const part = partOf(TEAM_A);
  const labels = labelsOf(part, 'went_well');
  const lit = (pick: Pick) => [...litBy(pick, part.entries, labels)].map((id) => id.replace('t4/a-', '')).sort();
  const line = (id: string) => ({ line: `t4/a-${id}` });

  it('with a shared line: its group, and the reworded answers that are closest to it', () => {
    expect(lit(line('ana-ana'))).toEqual(['ana-ana', 'ben-ana', 'cai-ana', 'dee-ana']);
    expect(lit(line('ben-cai'))).toEqual(['ana-cai', 'ben-cai', 'cai-cai', 'dee-cai']);
  });

  it('with a reworded line: its match and the match’s group', () => {
    expect(lit(line('dee-cai'))).toEqual(['ana-cai', 'ben-cai', 'cai-cai', 'dee-cai']);
  });

  it('with any other line, or a text pointed at in the section: that one', () => {
    expect(lit(line('ben-ben'))).toEqual(['ben-ben']);
    expect(lit({ ...line('ana-ana'), alone: true })).toEqual(['ana-ana']);
  });

  it('with a person: their answers on that side', () => {
    expect(lit({ person: 'dee', side: 'about' })).toEqual(['ana-dee', 'ben-dee', 'cai-dee', 'dee-dee', 'eli-dee']);
    expect(lit({ person: 'dee', side: 'from' })).toEqual(['dee-ana', 'dee-ben', 'dee-cai', 'dee-dee', 'dee-eli']);
  });

  it('and the names at its ends', () => {
    const ends = (pick: Pick) => [...litEnds(pick, litBy(pick, part.entries, labels), part.entries)].sort();
    expect(ends(line('ana-ana'))).toEqual(['about:ana', 'from:ana', 'from:ben', 'from:cai', 'from:dee']);
    expect(ends({ person: 'dee', side: 'about' })).toEqual([endKey('about', 'dee')]);
    expect(litEnds(null, new Set(), part.entries).size).toBe(0);
  });

  it('two picks are the same by who or what they are', () => {
    expect(samePick(line('a'), { ...line('a'), alone: true })).toBe(true);
    expect(samePick({ person: 'dee', side: 'about' }, { person: 'dee', side: 'from' })).toBe(false);
    expect(samePick({ person: 'dee', side: 'about' }, line('dee'))).toBe(false);
    expect(samePick(null, null)).toBe(false);
  });
});
