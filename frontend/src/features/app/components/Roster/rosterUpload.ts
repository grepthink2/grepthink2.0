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

/** The students of `sections` together. The API leaves out the Dropped ones. */
const total = (sections: ApiRosterSection[]) => sections.reduce((sum, { students }) => sum + students, 0);

/** "01 and 02", "01, 02 and 03". */
const listed = (names: string[]) => `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

type Named = ApiRosterSection & { name: string };
const named = (sections: ApiRosterSection[]) => sections.filter((section): section is Named => section.name !== null);

/** What the page says once the roster is in. */
export const uploadedMessage = ({ sections }: ApiRosterUploadResult) => `Roster uploaded: ${countOf(total(sections))}.`;

/**
 * The question for a file, from what uploading it would do. `removed` names the sections ticked to come off with it: it
 * can be ahead of `answer`, which is then being asked for again.
 */
export function uploadQuestion(answer: ApiRosterUploadResult, removed: readonly string[]): UploadQuestion {
  const { sections, replaced, kept, left_out: leftOut } = answer;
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
  const theyReplace = `They replace the current roster (${countOf(total(replaced))}).`;
  const rosterNamesNone = replaced.some(({ name }) => name === null);

  const notes: string[] = [];
  if (!inOneSentence && rosterNamesNone) notes.push(theyReplace);
  if (files.length === 0 && going.length > 1) {
    notes.push(`This file doesn't say who is in which section, so it replaces the whole roster: sections ${listed(going.map(({ name }) => name))}.`);
  }
  if (files.length > 0 && rosterNamesNone && leftOut > 0) {
    const missing = leftOut === 1 ? "1 student on it isn't in this file." : `${leftOut} students on it aren't in this file.`;
    notes.push(`The current roster doesn't say who is in which section, so this file replaces all of it. ${missing} If the class has another section, upload its file next.`);
  }

  return {
    summary: inOneSentence ? [`${countOf(total(sections))}.`, ...(replaced.length > 0 ? [theyReplace] : [])].join(' ') : null,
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
    leaving: leavingTeams(answer, new Set([...files, ...others, ...going].map(({ name }) => name)).size > 1),
  };
}

function leavingTeams({ leaving_teams: leaving }: ApiRosterUploadResult, hasSections: boolean): UploadQuestion['leaving'] {
  if (leaving.length === 0) return null;
  return {
    title: leaving.length === 1
      ? '1 student is Dropped and will leave their team:'
      : `${leaving.length} students are Dropped and will leave their teams:`,
    names: leaving.map(({ name, project_name: team }) => `${name} (${team})`).join(', '),
    hint: hasSections ? "If one of them moved to another section, upload that section's file first." : null,
  };
}
