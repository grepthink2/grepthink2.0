/** What the question before a roster upload says, from the API's answer to a dry run. The dialog draws it. */
import type { ApiRosterSection, ApiRosterUploadResult } from '@/lib/api';

/** One section in the question: one the file lists, or another one of the class's. */
export interface UploadSection {
  name: string;
  label: string;
  students: string;
  /** What becomes of it: "New", "Replaces 151", "Stays as it is". */
  fate: string;
  /** Whether it is to come off the roster with this upload. `null` for one the file lists: it can't. */
  removed: boolean | null;
}

export interface UploadQuestion {
  /** The whole question in a sentence, when there is no other section to speak of. */
  summary: string | null;
  sections: UploadSection[];
  /** Under them: what else the file replaces, and why. */
  notes: string[];
  leaving: { title: string; names: string; hint: string | null } | null;
}

const countOf = (n: number) => `${n} ${n === 1 ? 'student' : 'students'}`;

/** "01 and 02", "01, 02 and 03". */
const listed = (names: string[]) => `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

type Named = ApiRosterSection & { name: string };
const named = (sections: ApiRosterSection[]) => sections.filter((section): section is Named => section.name !== null);

/** What the page says once the roster is in. */
export const uploadedMessage = ({ student_count: students }: ApiRosterUploadResult) => `Roster uploaded: ${countOf(students)}.`;

/**
 * The question for a file, from what uploading it would do. `removed` names the sections ticked to come off with it: it
 * can be ahead of `answer`, which is then being asked for again.
 */
export function uploadQuestion(answer: ApiRosterUploadResult, removed: readonly string[]): UploadQuestion {
  const { sections, replaced, kept, left_out: leftOut, leaving_teams: leaving } = answer;
  const files = named(sections);
  const going = named(replaced);
  const isInFile = ({ name }: Named) => files.some((section) => section.name === name);
  // A file that names no section replaces them all, so none of them has a say of its own.
  const others = files.length === 0
    ? []
    : [...named(kept), ...going.filter((section) => !isInFile(section))].sort((a, b) => a.name.localeCompare(b.name));

  const row = ({ name, students }: Named, fate: string, isRemoved: boolean | null): UploadSection => ({
    name, label: `Section ${name}`, students: countOf(students), fate, removed: isRemoved,
  });
  const inOneSentence = sections.length === 1 && others.length === 0;
  const theyReplace = `They replace the current roster (${countOf(answer.replaced_count)}).`;
  const rosterNamesNone = replaced.some(({ name }) => name === null);

  const notes: string[] = [];
  if (!inOneSentence && rosterNamesNone) notes.push(theyReplace);
  if (files.length === 0 && going.length > 1) {
    notes.push(`This file doesn't say who is in which section, so it replaces the whole roster: sections ${listed(going.map(({ name }) => name))}.`);
  }
  // The ones it leaves out may be another section's, which neither the roster nor this file can tell.
  const maybeAnother = files.length > 0 && rosterNamesNone && leftOut > 0;
  if (maybeAnother) {
    const missing = leftOut === 1 ? "1 student on it isn't in this file." : `${leftOut} students on it aren't in this file.`;
    notes.push([
      `The current roster doesn't say who is in which section, so this file replaces all of it. ${missing}`,
      // Someone who is about to leave a team needs that file first instead: see `hint`.
      ...(leaving.length === 0 ? ['If the class has another section, upload its file next.'] : []),
    ].join(' '));
  }

  let hint: string | null = null;
  if (others.length > 0) hint = "If one of them moved to another section, upload that section's file first.";
  else if (maybeAnother) hint = "If the class has another section and one of them moved to it, upload that section's file first.";

  return {
    summary: inOneSentence ? [`${countOf(answer.student_count)}.`, ...(replaced.length > 0 ? [theyReplace] : [])].join(' ') : null,
    sections: inOneSentence ? [] : [
      ...files.map((section) => {
        const before = going.find(({ name }) => name === section.name);
        return row(section, before ? `Replaces ${before.students}` : 'New', null);
      }),
      ...others.map((section) => {
        const isRemoved = removed.includes(section.name);
        return row(section, isRemoved ? 'Comes off the roster' : 'Stays as it is', isRemoved);
      }),
    ],
    notes,
    // No number: someone on two teams is in the list twice.
    leaving: leaving.length === 0 ? null : {
      title: 'Students marked Dropped will leave their teams:',
      names: leaving.map(({ name, project_name: team }) => `${name} (${team})`).join(', '),
      hint,
    },
  };
}
