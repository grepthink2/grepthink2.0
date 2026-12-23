/**
 * Which answers of one team, to one question of one TSR, share text. It compares two people's answers
 * about the same teammate, and one person's answers about different teammates.
 *
 * The rules and their limits were measured on answers read by hand
 * (docs/superpowers/specs/2026-12-22-tsr-view-design.md, "Labels"): another rule gives other labels,
 * so change one only with a new measurement.
 */

/** `short`: too short to compare with anything. */
export type TextLabel = 'shared' | 'reworded' | 'own' | 'short';

export interface LabelledAnswer {
  id: string;
  from: string;
  about: string;
  text: string;
}

export interface AnswerLabel {
  id: string;
  label: TextLabel;
  /** Shared: how much of the two texts is the same. Reworded: how much of the shorter one is. Else null. */
  percent: number | null;
  /** The check's probability, 0 to 1, that the two are one text. Only where it added the label. */
  sure?: number;
  /** The answers joined by shared pairs carry one number; null for an answer that isn't shared. */
  group: number | null;
  /** The answer it is closest to; null for own words and short answers. */
  match: string | null;
}

/** A pair about one teammate that the word counts nearly call reworded. */
export interface CloseCall {
  a: string;
  b: string;
  /** Meaningful words in the same order. */
  words: number;
  /** `words` out of the shorter answer's meaningful words, 0 to 1. */
  held: number;
}

/** The probability, 0 to 1, that a close call's two texts are one text, by `pairKey`. */
export type PairChecks = ReadonlyMap<string, number>;

const COMMON_WORDS = new Set(
  (
    'a an and are as at be been by did do does for from had has have he her his i in into is it its me my ' +
    'of on or our she so that the their them they this to us was we were which who will with you your also person'
  ).split(' '),
);

const MIN_LETTERS = 25;
const SHARED_OVERLAP = 0.75;
/** At least this many meaningful words, and this part of the shorter answer, in the same order. */
interface Limits {
  words: number;
  held: number;
}
const REWORDED: Limits = { words: 6, held: 0.55 };
const CLOSE_CALL: Limits = { words: 4, held: 0.3 };
/** A close call the words leave as own words is reworded from this probability up. */
const SAME_TEXT = 0.7;

/** The same key for a pair whichever way round it is given. */
export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** The first and last names in `fullNames`, as the comparison leaves them out. */
export function nameWords(fullNames: readonly string[]): Set<string> {
  return new Set(fullNames.flatMap((name) => name.toLowerCase().split(/[^a-z]+/).filter(Boolean)));
}

/** Words in order. Ids and versions stay whole (us-12, 1.4.2); links, emails, hashes and `names` are dropped. */
function wordsOf(text: string, names: ReadonlySet<string>): string[] {
  const found = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\S+@\S+\.\S+/g, ' ')
    .replace(/\b[0-9a-f]{12,40}\b/g, ' ')
    .match(/[a-z]+(?:-[a-z]*\d+)(?:-[a-z0-9]+)*|\d+(?:\.\d+)+|[a-z0-9]+/g);
  return (found ?? []).filter((word) => !names.has(word));
}

function stem(word: string): string {
  let w = word;
  if (w.length > 4) {
    if (w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
    else if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
    else if (w.endsWith('ed') || w.endsWith('es')) w = w.slice(0, -2);
    else if (w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  } else if (w.length === 4 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  if (w.length > 3 && w.at(-1) === w.at(-2) && !/[aeiouls]/.test(w.at(-1)!)) w = w.slice(0, -1);
  return w;
}

type Tally = Map<string, number>;

function tally(words: string[]): Tally {
  const counts: Tally = new Map();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

export interface PreparedText {
  words: string[];
  /** The meaningful words, each cut to its stem. */
  core: string[];
  wordCounts: Tally;
  coreCounts: Tally;
  short: boolean;
}

export function prepareText(text: string, names: ReadonlySet<string>): PreparedText {
  const words = wordsOf(text, names);
  const core = words.filter((word) => !COMMON_WORDS.has(word)).map(stem);
  return {
    words,
    core,
    wordCounts: tally(words),
    coreCounts: tally(core),
    short: words.join('').length < MIN_LETTERS,
  };
}

/** Words two texts have in common in any order: never fewer than `inOrder`, and far quicker. */
function inCommon(a: Tally, b: Tally): number {
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  let n = 0;
  for (const [word, count] of small) n += Math.min(count, big.get(word) ?? 0);
  return n;
}

/** Words two texts have in the same order: their longest common subsequence. */
function inOrder(a: string[], b: string[]): number {
  let previous = new Uint16Array(b.length + 1);
  let current = new Uint16Array(b.length + 1);
  for (const word of a) {
    for (let j = 1; j <= b.length; j++) {
      current[j] = word === b[j - 1] ? previous[j - 1] + 1 : Math.max(previous[j], current[j - 1]);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length];
}

const passes = (words: number, held: number, limits: Limits) => words >= limits.words && held >= limits.held;

/** The part of the two texts that is the same words in the same order; 0 when it can't reach "shared". */
function overlapOf(a: PreparedText, b: PreparedText): number {
  const total = a.words.length + b.words.length;
  // The slow count runs only when the quick one leaves the label possible, so most pairs never need it.
  if (!total || (2 * inCommon(a.wordCounts, b.wordCounts)) / total < SHARED_OVERLAP) return 0;
  return (2 * inOrder(a.words, b.words)) / total;
}

/** Meaningful words in the same order, and their part of the shorter text; zeros when `limits` can't be met. */
function heldOf(a: PreparedText, b: PreparedText, limits: Limits): { words: number; held: number } {
  const least = Math.min(a.core.length, b.core.length);
  const near = inCommon(a.coreCounts, b.coreCounts);
  if (!least || !passes(near, near / least, limits)) return { words: 0, held: 0 };
  const words = inOrder(a.core, b.core);
  return { words, held: words / least };
}

export interface PairLabel {
  label: 'shared' | 'reworded' | 'own';
  percent: number;
  /** `sameText`, where it made the pair reworded. */
  sure?: number;
}

const percentOf = (share: number) => Math.round(share * 100);

/**
 * One pair's label and the percentage shown with it. `sameText` is the check's answer for the pair:
 * it can make a close call reworded, and never takes away what the words say.
 */
export function comparePair(a: PreparedText, b: PreparedText, sameText?: number): PairLabel {
  const overlap = overlapOf(a, b);
  if (overlap >= SHARED_OVERLAP) return { label: 'shared', percent: percentOf(overlap) };
  const { words, held } = heldOf(a, b, sameText === undefined ? REWORDED : CLOSE_CALL);
  const percent = percentOf(held);
  if (passes(words, held, REWORDED)) return { label: 'reworded', percent };
  const added = sameText !== undefined && sameText >= SAME_TEXT && passes(words, held, CLOSE_CALL);
  return added ? { label: 'reworded', percent, sure: sameText } : { label: 'own', percent };
}

const RANK = { own: 0, reworded: 2, shared: 3 } as const;
/** What the check added ranks under what the words found, so it never replaces an answer's match. */
const rankOf = ({ label, sure }: PairLabel) => (sure === undefined ? RANK[label] : 1);
const isCloser = (a: PairLabel, b: PairLabel) =>
  rankOf(a) > rankOf(b) || (rankOf(a) === rankOf(b) && (a.sure ?? a.percent) > (b.sure ?? b.percent));

/**
 * Each answer's label, in the answers' order. An answer takes the strongest label among its pairs, and
 * the highest percentage within it, the words' before the check's. Answers joined by shared pairs,
 * through any chain, are one group.
 */
export function labelTeam(
  answers: readonly LabelledAnswer[],
  names: ReadonlySet<string>,
  checks?: PairChecks,
): AnswerLabel[] {
  const texts = answers.map((answer) => prepareText(answer.text, names));
  const root = answers.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : find(root[i]));
  const best = answers.map((): PairLabel & { match: number | null } => ({ label: 'own', percent: 0, match: null }));

  for (let i = 0; i < answers.length; i++) {
    for (let j = i + 1; j < answers.length; j++) {
      const sameReceiver = answers[i].about === answers[j].about;
      if (!sameReceiver && answers[i].from !== answers[j].from) continue;
      if (texts[i].short || texts[j].short) continue;
      const pair = comparePair(
        texts[i],
        texts[j],
        sameReceiver ? checks?.get(pairKey(answers[i].id, answers[j].id)) : undefined,
      );
      // One person's sentence about two teammates with a few words changed is a habit: only shared counts.
      if (!sameReceiver && pair.label !== 'shared') continue;
      if (pair.label === 'shared') root[find(j)] = find(i);
      for (const [one, other] of [[i, j], [j, i]]) {
        if (isCloser(pair, best[one])) best[one] = { ...pair, match: other };
      }
    }
  }

  const size = new Map<number, number>();
  for (let i = 0; i < answers.length; i++) size.set(find(i), (size.get(find(i)) ?? 0) + 1);
  const groups = new Map<number, number>();
  for (let i = 0; i < answers.length; i++) {
    const head = find(i);
    if (size.get(head)! > 1 && !groups.has(head)) groups.set(head, groups.size);
  }

  return answers.map(({ id }, i): AnswerLabel => {
    if (texts[i].short) return { id, label: 'short', percent: null, group: null, match: null };
    const { label, percent, sure, match } = best[i];
    if (label === 'own' || match === null) return { id, label: 'own', percent: null, group: null, match: null };
    return { id, label, percent, sure, group: label === 'shared' ? groups.get(find(i))! : null, match: answers[match].id };
  });
}

/** The pairs the check may be asked about, in the answers' order: never one the words already settle. */
export function closeCalls(answers: readonly LabelledAnswer[], names: ReadonlySet<string>): CloseCall[] {
  const texts = answers.map((answer) => prepareText(answer.text, names));
  const found: CloseCall[] = [];
  for (let i = 0; i < answers.length; i++) {
    for (let j = i + 1; j < answers.length; j++) {
      if (answers[i].about !== answers[j].about || texts[i].short || texts[j].short) continue;
      const { words, held } = heldOf(texts[i], texts[j], CLOSE_CALL);
      if (!passes(words, held, CLOSE_CALL) || passes(words, held, REWORDED)) continue;
      if (overlapOf(texts[i], texts[j]) < SHARED_OVERLAP) found.push({ a: answers[i].id, b: answers[j].id, words, held });
    }
  }
  return found;
}
