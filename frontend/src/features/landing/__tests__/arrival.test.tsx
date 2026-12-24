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

const TEXT = [
  '.hero__content > *',
  '.spotlight__text > *',
  '.course-band__title',
  '.course-band__items > li',
  '.course-band__actions',
  '.projects-section__eyebrow',
  '.projects-section__title',
  '.projects-section__lead',
  '.projects-section__grid > li',
  '.projects-section__actions',
  '.projects-section__note',
];
const CARDS = ['.stage-card', '.hero__board'];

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

  it('waits by the halving stagger, a section’s text first and then its cards', () => {
    const waits = [2, 3, 4, 5, 6].map((n) => valueOf(`.spotlight__text > :nth-child(${n})`, 'transition-delay'));
    expect(waits).toEqual([1, 1.5, 1.75, 1.875, 1.9375].map((step) => `calc(var(--gt-stagger-base) * ${step})`));
    expect(valueOf('.stage-card', 'transition')).toContain('calc(var(--gt-stagger-base) * (2 + var(--reveal-step, 0)))');
    expect(valueOf('.hero__board', 'transition')).toContain('calc(var(--gt-stagger-base) * 2)');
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
  await screen.findByRole('link', { name: /Dell LCBot/ });
  const cards = container.querySelectorAll('.projects-section__grid > li');
  expect(cards).toHaveLength(3);
  const arrived = '.projects-section.is-seen .projects-section__grid > li';
  expect(valueOf(arrived, 'opacity')).toBe('1');
  for (const card of cards) expect(card.matches(arrived)).toBe(true);
});
