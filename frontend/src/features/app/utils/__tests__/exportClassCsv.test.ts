/** The class export: one row per person, safe to open in a spreadsheet, named after the class. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiRosterStudent } from '@/lib/api';
import type { Class } from '@/lib/classContext';
import { buildClassExportCsv, buildExportFilename, rosterStudentToExportRow } from '../exportClassCsv';

const HEADER = 'First Name,Last Name,Roster Email,Email,Project';

const student = (rest: Partial<ApiRosterStudent>): ApiRosterStudent => ({
  id: 's1',
  name: 'Shown on the page',
  email: 'page@ucsc.edu',
  class_status: 'enrolled',
  grepthink_status: 'registered',
  projects: [],
  ...rest,
});
const exported = (...students: Partial<ApiRosterStudent>[]) =>
  buildClassExportCsv(students.map((s) => rosterStudentToExportRow(student(s))));

describe('the class export', () => {
  it('holds each field in its own column', () => {
    expect(
      exported(
        {
          first_name: ' Ada ',
          last_name: 'Lovelace',
          roster_email: 'ada@ucsc.edu',
          grepthink_email: 'ada@gmail.com',
          project: 'Trailhead',
        },
        { first_name: 'Nia' },
      ),
    ).toBe(`${HEADER}\r\nAda,Lovelace,ada@ucsc.edu,ada@gmail.com,Trailhead\r\nNia,,,,`);
  });

  it('lists both teams of a student on two', () => {
    expect(exported({ first_name: 'Bo', projects: ['Trailhead', 'Tidepool'] })).toBe(
      `${HEADER}\r\nBo,,,,"Trailhead, Tidepool"`,
    );
  });

  it.each(['=HYPERLINK(A1)', '+1', '-1', '@SUM(A1)'])('keeps a name that starts like a formula as text: %s', (name) => {
    expect(exported({ first_name: name, last_name: 'Ng', project: name })).toBe(`${HEADER}\r\n'${name},Ng,,,'${name}`);
  });

  it('quotes a comma, a quote and a line break', () => {
    expect(exported({ first_name: 'Ng, Bo', last_name: 'Bo "B" Ng', project: 'Two\nlines' })).toBe(
      `${HEADER}\r\n"Ng, Bo","Bo ""B"" Ng",,,"Two\nlines"`,
    );
  });
});

describe('the class export of a class with sections', () => {
  const ana: Partial<ApiRosterStudent> = { first_name: 'Ana', project: 'Trailhead', sections: [{ name: '01', status: 'enrolled' }] };
  const wu: Partial<ApiRosterStudent> = {
    first_name: 'Wu', sections: [{ name: '01', status: 'waitlisted' }, { name: '02', status: 'enrolled' }],
  };
  const rows = [ana, wu, { first_name: 'Added by hand', sections: [] }].map((s) => rosterStudentToExportRow(student(s)));

  it('says who is in which in a last column, after the ones every export has', () => {
    expect(buildClassExportCsv(rows, true)).toBe(
      `${HEADER},Section\r\nAna,,,,Trailhead,01\r\nWu,,,,,"01, 02"\r\nAdded by hand,,,,,`,
    );
  });

  it('has no such column unless it is asked for', () => {
    expect(buildClassExportCsv(rows)).toBe(`${HEADER}\r\nAna,,,,Trailhead\r\nWu,,,,\r\nAdded by hand,,,,`);
  });
});

describe('the class export’s file name', () => {
  afterEach(() => vi.restoreAllMocks());

  const classOf = (rest: Partial<Class>) => ({ id: 'c1', name: 'CSE 115A', ...rest }) as Class;

  it('is the term, the year and the class', () => {
    expect(buildExportFilename(classOf({ term: 'fall', year: 2026, start_date: '2025-09-24' }))).toBe('fall 2026 CSE 115A');
  });

  it('takes the year of the first day when the class has none', () => {
    // West of UTC, reading that day as a Date gives the year before.
    vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
    expect(buildExportFilename(classOf({ term: 'winter', start_date: '2027-01-01' }))).toBe('winter 2027 CSE 115A');
  });

  it('replaces what a file name cannot hold', () => {
    expect(buildExportFilename(classOf({ name: ' A/B\\C:D*E?F"G<H>I|J ' }))).toBe('A-B-C-D-E-F-G-H-I-J');
  });
});
