/** The viewer's sentences, word for word, and that none of its source calls an answer anything worse than shared. */
import { describe, expect, it } from 'vitest';
import { labelsOf, type Question, type TsrPart, type TsrPerson } from '../model';
import {
  dayOf, entryTitle, fullNames, groupSentence, lineName, matchNote, matchOf, missingNames, nothingFor, personName, personNote, relationOf,
  sectionNote, sharedPart, shortNames, underName,
} from '../words';
import { partFrom, partOf, TEAM_A } from './support';

const person = (name: string): TsrPerson => ({ id: name.toLowerCase().replaceAll(' ', '-'), name });
const part = partOf(TEAM_A);
const names = fullNames(part.people);
const shorts = shortNames(part.people);
const entryOf = (id: string, of: TsrPart = part) => of.entries.find((e) => e.id.endsWith(id))!;
const labelsFor = (question: Question = 'went_well') => labelsOf(part, question);

describe('names', () => {
  it('are first names, with an initial for two who share one, and in full where that isn’t enough', () => {
    const team = ['Ana Ruiz', 'Lucas Berg', 'Lucas Moreno', 'Noor Haidari', 'Noor Haddad', 'Prince'].map(person);
    expect([...shortNames(team).values()]).toEqual(['Ana', 'Lucas B.', 'Lucas M.', 'Noor Haidari', 'Noor Haddad', 'Prince']);
  });

  it('are listed two at a time when they are missing', () => {
    const missing = ['Eli Tanaka', 'Fay Lund', 'Gus Farrow', 'Hal Ito'].map(person);
    expect(missingNames(missing.slice(0, 1))).toBe('Eli Tanaka');
    expect(missingNames(missing.slice(0, 2))).toBe('Eli Tanaka and Fay Lund');
    expect(missingNames(missing)).toBe('Eli Tanaka, Fay Lund and 2 more');
  });

  it('of a person say their side and what they share', () => {
    const count = { answers: 5, shared: 3, due: true };
    const none = { answers: 0, shared: 0, due: true };
    const notDue = { ...none, due: false };
    expect(personName('Dee Marsh', 'about', count)).toBe('Dee Marsh, receives, 3 of 5 shared');
    expect(personName('Eli Tanaka', 'from', none)).toBe("Eli Tanaka, gives, didn't submit");
    expect(personName('Gus Farrow', 'from', notDue)).toBe('Gus Farrow, gives, no TSR');
    expect(personName('Omar Fayed', 'about', none)).toBe('Omar Fayed, receives, no feedback');

    expect(underName('about', count, false)).toBe('3 of 5 shared');
    expect(underName('from', none, false)).toBe("Didn't submit");
    expect(underName('from', notDue, false)).toBe('No TSR');
    expect(underName('about', none, false)).toBe('No feedback');
    // On a phone.
    expect(underName('about', count, true)).toBeNull();
    expect(underName('from', none, true)).toBe('No TSR');
  });
});

it('a line says who, about whom, how much and its label', () => {
  const nameOf = (id: string) => lineName(entryOf(id), labelsFor().get(entryOf(id).id)!, names);
  expect(nameOf('a-ben-ana')).toBe('Ben Okafor about Ana Ruiz, 30%, shared text');
  expect(nameOf('a-dee-cai')).toBe('Dee Marsh about Cai Lindqvist, 20%, reworded');
  expect(nameOf('a-ana-eli')).toMatch(/^Ana Ruiz about Eli Tanaka, \d+%, too short to compare$/);
  expect(nameOf('a-ben-ben')).toMatch(/^Ben Okafor's self-review, \d+%, own words$/);
  expect(entryTitle(entryOf('a-ana-ana'), names)).toBe("Ana Ruiz's self-review");
});

it('an answer’s relation to the others', () => {
  const relation = (id: string) => relationOf(entryOf(id), part, labelsFor(), names);
  expect(relation('a-ana-ana')).toBe('Shares its text with 3 other answers, closest match 100%');
  expect(relation('a-dee-cai')).toBe("90% of the shorter text matches Ana Ruiz's answer");
  expect(relation('a-ben-ben')).toBe('No similar text from anyone else');
  expect(relation('a-ana-eli')).toBe('Too short to compare');
  const two = partFrom(part.people, [['ana', 'cai', TEXT], ['ben', 'cai', TEXT]]);
  expect(relationOf(two.entries[0], two, labelsOf(two, 'went_well'), names)).toBe('Shares its text with 1 other answer, 100% match');

  // Where the check decided, its own number stands in place of the words'.
  const dee = entryOf('a-dee-cai');
  const sure = new Map(labelsFor()).set(dee.id, { ...labelsFor().get(dee.id)!, sure: 0.936 });
  expect(relationOf(dee, part, sure, names)).toBe("Clef 2 is 94% sure this says the same as Ana Ruiz's answer");
});

it('the number beside a text: its match, a group’s lowest to highest, or how sure the check is', () => {
  const label = (percent: number, sure?: number) =>
    ({ id: 'x', label: 'reworded', percent, sure, group: null, match: 'y' }) as const;
  expect(matchOf([label(73)])).toBe('73% match');
  expect(matchOf([label(100), label(88), label(94)])).toBe('88–100% match');
  expect(matchOf([label(100), label(100)])).toBe('100% match');
  expect(matchOf([label(35, 0.936)])).toBe('94% sure');
  expect(matchOf([label(35, 0.999)])).toBe('99% sure');
});

const TEXT = 'Drew the map screen and joined it to the places table';
describe('the note under a raw answer', () => {
  const note = (id: string, question?: Question) => matchNote(entryOf(id), part, labelsFor(question), shorts);

  it('names who shares it, or whom else the same text is about', () => {
    expect(note('a-cai-ana')).toBe('Shared with Ana, Ben and Dee');
    expect(note('a-eli-ben')).toBe('Same text about Cai and Dee');
    expect(note('a-dee-cai')).toBe("Reworded, close to Ana's answer");
    expect(note('a-ben-ben')).toBeNull();
  });

  it('says so when the closest answer is their own', () => {
    const labels = new Map(labelsFor());
    labels.set(entryOf('a-dee-dee').id, { ...labels.get(entryOf('a-dee-cai').id)!, id: '', match: entryOf('a-dee-cai').id });
    expect(matchNote(entryOf('a-dee-dee'), part, labels, shorts)).toBe('Reworded, close to their own answer about Cai');
  });
});

describe('a group’s sentence', () => {
  const sentence = (...pairs: (readonly [string, string])[]) => {
    const made = partFrom(part.people, pairs.map(([from, about]) => [from, about, TEXT] as const));
    return groupSentence(made.entries, part.people, shorts);
  };

  it('says who shares text about whom', () => {
    expect(sentence(['ben', 'cai'], ['ana', 'cai'], ['cai', 'cai'])).toBe('Ana, Ben and Cai share text about Cai');
    expect(sentence(['ana', 'cai'], ['ana', 'dee'])).toBe('Ana used the same text about Cai and Dee');
    expect(sentence(...part.people.map((p) => ['eli', p.id] as const))).toBe('Eli used the same text about everyone');
  });

  it('counts the answers when not everyone wrote about everyone', () => {
    expect(sentence(['ana', 'cai'], ['ana', 'dee'], ['ben', 'cai'])).toBe('3 answers by Ana and Ben share this text');
  });
});

it('the section’s note', () => {
  const more = 'Select a line or a person to read the full text.';
  expect(sectionNote(10, 1, [])).toBe(`10 answers use mostly the same words, and 1 is reworded. ${more}`);
  expect(sectionNote(10, 2, [])).toBe(`10 answers use mostly the same words, and 2 are reworded. ${more}`);
  expect(sectionNote(2, 0, [])).toBe(`2 answers use mostly the same words. ${more}`);
  expect(sectionNote(0, 1, [])).toBe(`1 answer says the same in other words. ${more}`);
  expect(sectionNote(0, 0, [])).toBe('No shared text for this question.');
  expect(sectionNote(0, 0, ['reworded'])).toBe('No reworded text for this question.');
  expect(sectionNote(0, 0, ['rest'])).toBe(more);
});

it('the note about a person', () => {
  const none = { answers: 0, shared: 0, due: true };
  expect(personNote('about', { answers: 5, shared: 3, due: true }, 5)).toBe('5 answers, 3 with shared text');
  expect(personNote('about', { answers: 5, shared: 0, due: true }, 0)).toBe('5 answers, none match the filter.');
  expect(personNote('from', none, 0)).toBe("Didn't submit this TSR.");
  expect(personNote('from', { ...none, due: false }, 0)).toBe("This TSR wasn't due from them.");
  expect(personNote('about', none, 0)).toBe('Nobody wrote about them in this TSR.');
});

it('a TSR in which nothing passes the filter', () => {
  expect(nothingFor(['shared'])).toBe('No shared text in this TSR.');
  expect(nothingFor(['reworded'])).toBe('No reworded text in this TSR.');
  expect(nothingFor(['shared', 'reworded'])).toBe('No shared or reworded text in this TSR.');
  expect(nothingFor(['shared', 'rest'])).toBe('Nothing matches in this TSR.');
});

it('days and counts', () => {
  expect(dayOf('2026-11-13')).toBe('Nov 13');
  expect(dayOf('2026-11-13T00:00:00Z')).toBe('Nov 13');
  expect([sharedPart(12), sharedPart(0)]).toEqual([' · 12 shared', '']);
});

it('no source of the viewer says that an answer was taken from somebody', () => {
  const sources = {
    ...import.meta.glob<string>('../*.{ts,tsx,scss}', { query: '?raw', import: 'default', eager: true }),
    ...import.meta.glob<string>('../../../Modules/*.tsx', { query: '?raw', import: 'default', eager: true }),
    ...import.meta.glob<string>('../../../../pages/{Modules,TAReview}.tsx', { query: '?raw', import: 'default', eager: true }),
  };
  expect(Object.keys(sources).length).toBeGreaterThan(25);
  const said = Object.entries(sources).filter(([, source]) => /cop(y|ied|ies)\b|duplicat|plagiar|cheat/i.test(source));
  expect(said.map(([file]) => file)).toEqual([]);
});
