import { describe, expect, it } from 'vitest';
import { currentSection, measureSections, placeKept, progressAt } from '../measure';
import { staggerStep } from '../stagger';

const page = measureSections([0, 800, 1600, 2400], 800, 3600); // scrolls 2800

describe('the measure', () => {
  it('starts each section when its top reaches 45% of the viewport', () => {
    expect(page.scrollMax).toBe(2800);
    expect(page.starts).toEqual([0, 440, 1240, 2040]);
    expect(page.marks.map((mark) => Number(mark.toFixed(3)))).toEqual([0, 0.157, 0.443, 0.729]);
  });

  it('names the section the reader is in', () => {
    expect([0, 438, 440, 1239, 2040, 2800].map((y) => currentSection(page, y))).toEqual([0, 0, 1, 1, 3, 3]);
  });

  it('makes a section that starts past the end current at the end', () => {
    const short = measureSections([0, 800, 2000], 1000, 2400); // scrolls 1400; the last would start at 1550
    expect(short.marks[2]).toBe(1);
    expect(currentSection(short, 1398)).toBe(1);
    expect(currentSection(short, 1400)).toBe(2);
  });

  it('holds everything at the top on a page that does not scroll', () => {
    const still = measureSections([0, 300, 600], 900, 900);
    expect(still.marks).toEqual([0, 0, 0]);
    expect(currentSection(still, 0)).toBe(0);
    expect(progressAt(still, 0)).toBe(0);
  });

  it('keeps progress between 0 and 1', () => {
    expect([-50, 0, 1400, 2800, 2900].map((y) => progressAt(page, y))).toEqual([0, 0, 0.5, 1, 1]);
  });

  it('puts the end of the trail on a mark just when its section becomes current', () => {
    page.starts.forEach((start, index) => {
      expect(progressAt(page, start)).toBeCloseTo(page.marks[index], 10);
      expect(currentSection(page, start)).toBe(index);
    });
  });

  it('never starts a section before the one above it', () => {
    // The second section is already past the line at the top of the page, and the third is out of order.
    const odd = measureSections([0, 200, 100, 2000], 800, 3600);
    expect(odd.starts).toEqual([0, 0, 0, 1640]);
    expect(measureSections([0, 1600, 900], 800, 3600).starts).toEqual([0, 1240, 1240]);
  });

  it('measures a page with no section', () => {
    const empty = measureSections([], 800, 3600);
    expect(empty).toEqual({ starts: [], marks: [], scrollMax: 2800 });
    expect(currentSection(empty, 500)).toBe(0);
  });
});

describe('placeKept', () => {
  // Three sections and the end of the page: every section a screen tall, then the second twice as tall.
  const before = [0, 800, 1600, 2400];
  const after = [0, 1000, 2600, 3600];

  it('keeps a section whose top is on screen at the same height', () => {
    expect(placeKept(before, after, 1, 700)).toBe(900); // 100px down the window, before and after
    expect(placeKept(before, after, 2, 1600)).toBe(2600);
  });

  it('keeps a reader who is part-way through a section as far through it', () => {
    expect(placeKept(before, after, 1, 1000)).toBe(1400); // a quarter of 800, then of 1600
    expect(placeKept(after, before, 1, 1400)).toBe(1000);
  });

  it('has nothing to do when the section has not moved', () => {
    expect(placeKept(before, [0, 800, 2400, 3200], 1, 1000)).toBeNull(); // it grew, below its top
    expect(placeKept(before, after, 0, 300)).toBeNull();
    expect(placeKept(before, before.map((edge) => edge + 0.4), 1, 1000)).toBeNull();
  });
});

it('halves each stagger gap', () => {
  expect([0, 1, 2, 3, 4].map(staggerStep)).toEqual([0, 1, 1.5, 1.75, 1.875]);
});
