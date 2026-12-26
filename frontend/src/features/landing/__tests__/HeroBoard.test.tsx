import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import HeroBoard from '../components/HeroBoard';
import StagePr from '../components/scenes/StagePr';
import '../components/spotlights/Spotlight.scss';
import { stubMedia } from './stubMedia';
import { arrive, stubObserver } from './stubObserver';

const REDUCED = '(prefers-reduced-motion: reduce)';
const COLUMNS = ['To do', 'In progress', 'In review', 'Done'];

const all = (selector: string, root: ParentNode = document) => Array.from(root.querySelectorAll<HTMLElement>(selector));

/** The tasks as they are now: while the board starts over, the ones that fade in. */
const tasks = () => all('.hero-board__tasks:not(.is-leaving) .hero-board__task');

const keyOf = (task: Element) => task.querySelector('.hero-board__key')!.firstChild!.textContent!;
const task = (key: string) => tasks().find((element) => keyOf(element) === key)!;

/** Each column's tasks, top to bottom, from the places the stylesheet draws them at. */
function board() {
  const place = (element: HTMLElement, name: string) => Number(element.style.getPropertyValue(name));
  const above = (element: HTMLElement) => place(element, '--tall') + place(element, '--short');
  return COLUMNS.map((_, column) =>
    tasks()
      .filter((element) => place(element, '--col') === column)
      .sort((a, b) => above(a) - above(b))
      .map(keyOf),
  );
}

const counts = () => all('.hero-board__count').map((count) => Number(count.textContent));
const chip = (key: string) => task(key).querySelector('.hero-board__pr > .stage-pr')?.textContent;
const note = (key: string) => task(key).querySelector('.hero-board__note')?.textContent;
const moving = () => tasks().filter((element) => element.matches('.is-moving')).map(keyOf);
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const TODO = ['GT-15', 'GT-16'];
const DONE = ['GT-7', 'GT-8', 'GT-10'];

function expectStart() {
  expect(board()).toEqual([TODO, ['GT-12'], ['GT-9'], DONE]);
  expect(counts()).toEqual([2, 1, 1, 3]);
  expect([chip('GT-12'), chip('GT-9')]).toEqual(['#41 open', '#38 open']);
  expect([note('GT-12'), note('GT-9')]).toEqual([undefined, undefined]);
}

function expectEnd() {
  expect(board()).toEqual([TODO, ['GT-9'], [], ['GT-12', ...DONE]]);
  expect(counts()).toEqual([2, 1, 0, 4]);
  expect([chip('GT-12'), chip('GT-9')]).toEqual(['#41 merged', '#38 checks failed']);
  expect([note('GT-12'), note('GT-9')]).toEqual(['Done · Jordan · just now', 'Conflicts with main']);
}

beforeEach(() => {
  vi.useFakeTimers();
  stubObserver();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The board on screen, its loop about to begin. */
function show() {
  const view = render(<HeroBoard />);
  act(() => arrive('.hero__board', true));
  return view;
}

describe('HeroBoard', () => {
  it('is a sprint of four columns at rest, for sighted readers only', () => {
    const { container } = render(<HeroBoard />);
    expect(container.firstElementChild).toHaveClass('hero__board');
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstElementChild).toHaveAttribute('inert');
    expect(all('.hero-board__head > *').map((part) => part.textContent)).toEqual(['Sprint 3', 'Jan 12 – Jan 25', 'Active']);
    expect(all('.hero-board__col').map((column) => column.firstChild?.textContent)).toEqual(COLUMNS);
    expect(tasks().map((element) => `${keyOf(element)} ${element.querySelector('.hero-board__title')?.textContent}`)).toEqual([
      'GT-15 Invite flow copy',
      'GT-16 Export grades CSV',
      'GT-12 Roster API',
      'GT-9 Attendance tab',
      'GT-7 Login page',
      'GT-8 Team channels',
      'GT-10 Search bar',
    ]);
    expectStart();
    expect(moving()).toEqual([]);
  });

  it('plays its steps in order, twelve seconds of them', () => {
    show();
    pass(1799);
    expectStart();

    pass(1); // GT-12 goes to review
    expect(moving()).toEqual(['GT-12']);
    expect(board()).toEqual([TODO, [], ['GT-12', 'GT-9'], DONE]);
    expect(counts()).toEqual([2, 0, 2, 3]);
    expect([chip('GT-12'), chip('GT-9')]).toEqual(['#41 open', '#38 open']);

    pass(2000); // a check fails on GT-9
    expect(moving()).toEqual([]);
    expect(board()).toEqual([TODO, [], ['GT-12', 'GT-9'], DONE]);
    expect(chip('GT-9')).toBe('#38 checks failed');
    expect(note('GT-9')).toBe('Conflicts with main');

    pass(2200); // which sends it back
    expect(moving()).toEqual(['GT-9']);
    expect(board()).toEqual([TODO, ['GT-9'], ['GT-12'], DONE]);
    expect(counts()).toEqual([2, 1, 1, 3]);
    expect(note('GT-9')).toBe('Conflicts with main');
    expect(chip('GT-12')).toBe('#41 open');

    pass(2000); // GT-12 is merged
    expect(moving()).toEqual([]);
    expect(board()).toEqual([TODO, ['GT-9'], ['GT-12'], DONE]);
    expect(chip('GT-12')).toBe('#41 merged');
    expect(note('GT-12')).toBeUndefined();

    pass(900); // and done
    expect(moving()).toEqual(['GT-12']);
    expectEnd();

    pass(2600); // the start fades in over the end
    expect(all('.hero-board__tasks')).toHaveLength(2);
    expect(all('.is-leaving .hero-board__note')).toHaveLength(2);
    expectStart();

    pass(500);
    expect(all('.hero-board__tasks')).toHaveLength(1);
    expectStart();
  });

  it('starts over, with the same tasks that faded in', () => {
    show();
    pass(1800);
    for (const step of [2000, 2200, 2000, 900, 2600]) pass(step);
    const fadedIn = task('GT-12');
    pass(500);
    expect(task('GT-12')).toBe(fadedIn);
    for (const step of [1800, 2000, 2200, 2000, 900]) pass(step);
    expectEnd();
    expect(task('GT-12')).toBe(fadedIn);
  });

  it('leaves room for a line above a task', () => {
    show();
    for (const step of [1800, 2000, 2200, 2000, 900]) pass(step);
    expect(DONE.map((key) => task(key).style.getPropertyValue('--notes'))).toEqual(['1', '1', '1']);
    expect(task('GT-12').style.getPropertyValue('--notes')).toBe('0');
  });

  it('fades what a chip and a count said before, for the one step that changes them', () => {
    show();
    pass(1800);
    expect(all('[data-was]').map((count) => [count.dataset.was, count.textContent])).toEqual([['1', '0'], ['1', '2']]);
    expect(all('.hero-board__pr-was')).toHaveLength(0);
    pass(2000);
    expect(all('[data-was]')).toHaveLength(0);
    expect(all('.hero-board__pr-was').map((was) => was.textContent)).toEqual(['#38 open']);
    pass(2200);
    expect(all('.hero-board__pr-was')).toHaveLength(0);
  });

  it('waits until it is on screen, and while it is off it', () => {
    render(<HeroBoard />);
    pass(60_000);
    expectStart();
    expect(vi.getTimerCount()).toBe(0);
    act(() => arrive('.hero__board', true));
    pass(1800);
    expect(moving()).toEqual(['GT-12']);
    act(() => arrive('.hero__board', false));
    expect(vi.getTimerCount()).toBe(0);
    pass(60_000);
    expect(board()).toEqual([TODO, [], ['GT-12', 'GT-9'], DONE]);
    act(() => arrive('.hero__board', true));
    pass(2000);
    expect(chip('GT-9')).toBe('#38 checks failed');
  });

  it('waits while its tab is hidden', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    show();
    hidden.mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(vi.getTimerCount()).toBe(0);
    pass(60_000);
    expectStart();
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    pass(1800);
    expect(moving()).toEqual(['GT-12']);
  });

  it('waits while it is told not to play, as when its card is behind another', () => {
    const view = render(<HeroBoard playing={false} />);
    act(() => arrive('.hero__board', true));
    expect(vi.getTimerCount()).toBe(0);
    pass(60_000);
    expectStart();
    view.rerender(<HeroBoard playing />);
    pass(1800);
    expect(moving()).toEqual(['GT-12']);
  });

  it('is drawn as the loop ends up under reduced motion, and never plays', () => {
    const media = stubMedia({ [REDUCED]: true });
    render(<HeroBoard />);
    expectEnd();
    expect(vi.getTimerCount()).toBe(0);
    pass(60_000);
    expectEnd();
    expect(all('[data-was], .hero-board__pr-was, .is-leaving')).toHaveLength(0);

    act(() => media.set(REDUCED, false)); // the setting is switched off
    act(() => arrive('.hero__board', true));
    pass(1800);
    expect(moving()).toEqual(['GT-12']);
    act(() => media.set(REDUCED, true)); // and on again, mid-loop
    expectEnd();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is drawn as the loop ends up where nothing can say it is on screen', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(<HeroBoard />);
    pass(60_000);
    expectEnd();
  });

  it('stops for good when it is taken away', () => {
    const { unmount } = show();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(() => arrive('.hero__board', true)).toThrow();
  });
});

describe("the board's stylesheet", () => {
  const motion = 'prefers-reduced-motion: no-preference';

  it('animates only where motion is allowed, at every width', () => {
    render(<HeroBoard />);
    const moves: Array<[selector: string, property: string]> = [
      ['.hero-board__task', 'transition'],
      ['.hero-board__task.is-moving', 'transition'],
      ['.hero-board__task.is-moving .hero-board__card', 'animation'],
      ['.hero-board__note', 'animation'],
    ];
    for (const [selector, property] of moves) {
      const [rule] = cssRules(selector, motion);
      expect(rule.getPropertyValue(property), selector).toContain('var(--gt-dur-');
      for (const still of cssRules(selector)) expect(still.getPropertyValue(property), selector).toBe('');
      expect(cssRules(selector, 'width').every((sized) => sized.getPropertyValue(property) === '')).toBe(true);
    }
  });

  it('moves by transform and opacity alone', () => {
    render(<HeroBoard />);
    const frames = Array.from(document.styleSheets)
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .filter((rule): rule is CSSKeyframesRule => 'name' in rule && String(rule.name).startsWith('hero-board-'));
    expect(frames).toHaveLength(6);
    for (const { name, cssRules: steps } of frames) {
      for (const step of Array.from(steps) as CSSKeyframeRule[]) {
        for (const property of Array.from(step.style)) expect(['transform', 'opacity'], name).toContain(property);
      }
    }
  });

  it('fits its columns in its card, and the card on every phone', () => {
    render(<HeroBoard />);
    const px = (value: string) => Number.parseFloat(value);
    const inside = (rule: CSSStyleDeclaration) =>
      px(rule.getPropertyValue('--w-todo')) + 3 * px(rule.getPropertyValue('--w-col')) + 3 * px(rule.getPropertyValue('--gap'));
    const [wide] = cssRules('.hero__board');
    expect(px(wide.getPropertyValue('width')) - 2 * 18).toBe(inside(wide));
    const [phone] = cssRules('.hero__board', 'max-width: 767px');
    const width = px(phone.getPropertyValue('width'));
    expect(width - 2 * 10).toBe(inside(phone));
    // Each step's board fits the narrowest screen the next step leaves to it.
    const steps: Array<[query: string, narrowest: number]> = [
      ['max-width: 540px', 431],
      ['max-width: 430px', 380],
      ['max-width: 379px', 360],
      ['max-width: 359px', 320],
    ];
    expect(width).toBeLessThanOrEqual(541);
    for (const [query, narrowest] of steps) {
      const zoom = Number(cssRules('.hero__board', query)[0].getPropertyValue('zoom'));
      expect(zoom, query).toBeGreaterThan(0);
      expect(width * zoom, query).toBeLessThanOrEqual(narrowest - 15);
    }
  });
});

describe('StagePr', () => {
  it('says its state in words, a failed check with a cross', () => {
    const { container } = render(
      <>
        <StagePr label="#1" state="open" />
        <StagePr label="#2" state="merged" />
        <StagePr label="#3" state="failed" />
      </>,
    );
    const chips = all('.stage-pr', container);
    expect(chips.map((element) => element.textContent)).toEqual(['#1 open', '#2 merged', '#3 checks failed']);
    expect(chips.map((element) => element.className)).toEqual([
      'stage-pr stage-pr--open',
      'stage-pr stage-pr--merged',
      'stage-pr stage-pr--failed',
    ]);
    expect(chips.map((element) => element.querySelector('svg')!.classList.contains('lucide-x'))).toEqual([false, false, true]);
    expect(cssRules('.stage-pr--failed')[0].getPropertyValue('color')).toBe('var(--gt-error-text)');
  });
});
