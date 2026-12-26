import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import LandingPage from '../LandingPage';

const renderPage = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );

const TEXT = ['.arrives > *', '.spotlight__text > *', '.course-band__items > li', '.projects-section__grid > li'];
const CARDS = ['.stage-card', '.arrives-last'];

/** The first rule for a selector that sets a property. */
const valueOf = (selector: string, property: string, condition?: string) =>
  cssRules(selector, condition)
    .map((rule) => rule.getPropertyValue(property))
    .find(Boolean) ?? '';

describe('arrival', () => {
  beforeEach(() => void renderPage());

  it("moves text by the grammar's small travel and cards by its travel", () => {
    for (const selector of TEXT) expect(valueOf(selector, 'transform'), selector).toBe('translateY(var(--gt-travel-sm))');
    for (const selector of CARDS) expect(valueOf(selector, 'transform'), selector).toBe('translateY(var(--gt-travel))');
  });

  it("times arrival with the grammar's tokens", () => {
    for (const selector of [...TEXT, ...CARDS]) {
      const transition = valueOf(selector, 'transition');
      expect(transition, selector).toContain('var(--gt-dur-base)');
      expect(transition, selector).toContain('var(--gt-ease-settle)');
      expect(transition, selector).not.toMatch(/\d(ms|s)\b/);
    }
  });

  it('is for every part of every section, and for the hero’s board', () => {
    const lists = ['.hero__content', '.spotlight__text', '.course-band__inner', '.projects-section__inner'];
    for (const list of lists) {
      const found = document.querySelectorAll(list);
      expect(found.length, list).toBeGreaterThan(0);
      for (const element of found) expect(element, list).toHaveClass('arrives');
    }
    expect(document.querySelectorAll('.spotlight__text')).toHaveLength(4);
    expect(document.querySelector('.hero__board')).toHaveClass('arrives-last');
    // A part that holds a list stays put, so nothing fades in twice.
    for (const holder of ['.course-band__items', '.projects-section__cards']) {
      const [rule] = cssRules(`.arrives > ${holder}`);
      expect([rule.getPropertyValue('opacity'), rule.getPropertyValue('transform')], holder).toEqual(['1', 'none']);
    }
  });

  it('waits by the halving stagger, a section’s text first and then its cards', () => {
    const turns = (list: string, from: number) =>
      [0, 1, 2, 3, 4].map((n) => valueOf(`${list} > :nth-child(${from + n})`, '--turn'));
    expect(turns('.arrives', 2)).toEqual(['1', '1.5', '1.75', '1.875', '1.9375']);
    expect(turns('.course-band__items', 1)).toEqual(['1', '1.5', '1.75', '1.875', '1.9375']);
    expect(valueOf('.arrives > .course-band__actions', '--turn')).toBe('2');
    expect(valueOf('.arrives > *', 'transition')).toContain('calc(var(--gt-stagger-base) * var(--turn, 0))');
    // The hero's board and the pinned stage have no step of their own, so they take the first card's turn.
    for (const card of CARDS) {
      expect(valueOf(card, 'transition'), card).toContain('calc(var(--gt-stagger-base) * (2 + var(--reveal-step, 0)))');
    }
  });

  it('gives each card on a stage its place in the stagger', () => {
    const steps = Array.from(document.querySelectorAll<HTMLElement>('.observe-stage .stage-card'), (card) =>
      card.style.getPropertyValue('--reveal-step'),
    );
    expect(steps).toEqual(['0', '1', '1.5']);
  });

  it('loops nothing', () => {
    const landing = /hero|spotlight|stage-card|trio|observe|account|build|ai-|landing-rail|course-band|projects-section/;
    const styleRules = (rules: CSSRuleList): CSSStyleRule[] =>
      Array.from(rules).flatMap((rule) => {
        const inner = 'cssRules' in rule ? styleRules((rule as CSSGroupingRule).cssRules) : [];
        return 'selectorText' in rule ? [rule as CSSStyleRule, ...inner] : inner;
      });
    const looping = Array.from(document.styleSheets)
      .flatMap((sheet) => styleRules(sheet.cssRules))
      .filter((rule) => landing.test(rule.selectorText))
      .filter((rule) => /infinite/.test(rule.style.getPropertyValue('animation') + rule.style.getPropertyValue('animation-iteration-count')));
    expect(looping.map((rule) => rule.selectorText)).toEqual([]);
  });

  it('shows everything at once with reduced motion', () => {
    for (const selector of [...TEXT, ...CARDS]) {
      const [rule] = cssRules(selector, 'prefers-reduced-motion');
      expect(rule?.getPropertyValue('opacity'), selector).toBe('1');
      expect(rule.getPropertyValue('transform'), selector).toBe('none');
      expect(rule.getPropertyValue('transition'), selector).toBe('none');
    }
  });
});

describe('arriving once', () => {
  type Entry = { isIntersecting: boolean };
  const watched = new Map<Element, (entries: Entry[]) => void>();

  beforeEach(() => {
    watched.clear();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly callback: (entries: Entry[]) => void;
        constructor(callback: (entries: Entry[]) => void) {
          this.callback = callback;
        }
        observe(element: Element) {
          watched.set(element, this.callback);
        }
        disconnect() {}
      },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('is each section’s own, and leaving a section takes nothing back', () => {
    const { container } = renderPage();
    const sections = Array.from(container.querySelectorAll('section[id]'));
    expect(sections).toHaveLength(7);
    for (const section of sections) expect(section, section.id).not.toHaveClass('is-seen');

    for (const [index, section] of sections.entries()) {
      act(() => watched.get(section)!([{ isIntersecting: true }]));
      expect(sections.map((s) => s.classList.contains('is-seen'))).toEqual(sections.map((_, i) => i <= index));
    }
    act(() => watched.get(sections[3])!([{ isIntersecting: false }]));
    expect(sections[3]).toHaveClass('is-seen');
  });
});

it('shows the project cards even when they load after their section was seen', async () => {
  const { container } = renderPage();
  // The cards are a chunk of their own, and a busy machine can take over the default second to load it.
  await screen.findByRole('link', { name: /Dell LCBot/ }, { timeout: 4000 });
  const cards = container.querySelectorAll('.projects-section__grid > li');
  expect(cards).toHaveLength(3);
  const arrived = '.is-seen .projects-section__grid > li';
  expect(valueOf(arrived, 'opacity')).toBe('1');
  for (const card of cards) expect(card.matches(arrived)).toBe(true);
});
