/** The words of the question before a roster upload. */
import { describe, expect, it } from 'vitest';
import type { ApiRosterSection } from '@/lib/api';
import { uploadAnswer } from '@/test/rosterUpload';
import { uploadedMessage, uploadQuestion } from '../rosterUpload';

const section = (name: string | null, students: number): ApiRosterSection => ({ name, students });
const WHOLE_ROSTER = section(null, 149);

/** The rows as they read, `[x]` and `[ ]` for the ones that can be taken off. */
const lines = ({ sections }: ReturnType<typeof uploadQuestion>) =>
  sections.map(({ label, students, fate, removed }) =>
    [label, students, fate, ...(removed === null ? [] : [removed ? '[x]' : '[ ]'])].join(' | '));

describe('a file with one section, for a class with no other', () => {
  it('is one sentence, and never says "section"', () => {
    const question = uploadQuestion(uploadAnswer({ sections: [section('01', 151)], replaced: [section('01', 149)] }), []);
    expect(question).toEqual({
      summary: '151 students. They replace the current roster (149 students).',
      sections: [],
      notes: [],
      leaving: null,
    });
  });

  it('says nothing of a roster there is not yet', () => {
    expect(uploadQuestion(uploadAnswer({ sections: [section('01', 151)] }), []).summary).toBe('151 students.');
  });

  it('counts one student', () => {
    const answer = uploadAnswer({ sections: [section(null, 1)], replaced: [section(null, 1)] });
    expect(uploadQuestion(answer, []).summary).toBe('1 student. They replace the current roster (1 student).');
  });
});

describe('a file in a class with sections', () => {
  it('adds a second section', () => {
    const question = uploadQuestion(uploadAnswer({ sections: [section('02', 129)], kept: [section('01', 151)] }), []);
    expect(question.summary).toBeNull();
    expect(lines(question)).toEqual([
      'Section 02 | 129 students | New',
      'Section 01 | 151 students | Stays as it is | [ ]',
    ]);
    expect(question.notes).toEqual([]);
  });

  it("lists the file's sections first, and the others after them, by name", () => {
    const question = uploadQuestion(
      uploadAnswer({
        sections: [section('02', 149), section('04', 1)],
        replaced: [section('02', 151), section('03', 10)],
        kept: [section('01', 129), section('05', 2)],
      }),
      ['03'],
    );
    expect(lines(question)).toEqual([
      'Section 02 | 149 students | Replaces 151',
      'Section 04 | 1 student | New',
      'Section 01 | 129 students | Stays as it is | [ ]',
      'Section 03 | 10 students | Comes off the roster | [x]',
      'Section 05 | 2 students | Stays as it is | [ ]',
    ]);
  });

  it('keeps the row of the only section that stayed once it is ticked, so that it can be unticked', () => {
    const answer = uploadAnswer({ sections: [section('02', 129)], replaced: [section('01', 151)] });
    expect(lines(uploadQuestion(answer, ['01']))).toEqual([
      'Section 02 | 129 students | New',
      'Section 01 | 151 students | Comes off the roster | [x]',
    ]);
    // Unticked, before the next answer is in.
    expect(lines(uploadQuestion(answer, []))[1]).toBe('Section 01 | 151 students | Stays as it is | [ ]');
  });
});

describe('a file that replaces more than its own sections', () => {
  it('says so when it names none and the roster names several', () => {
    const question = uploadQuestion(
      uploadAnswer({ sections: [section(null, 280)], replaced: [section('01', 151), section('02', 129)] }),
      [],
    );
    expect(question.summary).toBe('280 students. They replace the current roster (280 students).');
    expect(question.sections).toEqual([]);
    expect(question.notes).toEqual([
      "This file doesn't say who is in which section, so it replaces the whole roster: sections 01 and 02.",
    ]);
  });

  it('says nothing more when the roster names one', () => {
    const answer = uploadAnswer({ sections: [section(null, 150)], replaced: [section('01', 151)] });
    expect(uploadQuestion(answer, []).notes).toEqual([]);
  });

  it('says it under two new sections when the roster names none', () => {
    const question = uploadQuestion(
      uploadAnswer({ sections: [section('01', 80), section('02', 69)], replaced: [WHOLE_ROSTER] }),
      [],
    );
    expect(question.summary).toBeNull();
    expect(lines(question)).toEqual(['Section 01 | 80 students | New', 'Section 02 | 69 students | New']);
    expect(question.notes).toEqual(['They replace the current roster (149 students).']);
  });

  it.each([
    [138, "138 students on it aren't in this file."],
    [1, "1 student on it isn't in this file."],
  ])('says how many of a roster without sections the file leaves out: %i', (left_out, words) => {
    const answer = uploadAnswer({ sections: [section('01', 11)], replaced: [WHOLE_ROSTER], left_out });
    expect(uploadQuestion(answer, []).notes).toEqual([
      `The current roster doesn't say who is in which section, so this file replaces all of it. ${words} If the class has another section, upload its file next.`,
    ]);
  });

  it('counts a student in two sections once', () => {
    const both = [section('01', 151), section('02', 129)];
    const unsorted = uploadAnswer({ sections: [section(null, 279)], replaced: both, replaced_count: 279 });
    expect(uploadQuestion(unsorted, []).summary).toBe('279 students. They replace the current roster (279 students).');
    expect(uploadedMessage(uploadAnswer({ sections: both, student_count: 279 }))).toBe('Roster uploaded: 279 students.');
  });

  it('leaves that out for a file that names no section either', () => {
    const answer = uploadAnswer({ sections: [section(null, 11)], replaced: [WHOLE_ROSTER], left_out: 138 });
    expect(uploadQuestion(answer, []).notes).toEqual([]);
  });
});

describe('who leaves a team', () => {
  const two = [
    { name: 'Jonah Whitfield', project_name: 'Tidepool' },
    { name: 'Mei Okafor', project_name: 'Trailhead' },
  ];

  it('names every one of them, in a class with one section too', () => {
    const answer = uploadAnswer({ sections: [section('01', 149)], replaced: [section('01', 151)], leaving_teams: two });
    expect(uploadQuestion(answer, []).leaving).toEqual({
      title: 'Students marked Dropped will leave their teams:',
      names: 'Jonah Whitfield (Tidepool), Mei Okafor (Trailhead)',
      hint: null,
    });
  });

  it('says which file comes first when the roster is from before sections', () => {
    const answer = uploadAnswer({
      sections: [section('01', 11)], replaced: [WHOLE_ROSTER], left_out: 138, leaving_teams: two.slice(1),
    });
    const { notes, leaving } = uploadQuestion(answer, []);
    expect(notes).toEqual([
      "The current roster doesn't say who is in which section, so this file replaces all of it. 138 students on it aren't in this file.",
    ]);
    expect(leaving?.hint).toBe(
      "If the class has another section and one of them moved to it, upload that section's file first.",
    );
  });

  it.each([
    ['the file has every section', [section('01', 149), section('02', 129)], [section('01', 151), section('02', 129)]],
    ['the file names none', [section(null, 278)], [section('01', 151), section('02', 129)]],
    ['nobody is left out', [section('01', 149)], [WHOLE_ROSTER]],
  ])('sends nobody to another file when %s', (_, sections, replaced) => {
    expect(uploadQuestion(uploadAnswer({ sections, replaced, leaving_teams: two }), []).leaving?.hint).toBeNull();
  });

  it('says what to do first when there is another section they may have moved to', () => {
    const answer = uploadAnswer({
      sections: [section('01', 149)], replaced: [section('01', 151)], kept: [section('02', 129)], leaving_teams: two.slice(1),
    });
    expect(uploadQuestion(answer, []).leaving).toEqual({
      title: 'Students marked Dropped will leave their teams:',
      names: 'Mei Okafor (Trailhead)',
      hint: "If one of them moved to another section, upload that section's file first.",
    });
  });
});

describe('what the page says afterwards', () => {
  it.each([
    [[section('01', 100), section('02', 29)], 'Roster uploaded: 129 students.'],
    [[section(null, 1)], 'Roster uploaded: 1 student.'],
  ])('counts the students of the file', (sections, words) => {
    expect(uploadedMessage(uploadAnswer({ sections }))).toBe(words);
  });
});
