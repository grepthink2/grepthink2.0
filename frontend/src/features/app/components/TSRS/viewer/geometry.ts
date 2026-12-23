/** The graph's drawing: rows, curves, thickness, colours, and the line nearest to a point. In pixels. */
import { CHART_COLORS } from '../chartColors';
import type { AnswerLabel } from './labels';
import { kindOf, type Labels, type TsrEntry, type TsrPerson } from './model';

/** A line keeps 3:1 against the card with each of the first five; the sixth is the grey of plain lines. */
const COLORS = CHART_COLORS.slice(0, 5);
const PLAIN = 'var(--gt-border-control)';
const NO_FREE_COLOR = 'var(--gt-text-primary)';

/** The graph is narrow (closer rows, fewer words) at this width or less. */
export const NARROW_WIDTH = 600;
/** How close to a line, in pixels, the pointer takes hold of it. */
export const REACH = 12;

type Point = readonly [x: number, y: number];

export interface GraphLine {
  entry: TsrEntry;
  label: AnswerLabel;
  /** The curve as an SVG path, and points along it to measure distances from. */
  path: string;
  points: Point[];
  color: string;
  width: number;
  /** Its place in the drawing in: lines with the same label and percentage share one. */
  turn: number;
  /** Where a self-review's ring is. */
  ring: Point | null;
}

export interface GraphPicture {
  rowHeight: number;
  height: number;
  /** In the entries' order. */
  lines: GraphLine[];
  /** The same lines, those that matter most drawn last. */
  drawn: GraphLine[];
  /** The entries of each group of shared text. */
  groups: Map<number, TsrEntry[]>;
  groupColor: Map<number, string>;
  /** Each receiver's own colour. */
  personColor: Map<string, string>;
}

/** Line width: the contribution against an equal share of the answers its writer gave. */
export function lineWidth(percent: number, answersGiven: number): number {
  return Math.min(9, Math.max(1, 3 * ((percent * answersGiven) / 100) ** 1.25));
}

/** Rows close up from 4 people to 8 at one height; past 8 the graph gets taller. */
export function rowHeight(people: number, narrow: boolean): number {
  return people > 8 ? 56 : Math.min(narrow ? 84 : 116, 470 / people);
}

function groupsOf(entries: readonly TsrEntry[], labels: Labels): Map<number, TsrEntry[]> {
  const groups = new Map<number, TsrEntry[]>();
  for (const entry of entries) {
    const { group } = labels.get(entry.id)!;
    if (group !== null) groups.set(group, [...(groups.get(group) ?? []), entry]);
  }
  return groups;
}

const receiversOf = (entries: readonly TsrEntry[]) => [...new Set(entries.map((e) => e.about))];

/**
 * A group takes its receiver's colour. Past five people the colours repeat, so a second group with the
 * same one takes a free colour, and its receiver with it. A group about several people takes a colour
 * that no receiver and no other group has.
 */
function colorsOf(people: readonly TsrPerson[], groups: Map<number, TsrEntry[]>) {
  const personColor = new Map(people.map((p, i) => [p.id, COLORS[i % COLORS.length]]));
  const ofOne = [...groups.values()].map(receiversOf).filter((about) => about.length === 1);
  const lit = new Set<string>();
  for (const id of new Set(ofOne.map(([about]) => about))) {
    const own = personColor.get(id)!;
    const color = lit.has(own) ? (COLORS.find((c) => !lit.has(c)) ?? own) : own;
    personColor.set(id, color);
    lit.add(color);
  }
  const taken = new Set(personColor.values());
  const groupColor = new Map<number, string>();
  for (const [group, entries] of groups) {
    const about = receiversOf(entries);
    if (about.length === 1) {
      groupColor.set(group, personColor.get(about[0])!);
    } else {
      const color = COLORS.find((c) => !taken.has(c)) ?? NO_FREE_COLOR;
      taken.add(color);
      groupColor.set(group, color);
    }
  }
  return { personColor, groupColor };
}

const LABEL_ORDER = ['shared', 'reworded', 'own', 'short'];
/** Shared lines draw in first, the highest percentage before the others. */
const drawOrder = (l: AnswerLabel) => LABEL_ORDER.indexOf(l.label) * 1000 - (l.percent ?? 0);
const DEPTH = { rest: 0, reworded: 1, shared: 2 } as const;

/** The people in both columns and a line per entry, for a drawing `width` wide. */
export function drawGraph(
  people: readonly TsrPerson[],
  entries: readonly TsrEntry[],
  labels: Labels,
  width: number,
  narrow: boolean,
): GraphPicture {
  const row = rowHeight(people.length, narrow);
  const groups = groupsOf(entries, labels);
  const { personColor, groupColor } = colorsOf(people, groups);
  const place = new Map(people.map((p, i) => [p.id, i]));
  const given = new Map<string, number>();
  for (const { from } of entries) given.set(from, (given.get(from) ?? 0) + 1);
  const turns = [...new Set(entries.map((e) => drawOrder(labels.get(e.id)!)))].sort((a, b) => a - b);

  // A person's lines meet their row a few pixels apart, in the order of the people at the other end.
  const spread = Math.min(10, (row - 14) / Math.max(1, people.length - 1));
  const middle = (people.length - 1) / 2;
  const heightAt = (at: number, other: number) => row * (at + 0.5) + (other - middle) * spread;
  const [start, end, bend] = [8, width - 8, 0.375 * width];

  const lines = entries.map((entry): GraphLine => {
    const label = labels.get(entry.id)!;
    const [from, about] = [place.get(entry.from)!, place.get(entry.about)!];
    const [y1, y2] = [heightAt(from, about), heightAt(about, from)];
    const points = Array.from({ length: 41 }, (_, k): Point => {
      const t = k / 40;
      const u = 1 - t;
      return [
        u ** 3 * start + 3 * u * u * t * bend + 3 * u * t * t * (width - bend) + t ** 3 * end,
        u ** 3 * y1 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y2,
      ];
    });
    return {
      entry,
      label,
      path: `M${start} ${y1}C${bend} ${y1} ${width - bend} ${y2} ${end} ${y2}`,
      points,
      color:
        label.group !== null ? groupColor.get(label.group)!
        : label.label === 'reworded' ? personColor.get(entry.about)!
        : PLAIN,
      width: lineWidth(entry.percent, given.get(entry.from)!),
      turn: turns.indexOf(drawOrder(label)),
      ring: entry.from === entry.about ? [narrow ? 22 : 34, y1] : null,
    };
  });

  return {
    rowHeight: row,
    height: row * people.length,
    lines,
    drawn: [...lines].sort((a, b) => DEPTH[kindOf(a.label)] - DEPTH[kindOf(b.label)]),
    groups,
    groupColor,
    personColor,
  };
}

/** How far a point is from the straight piece between two points of a curve. */
function distanceTo(x: number, y: number, [x1, y1]: Point, [x2, y2]: Point): number {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const along = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(x1 + t * dx - x, y1 + t * dy - y);
}

/** Lines this close to equally near are both under the pointer: a click comes in whole pixels, a move in parts of one. */
const SAME = 1;

/**
 * The line within REACH of a point and nearest to it; those of `first` answer before any other. Where two
 * cross, the one earlier in `lines` answers, so give them topmost first.
 */
export function nearestLine(
  lines: readonly GraphLine[],
  x: number,
  y: number,
  first: (line: GraphLine) => boolean = () => false,
): GraphLine | null {
  const nearestOf = (some: readonly GraphLine[]) => {
    let best: GraphLine | null = null;
    let distance = REACH;
    for (const line of some) {
      for (let i = 1; i < line.points.length; i++) {
        const d = distanceTo(x, y, line.points[i - 1], line.points[i]);
        if (best === null || best === line ? d < distance : d < distance - SAME) {
          distance = d;
          best = line;
        }
      }
    }
    return best;
  };
  return nearestOf(lines.filter(first)) ?? nearestOf(lines);
}

/** Where a tooltip hangs, in pixels from its box's edges. */
export interface TooltipPlace {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
}

/** The tooltip's distance from the pointer, and the least it keeps from the window's sides. */
const GAP = 16;
const EDGE = 8;

/** A tooltip's place beside a point in the window, on whichever side has the room; from the edges of `box`, so it scrolls along. */
export function placeTooltip(box: DOMRect, x: number, y: number): TooltipPlace {
  const across = document.documentElement.clientWidth;
  const width = Math.min(300, across - 2 * EDGE);
  const left = Math.max(EDGE, x + GAP + width > across - EDGE ? x - GAP - width : x + GAP);
  const below = y < window.innerHeight / 2;
  return { left: left - box.left, width, ...(below ? { top: y - box.top + 18 } : { bottom: box.bottom - y + 18 }) };
}
