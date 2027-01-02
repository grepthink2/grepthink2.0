import {
  applySearch, applySection, countableStudents, isBulkInviteCandidate, mapApiRosterStudent, rosterSections, rosterTas, sectionFilters,
} from '../rosterTypes';
import type { UiStudent } from '../rosterTypes';

function makeStudent(overrides: Partial<UiStudent> = {}): UiStudent {
  return {
    id: 'id',
    name: 'Ada Lovelace',
    email: 'ada@ucsc.edu',
    classStatus: 'enrolled',
    grepthinkStatus: 'registered',
    isTa: false,
    projects: [],
    taProjects: [],
    sections: [],
    ...overrides,
  };
}

describe('countableStudents', () => {
  it('excludes TAs from the student population', () => {
    const students = [
      makeStudent({ id: 'a' }),
      makeStudent({ id: 'b', isTa: true }),
      makeStudent({ id: 'c' }),
    ];
    expect(countableStudents(students).map((s) => s.id)).toEqual(['a', 'c']);
  });

  it('returns all students when none are TAs', () => {
    const students = [makeStudent({ id: 'a' }), makeStudent({ id: 'b' })];
    expect(countableStudents(students)).toHaveLength(2);
  });

  it('returns an empty array for an empty roster', () => {
    expect(countableStudents([])).toEqual([]);
  });
});

describe('isBulkInviteCandidate', () => {
  it('flags an unregistered, non-dropped student', () => {
    expect(
      isBulkInviteCandidate(
        makeStudent({ grepthinkStatus: 'not_registered', classStatus: 'enrolled' }),
      ),
    ).toBe(true);
  });

  it('never flags a TA, even when unregistered', () => {
    expect(
      isBulkInviteCandidate(
        makeStudent({ isTa: true, grepthinkStatus: 'not_registered', classStatus: 'enrolled' }),
      ),
    ).toBe(false);
  });

  it('does not flag a dropped student', () => {
    expect(
      isBulkInviteCandidate(
        makeStudent({ grepthinkStatus: 'not_registered', classStatus: 'dropped' }),
      ),
    ).toBe(false);
  });

  it('does not flag an already-registered student', () => {
    expect(
      isBulkInviteCandidate(
        makeStudent({ grepthinkStatus: 'registered', classStatus: 'enrolled' }),
      ),
    ).toBe(false);
  });
});

describe('rosterTas', () => {
  it('keeps only the TAs', () => {
    const students = [
      makeStudent({ id: 'a' }),
      makeStudent({ id: 'b', isTa: true }),
      makeStudent({ id: 'c' }),
    ];
    expect(rosterTas(students).map((s) => s.id)).toEqual(['b']);
  });
});

describe('applySearch', () => {
  const students = [
    makeStudent({ id: 'a', name: 'Ada Lovelace', email: 'ada@ucsc.edu' }),
    makeStudent({ id: 'b', name: 'Tara Singh', email: 'tsingh@ucsc.edu' }),
  ];

  it('matches the name or the email, ignoring case', () => {
    expect(applySearch(students, 'LOVE').map((s) => s.id)).toEqual(['a']);
    expect(applySearch(students, 'tsingh@').map((s) => s.id)).toEqual(['b']);
  });

  it('keeps every row for a blank search', () => {
    expect(applySearch(students, '   ')).toEqual(students);
  });
});

describe('sections', () => {
  const ann = makeStudent({ id: 'ann', sections: [{ name: '01', status: 'enrolled' }] });
  const wu = makeStudent({ id: 'wu', sections: [{ name: '01', status: 'waitlisted' }, { name: '02', status: 'enrolled' }] });
  const byHand = makeStudent({ id: 'by-hand', classStatus: 'manual' });
  const ta = makeStudent({ id: 'ta', isTa: true, sections: [{ name: '09', status: 'enrolled' }] });
  const TWO = [wu, ann, ta];
  const ids = (students: UiStudent[]) => students.map((s) => s.id);

  it("are empty for a row the API gives none, as it does a student's view", () => {
    const row = { id: 'a', name: 'Ada', email: 'a@x.edu', class_status: 'enrolled', grepthink_status: 'registered', projects: [] } as const;
    expect(mapApiRosterStudent({ ...row, projects: [] }).sections).toEqual([]);
  });

  it("are each named once, in order, and a TA's are not the students'", () => {
    expect(rosterSections(TWO)).toEqual(['01', '02']);
    expect(rosterSections([byHand])).toEqual([]);
  });

  it('can be chosen once there are two, and No Section when a student has none', () => {
    const labels = (students: UiStudent[]) => sectionFilters(students).map((choice) => choice.label);
    expect(labels([ann, byHand])).toEqual([]);
    expect(labels(TWO)).toEqual(['All Sections', 'Section 01', 'Section 02']);
    expect(labels([...TWO, byHand])).toEqual(['All Sections', 'Section 01', 'Section 02', 'No Section']);
    // A TA is in no section, and is not a student who has none.
    expect(labels([...TWO, makeStudent({ isTa: true })])).toEqual(['All Sections', 'Section 01', 'Section 02']);
  });

  it('keep the whole list for All Sections, and whoever has none for No Section', () => {
    const students = [...TWO, byHand];
    expect(applySection(students, 'all')).toBe(students);
    expect(applySection(students, 'none')).toEqual([byHand]);
  });

  it('give each student their status in the section chosen', () => {
    const in01 = applySection(TWO, '01');
    expect(in01.map(({ id, classStatus }) => [id, classStatus])).toEqual([['wu', 'waitlisted'], ['ann', 'enrolled']]);
    expect(ids(applySection(TWO, '02'))).toEqual(['wu']);
    expect(wu.classStatus).toBe('enrolled');
  });
});
