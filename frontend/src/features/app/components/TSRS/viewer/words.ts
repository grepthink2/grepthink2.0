/**
 * What the staff viewer says: its sentences and accessible names. They tell what texts have in common,
 * never who wrote one first, or why; no word here calls an answer anything worse than shared.
 */
import { format } from 'date-fns';
import type { AnswerLabel, TextLabel } from './labels';
import type { Kind, Labels, Side, TsrEntry, TsrPart, TsrPerson } from './model';

/** "Ana", "Ana and Ben", "Ana, Ben and Cai". */
export const listOf = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export const firstName = (name: string): string => name.trim().split(/\s+/)[0];

/** First names; with an initial where two people share one, and in full where that isn't enough. */
export function shortNames(people: readonly TsrPerson[]): Map<string, string> {
  const withInitial = ({ name }: TsrPerson) => {
    const words = name.trim().split(/\s+/);
    return words.length > 1 ? `${words[0]} ${words.at(-1)![0]}.` : words[0];
  };
  const only = (say: (p: TsrPerson) => string, me: TsrPerson) => people.every((p) => p === me || say(p) !== say(me));
  return new Map(
    people.map((p) => {
      if (only((q) => firstName(q.name), p)) return [p.id, firstName(p.name)];
      return [p.id, only(withInitial, p) ? withInitial(p) : p.name];
    }),
  );
}

export const fullNames = (people: readonly TsrPerson[]): Map<string, string> => new Map(people.map((p) => [p.id, p.name]));

/** "Nov 13": a calendar day, the same wherever it is read. */
export function dayOf(date: string): string {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return format(new Date(year, month - 1, day), 'MMM d');
}

const answers = (n: number) => `${n} ${n === 1 ? 'answer' : 'answers'}`;
/** " · 12 shared", or nothing. */
export const sharedPart = (n: number): string => (n > 0 ? ` · ${n} shared` : '');

/** Two names, then "and 2 more". */
export const missingNames = (missing: readonly TsrPerson[]): string =>
  missing.length > 2
    ? `${missing.slice(0, 2).map((p) => p.name).join(', ')} and ${missing.length - 2} more`
    : listOf(missing.map((p) => p.name));

/** "Ana Ruiz about Eli Tanaka", or "Ana Ruiz's self-review". */
export function entryTitle(entry: TsrEntry, names: ReadonlyMap<string, string>): string {
  const from = names.get(entry.from);
  return entry.from === entry.about ? `${from}'s self-review` : `${from} about ${names.get(entry.about)}`;
}

const LINE_WORD: Record<TextLabel, string> = {
  shared: 'shared text',
  reworded: 'reworded',
  own: 'own words',
  short: 'too short to compare',
};

/** A line's accessible name: "Ben Okafor about Ana Ruiz, 25%, shared text". */
export const lineName = (entry: TsrEntry, label: AnswerLabel, names: ReadonlyMap<string, string>): string =>
  `${entryTitle(entry, names)}, ${entry.percent}%, ${LINE_WORD[label.label]}`;

/** What a person has on one side of the graph. `due`: the TSR was due from them. */
export interface SideCount {
  answers: number;
  shared: number;
  due: boolean;
}

/** Under a name: "3 of 4 shared", or why there is nothing. A narrow graph has no room for the counts. */
export function underName(side: Side, count: SideCount, narrow: boolean): string | null {
  if (count.answers > 0) return narrow ? null : `${count.shared} of ${count.answers} shared`;
  if (side === 'about') return 'No feedback';
  return count.due && !narrow ? "Didn't submit" : 'No TSR';
}

/** A person's accessible name: "Dee Marsh, receives, 3 of 5 shared". */
export function personName(name: string, side: Side, count: SideCount): string {
  const note =
    count.answers > 0 ? `${count.shared} of ${count.answers} shared`
    : side === 'about' ? 'no feedback'
    : count.due ? "didn't submit"
    : 'no TSR';
  return `${name}, ${side === 'from' ? 'gives' : 'receives'}, ${note}`;
}

/** Never "100% sure": the check only estimates. */
const sureOf = (sure: number) => `${Math.min(99, Math.round(sure * 100))}%`;

/** The number beside a text in the section: "73% match", a group's "88–100% match", or the check's "94% sure". */
export function matchOf(labels: readonly AnswerLabel[]): string {
  const [{ sure }] = labels;
  if (sure !== undefined) return `${sureOf(sure)} sure`;
  const percents = labels.map(({ percent }) => percent!);
  const [least, most] = [Math.min(...percents), Math.max(...percents)];
  return least === most ? `${most}% match` : `${least}–${most}% match`;
}

/** How an answer relates to the others, for its tooltip and the section's heading. */
export function relationOf(entry: TsrEntry, part: TsrPart, labels: Labels, names: ReadonlyMap<string, string>): string {
  const { label, percent, sure, group, match } = labels.get(entry.id)!;
  if (label === 'short') return 'Too short to compare';
  if (label === 'own') return 'No similar text from anyone else';
  if (label === 'shared') {
    const others = part.entries.filter((e) => e !== entry && labels.get(e.id)!.group === group).length;
    return others === 1
      ? `Shares its text with 1 other answer, ${percent}% match`
      : `Shares its text with ${others} other answers, closest match ${percent}%`;
  }
  const closest = part.entries.find((e) => e.id === match)!;
  const whose = `${names.get(closest.from)}'s answer`;
  return sure !== undefined
    ? `Clef 2 is ${sureOf(sure)} sure this says the same as ${whose}`
    : `${percent}% of the shorter text matches ${whose}`;
}

/** Under a matching raw answer: "Shared with Ben and Dee", "Reworded, close to Ana's answer". */
export function matchNote(entry: TsrEntry, part: TsrPart, labels: Labels, names: ReadonlyMap<string, string>): string | null {
  const { label, group, match } = labels.get(entry.id)!;
  if (label === 'reworded') {
    const closest = part.entries.find((e) => e.id === match)!;
    return closest.from === entry.from
      ? `Reworded, close to their own answer about ${names.get(closest.about)}`
      : `Reworded, close to ${names.get(closest.from)}'s answer`;
  }
  if (label !== 'shared') return null;
  const others = part.entries.filter((e) => e !== entry && labels.get(e.id)!.group === group);
  const named = (ids: Set<string>) => listOf(part.people.filter((p) => ids.has(p.id)).map((p) => names.get(p.id)!));
  const writers = new Set(others.map((e) => e.from).filter((id) => id !== entry.from));
  return writers.size > 0 ? `Shared with ${named(writers)}` : `Same text about ${named(new Set(others.map((e) => e.about)))}`;
}

/** Who shares a text about whom: "Ana, Ben and Cai share text about Cai". */
export function groupSentence(entries: readonly TsrEntry[], people: readonly TsrPerson[], names: ReadonlyMap<string, string>): string {
  const inOrder = (side: Side) => people.filter((p) => entries.some((e) => e[side] === p.id)).map((p) => names.get(p.id)!);
  const [from, about] = [inOrder('from'), inOrder('about')];
  if (from.length > 1 && entries.length !== from.length * about.length) {
    return `${answers(entries.length)} by ${listOf(from)} share this text`;
  }
  const whom = about.length === people.length ? 'everyone' : listOf(about);
  return from.length === 1 ? `${from[0]} used the same text about ${whom}` : `${listOf(from)} share text about ${whom}`;
}

const READ_MORE = 'Select a line or a person to read the full text.';

/** The section's note while nothing is picked. */
export function sectionNote(shared: number, reworded: number, show: readonly Kind[]): string {
  if (shared > 0 && reworded > 0) {
    return `${answers(shared)} use mostly the same words, and ${reworded} ${reworded === 1 ? 'is' : 'are'} reworded. ${READ_MORE}`;
  }
  if (shared > 0) return `${answers(shared)} use mostly the same words. ${READ_MORE}`;
  if (reworded > 0) return `${answers(reworded)} ${reworded === 1 ? 'says' : 'say'} the same in other words. ${READ_MORE}`;
  if (isOnly(show, 'rest')) return READ_MORE;
  return isOnly(show, 'reworded') ? 'No reworded text for this question.' : 'No shared text for this question.';
}

/** The section's note for a person: how many answers, or why there are none. `shown` pass the filter. */
export function personNote(side: Side, count: SideCount, shown: number): string {
  if (count.answers === 0) {
    if (side === 'about') return 'Nobody wrote about them in this TSR.';
    return count.due ? "Didn't submit this TSR." : "This TSR wasn't due from them.";
  }
  if (shown === 0) return `${answers(count.answers)}, none match the filter.`;
  return `${answers(count.answers)}, ${count.shared} with shared text`;
}

export const isOnly = (show: readonly Kind[], kind: Kind): boolean => show.length === 1 && show[0] === kind;

/** A TSR none of whose answers pass the filter. */
export function nothingFor(show: readonly Kind[]): string {
  if (show.includes('rest')) return 'Nothing matches in this TSR.';
  if (isOnly(show, 'shared')) return 'No shared text in this TSR.';
  if (isOnly(show, 'reworded')) return 'No reworded text in this TSR.';
  return 'No shared or reworded text in this TSR.';
}

export const MEANING =
  'Shared text means two answers use mostly the same words. Reworded means one says the same thing in other words. ' +
  'Neither shows who wrote it first, or why. ' +
  'A match is how much is the same: of both texts when shared, of the shorter one when reworded.';
export const HOW = 'GrepThink compares the words.';
export const HOW_CHECKED =
  "Clef 2, an AI model on Cloudflare, reads the close calls with names removed. It can only add \"reworded\", and then the percentage is how sure it is. " +
  "When it isn't available, the words alone decide.";
