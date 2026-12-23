/** What is picked or pointed at in a graph, and which answers light up with it. */
import type { AnswerLabel } from './labels';
import type { Labels, Side, TsrEntry } from './model';

/** By id, so new labels for the same answers leave a pick as it is. */
export interface LinePick {
  line: string;
  /** Lights this one line, not the ones it shares text with. */
  alone?: boolean;
}
export interface PersonPick {
  person: string;
  side: Side;
}
export type Pick = LinePick | PersonPick;

export const isPerson = (pick: Pick): pick is PersonPick => 'person' in pick;

export function samePick(a: Pick | null, b: Pick | null): boolean {
  if (!a || !b) return false;
  if (isPerson(a)) return isPerson(b) && a.person === b.person && a.side === b.side;
  return !isPerson(b) && a.line === b.line;
}

/**
 * The entries that light up with a pick. A person: their answers on that side. A shared answer: its
 * group, and the reworded answers about the same person whose closest match is in it. A reworded one:
 * itself, its match, and the match's group about the same person. Any other: itself.
 */
export function litBy(pick: Pick, entries: readonly TsrEntry[], labels: Labels): Set<string> {
  if (isPerson(pick)) return new Set(entries.filter((e) => e[pick.side] === pick.person).map((e) => e.id));
  const picked = entries.find((e) => e.id === pick.line);
  const lit = new Set([pick.line]);
  if (!picked || pick.alone) return lit;
  const { label, group, match } = labels.get(picked.id)!;
  const matchOf = (l: AnswerLabel) => (l.match === null ? undefined : labels.get(l.match));

  if (label === 'shared') {
    for (const entry of entries) {
      const other = labels.get(entry.id)!;
      const attached = other.label === 'reworded' && entry.about === picked.about && matchOf(other)?.group === group;
      if (other.group === group || attached) lit.add(entry.id);
    }
  } else if (label === 'reworded' && match !== null) {
    lit.add(match);
    const shared = labels.get(match)!.group;
    if (shared !== null) {
      for (const entry of entries) {
        if (entry.about === picked.about && labels.get(entry.id)!.group === shared) lit.add(entry.id);
      }
    }
  }
  return lit;
}

/** One side of one person, as a key. */
export const endKey = (side: Side, person: string): string => `${side}:${person}`;

/** The names that light up with a pick: the person picked, or both ends of every lit line. */
export function litEnds(pick: Pick | null, lit: ReadonlySet<string>, entries: readonly TsrEntry[]): Set<string> {
  if (!pick) return new Set();
  if (isPerson(pick)) return new Set([endKey(pick.side, pick.person)]);
  return new Set(
    entries.filter((e) => lit.has(e.id)).flatMap((e) => [endKey('from', e.from), endKey('about', e.about)]),
  );
}
