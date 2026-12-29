import { describe, expect, it } from 'vitest';
import { helpContent } from '../content';
import { GUIDE_ICONS } from '../guideIcons';
import type { HelpRole } from '../guideTypes';
import { guideIn, guidePath, listed, readerLabel, setFor, stepFromQuery } from '../helpModel';
import { fixture } from './fixture';

describe('whose guides', () => {
  it.each<[reader: string, role: HelpRole | null | undefined, canCreate: boolean, set: HelpRole | undefined]>([
    ['a student in the class', 'student', false, 'student'],
    ['a TA in the class', 'ta', false, 'ta'],
    ['an instructor of the class', 'instructor', true, 'instructor'],
    ['no class, a student account', null, false, 'student'],
    ['no class, an account that can create classes', null, true, 'instructor'],
    ['an instructor viewing the class as a student', 'student', true, 'student'],
    ['a TA whose account can create classes', 'ta', true, 'ta'],
    ['anyone while the classes load', undefined, true, undefined],
  ])('%s', (_reader, role, canCreate, set) => {
    expect(setFor(role, canCreate)).toBe(set);
  });

  it('says so, with the class when there is one', () => {
    expect(readerLabel('student', 'CSE 115A')).toBe('Student · CSE 115A');
    expect(readerLabel('ta', 'CSE 115A')).toBe('TA · CSE 115A');
    expect(readerLabel('instructor', undefined)).toBe('Instructor');
  });
});

describe('what is listed', () => {
  const ids = (role: HelpRole) => {
    const { startHere, more } = listed(fixture.sets[role], fixture.guides);
    return [startHere.map((g) => g.id), more.map((g) => g.id)];
  };

  it('keeps the order, and leaves out an id with no guide or no steps', () => {
    expect(ids('student')).toEqual([['join', 'report'], ['chat']]);
    expect(ids('instructor')).toEqual([['create'], []]);
  });

  it('finds the guide an address names only among the listed ones', () => {
    const student = listed(fixture.sets.student, fixture.guides);
    expect(guideIn(student, 'chat')?.title).toBe('Message someone');
    for (const id of ['meet', 'unwritten', 'constructor', undefined]) expect(guideIn(student, id)).toBeNull();
  });
});

describe('the step in the address', () => {
  it.each<[query: string | null, step: number]>([
    [null, 0], ['1', 0], ['2', 1], ['3', 2], ['4', 2], ['999', 2], ['0', 0], ['-1', 0], ['2.5', 0], ['two', 0], ['', 0],
  ])('?step=%s of three steps', (query, step) => {
    expect(stepFromQuery(query, 3)).toBe(step);
  });

  it('is counted from 1, and absent on the first', () => {
    expect(guidePath('join')).toBe('/app/help-center/join');
    expect(guidePath('join', 0)).toBe('/app/help-center/join');
    expect(guidePath('join', 1)).toBe('/app/help-center/join?step=2');
  });
});

it('the page has the icon of every guide that is written', () => {
  const missing = Object.values(helpContent.guides).filter(({ icon }) => !Object.hasOwn(GUIDE_ICONS, icon));
  expect(missing.map(({ id, icon }) => `${id}: ${icon}`)).toEqual([]);
});
