/** The graph's drawing: thickness, rows, colours, the nearest line, and where the tooltip hangs. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHART_COLORS } from '../../chartColors';
import { drawGraph, lineWidth, nearestLine, placeTooltip, REACH, rowHeight } from '../geometry';
import { labelsOf, type TsrPart, type TsrPerson } from '../model';
import { partFrom } from './support';

const FIVE = CHART_COLORS.slice(0, 5);
const TEXTS: Record<string, string> = {
  Ana: 'Built the login page and every one of its tests',
  Ben: 'Planned the survey and talked with nine students',
  Cai: 'Drew the map screen and joined it to the places table',
  Dee: 'Moved the database over and wrote down each step',
  Eli: 'Recorded the demo video and edited it twice',
  Fay: 'Led standup every morning and kept notes for us',
  Gus: 'Repaired the flaky build and sped up the pipeline',
  Hal: 'Designed the icons and chose the colour palette',
};
const people = (n: number): TsrPerson[] => Object.keys(TEXTS).slice(0, n).map((name) => ({ id: name, name }));

const draw = (part: TsrPart, width = 400) => drawGraph(part.people, part.entries, labelsOf(part, 'went_well'), width, false);
/** A team of `n` who all wrote about everyone; the first two wrote the same about each of `shared`. */
function everyoneWrote(n: number, shared: readonly string[]): TsrPart {
  const team = people(n);
  return partFrom(
    team,
    team.flatMap(({ id: from }, i) =>
      team.map(({ id: about }) => [from, about, shared.includes(about) && i < 2 ? TEXTS[about] : 'ok'] as const),
    ),
  );
}
/** The colour of a receiver, and those of the shared lines that reach them. */
const colorsAt = (part: TsrPart, about: string) => {
  const picture = draw(part);
  const lines = picture.lines.filter((l) => l.entry.about === about && l.label.label === 'shared').map((l) => l.color);
  return [picture.personColor.get(about), ...new Set(lines)];
};

describe('thickness', () => {
  it('is 3 px for an equal share, whatever the team’s size', () => {
    expect(lineWidth(25, 4)).toBeCloseTo(3);
    expect(lineWidth(12.5, 8)).toBeCloseTo(3);
  });

  it('grows with the contribution, between 1 and 9 px', () => {
    expect(lineWidth(50, 4)).toBeCloseTo(3 * 2 ** 1.25);
    expect(lineWidth(0, 4)).toBe(1);
    expect(lineWidth(5, 5)).toBe(1);
    expect(lineWidth(100, 4)).toBe(9);
  });

  it('goes by the answers a person gave, not by the team’s size', () => {
    const part = partFrom(people(4), [['Ana', 'Ben', ''], ['Ana', 'Cai', ''], ['Ben', 'Ana', '']]);
    expect(draw(part).lines.map((l) => l.width)).toEqual([lineWidth(25, 2), lineWidth(25, 2), lineWidth(25, 1)]);
  });
});

it('rows close up to one height until 8 people, and then the graph gets taller', () => {
  expect(rowHeight(4, false)).toBe(116);
  expect(rowHeight(5, false) * 5).toBeCloseTo(470);
  expect(rowHeight(8, false) * 8).toBeCloseTo(470);
  expect(rowHeight(9, false) * 9).toBeGreaterThan(470);
  expect(rowHeight(4, true)).toBe(84);
});

describe('colours', () => {
  it.each([4, 5])('in a team of %i everyone has one, and a group takes its receiver’s', (n) => {
    const names = people(n).map((p) => p.id);
    const part = everyoneWrote(n, names);
    names.forEach((name, i) => expect(colorsAt(part, name)).toEqual([FIVE[i], FIVE[i]]));
  });

  it.each([
    { n: 6, first: 'Ana', second: 'Fay', own: FIVE[0], free: FIVE[1] },
    { n: 8, first: 'Cai', second: 'Hal', own: FIVE[2], free: FIVE[0] },
  ])('in a team of $n the second group with a repeated colour takes a free one, with its receiver', ({ n, first, second, own, free }) => {
    const part = everyoneWrote(n, [first, second]);
    expect(colorsAt(everyoneWrote(n, []), second)).toEqual([own]);
    expect(colorsAt(part, first)).toEqual([own, own]);
    expect(colorsAt(part, second)).toEqual([free, free]);
  });

  it('a repeated colour stays when only one of the two has a group', () => {
    expect(colorsAt(everyoneWrote(6, ['Fay']), 'Fay')).toEqual([FIVE[0], FIVE[0]]);
  });

  it('a group about several people takes one that no receiver and no other group has', () => {
    const part = partFrom(people(4), [
      ['Ana', 'Ben', TEXTS.Ana], ['Ana', 'Cai', TEXTS.Ana], ['Ana', 'Dee', TEXTS.Ana],
      ['Ben', 'Ana', TEXTS.Ben], ['Cai', 'Ana', TEXTS.Ben],
    ]);
    expect(draw(part).lines.map((l) => l.color)).toEqual([FIVE[4], FIVE[4], FIVE[4], FIVE[0], FIVE[0]]);
  });

  it('with none left, such a group takes the colour of text', () => {
    const team = people(5);
    const part = partFrom(team, [
      ['Ana', 'Ben', TEXTS.Ana], ['Ana', 'Cai', TEXTS.Ana], ['Dee', 'Dee', 'ok'], ['Eli', 'Eli', 'ok'],
    ]);
    expect(part.people).toHaveLength(5);
    expect(draw(part).groupColor.get(0)).toBe('var(--gt-text-primary)');
  });

  it('plain lines are grey', () => {
    expect(new Set(draw(everyoneWrote(4, [])).lines.map((l) => l.color))).toEqual(new Set(['var(--gt-border-control)']));
  });
});

describe('the drawing', () => {
  const picture = draw(everyoneWrote(4, ['Ben']));

  it('puts a ring on self-reviews only, and shared lines on top', () => {
    for (const { entry, ring } of picture.lines) expect(ring !== null).toBe(entry.from === entry.about);
    expect(picture.drawn.map((l) => l.label.label).slice(-3)).toEqual(['short', 'shared', 'shared']);
  });

  it('draws shared lines in first, and lines with one label and percentage together', () => {
    for (const line of picture.lines) expect(line.turn).toBe(line.label.label === 'shared' ? 0 : 1);
  });
});

describe('the nearest line', () => {
  // Two level lines, one per row, and one that crosses from the first row to the second.
  const { lines } = draw(partFrom(people(2), [['Ana', 'Ana', ''], ['Ben', 'Ben', ''], ['Ana', 'Ben', '']]));
  const [ana, ben, across] = lines;
  const level = ana.points[20][1];

  it('answers within 12 px, all along a line', () => {
    expect(REACH).toBe(12);
    const halfway = (ana.points[20][0] + ana.points[21][0]) / 2;
    expect(nearestLine([ana, ben], halfway, level - 11.9)).toBe(ana);
    expect(nearestLine([ana, ben], 200, level + 11)).toBe(ana);
    expect(nearestLine([ana, ben], 200, level + 13)).toBeNull();
  });

  // Just off the crossing line's start, where the level one is in reach too.
  const [x, y] = across.points[2];

  it('is the closest of those in reach', () => {
    expect(Math.abs(y - level)).toBeLessThan(REACH);
    expect(nearestLine(lines, x, y)).toBe(across);
  });

  it('is one of the pick’s while one is in reach, even if another is closer', () => {
    expect(nearestLine(lines, x, y, (l) => l === ana)).toBe(ana);
    expect(nearestLine(lines, 200, ben.points[20][1], (l) => l === ana)).toBe(ben);
  });
});

describe('the tooltip’s place', () => {
  afterEach(() => vi.restoreAllMocks());
  const box = { left: 100, top: 50, bottom: 550, right: 500 } as DOMRect;
  const inWindow = (width: number) => vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width);

  it('is right of the pointer and under it, in the window’s upper half', () => {
    inWindow(1200);
    expect(placeTooltip(box, 300, 100)).toEqual({ left: 216, width: 300, top: 68 });
  });

  it('is left of it without room on the right, and over it in the lower half', () => {
    inWindow(600);
    const y = window.innerHeight - 10;
    expect(placeTooltip(box, 500, y)).toEqual({ left: 84, width: 300, bottom: 568 - y });
  });

  it('stays inside a narrow window', () => {
    inWindow(300);
    expect(placeTooltip(box, 150, 100)).toMatchObject({ left: 8 - box.left, width: 284 });
  });
});
