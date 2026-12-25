import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import HeroGraph from '../components/HeroGraph';
import { stubMedia } from './stubMedia';

const TEAM = ['Jordan Lee', 'Alex Kim', 'Sam Rivera', 'Priya Shah'];
const STAYS = 4500;

const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const reviews = () => all('.hero-graph__review');

/** The number of the line that is lit: one line, whose words and whose two people are the ones shown. */
function lit(): number {
  const indexes = ['.hero-graph__lit', '.hero-graph__review'].map((selector) => {
    const found = all(selector).flatMap((element, index) => (element.matches('.is-lit') ? [index] : []));
    expect(found, selector).toHaveLength(1);
    return found[0];
  });
  expect(indexes[1]).toBe(indexes[0]);
  const people = ['wrote', 'about'].map((side) =>
    all(`.hero-graph__people--${side} .hero-graph__person`).findIndex((person) => person.matches('.is-lit')),
  );
  expect(people).toEqual([Math.floor(indexes[0] / 4), indexes[0] % 4]);
  return indexes[0];
}

const reach = (line: number) => document.querySelector(`[data-line="${line}"]`)!;
const body = () => document.querySelector('.hero-graph__body')!;
const point = (line: number) => fireEvent.pointerOver(reach(line), { pointerType: 'mouse' });
const leave = () => fireEvent.pointerLeave(body(), { pointerType: 'mouse' });
/** What a browser says of a finger's tap: it comes, it goes, and only then the click. */
function tap(line: number) {
  fireEvent.pointerOver(reach(line), { pointerType: 'touch' });
  fireEvent.pointerDown(reach(line), { pointerType: 'touch' });
  fireEvent.pointerLeave(body(), { pointerType: 'touch' });
  fireEvent.click(reach(line));
}
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const show = (playing = true) => render(<HeroGraph playing={playing} onReady={() => {}} />);

beforeEach(() => void vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('HeroGraph', () => {
  it('has the team on both sides and a line from everyone to everyone', () => {
    show();
    for (const [side, heading] of [['wrote', 'Wrote'], ['about', 'About']]) {
      expect(document.querySelector(`.hero-graph__people--${side} .hero-graph__side`)).toHaveTextContent(heading);
      expect(all(`.hero-graph__people--${side} .hero-graph__person`).map((person) => person.firstChild?.textContent)).toEqual(TEAM);
    }
    expect(all('.hero-graph__lit')).toHaveLength(16);
    expect(new Set(all('.hero-graph__lit').map((line) => line.getAttribute('d'))).size).toBe(16);
    // A self-review has a ring, as in the app.
    expect(all('.hero-graph__ring')).toHaveLength(4);
  });

  it('says who wrote about whom, the contribution and the two answers', () => {
    show();
    expect(lit()).toBe(4);
    expect(Array.from(reviews()[4].children, (part) => part.textContent)).toEqual([
      'Alex Kim about Jordan LeeContribution 40%',
      'Went wellHad the roster API merged by Tuesday, with tests.',
      'To improveWrite the new endpoints down in the README.',
    ]);
    const pairs = reviews().map((review) => review.querySelector('.hero-graph__pair > span')!.textContent);
    expect(pairs).toEqual(
      TEAM.flatMap((writer) => TEAM.map((other) => (writer === other ? `${writer}'s self-review` : `${writer} about ${other}`))),
    );
  });

  it('has short answers, all different, and shares that add up', () => {
    show();
    const answers = reviews().flatMap((review) => Array.from(review.children).slice(1).map((answer) => answer.lastChild!.textContent!));
    expect(answers).toHaveLength(32);
    expect(new Set(answers).size).toBe(32);
    for (const answer of answers) expect(answer.length, answer).toBeLessThanOrEqual(90);
    const shares = reviews().map((review) => Number.parseInt(review.querySelector('.hero-graph__pair > span + span b')!.textContent!));
    for (const writer of [0, 1, 2, 3]) {
      expect(shares.slice(writer * 4, writer * 4 + 4).reduce((sum, share) => sum + share), TEAM[writer]).toBe(100);
    }
  });

  it('draws a line thicker the more of the work it gives', () => {
    show();
    const width = (line: number) => Number(all('.hero-graph__lit')[line].getAttribute('stroke-width'));
    expect(width(4)).toBeGreaterThan(width(7)); // 40% and 25%
    expect(width(7)).toBeGreaterThan(width(5)); // 25% and 15%
  });

  it('lights the line under the pointer, and rests on it while the pointer is on the card', () => {
    show();
    point(13);
    expect(lit()).toBe(13);
    point(2);
    expect(lit()).toBe(2);
    fireEvent.pointerOver(body(), { pointerType: 'mouse' }); // between the lines
    pass(10 * STAYS);
    expect(lit()).toBe(2);
    leave();
    pass(STAYS);
    expect(lit()).not.toBe(2);
  });

  it('keeps a clicked line until another is clicked or the pointer leaves', () => {
    show();
    point(7);
    fireEvent.click(reach(7));
    point(2);
    expect(lit()).toBe(7);
    fireEvent.click(body());
    expect(lit()).toBe(7);
    fireEvent.click(reach(2));
    expect(lit()).toBe(2);
    leave();
    point(9);
    expect(lit()).toBe(9);
  });

  it('keeps a tapped line until another is tapped or something else is touched', () => {
    show();
    tap(11);
    expect(lit()).toBe(11);
    pass(10 * STAYS);
    expect(lit()).toBe(11);
    tap(3);
    expect(lit()).toBe(3);
    pass(10 * STAYS);
    expect(lit()).toBe(3);
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    pass(STAYS);
    expect(lit()).not.toBe(3);
  });

  it('picks another line at random every few seconds, never the same one twice running', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    show();
    pass(STAYS - 1);
    expect(lit()).toBe(4);
    pass(1);
    expect(lit()).toBe(5);
    random.mockReturnValue(0.999);
    pass(STAYS);
    expect(lit()).toBe(4);
    random.mockReturnValue(0.5);
    pass(STAYS);
    expect(lit()).toBe(12);
  });

  it('picks nothing while it is behind or off screen, or its tab is hidden', () => {
    const { rerender } = show(false);
    expect(vi.getTimerCount()).toBe(0);
    rerender(<HeroGraph playing onReady={() => {}} />);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    pass(10 * STAYS);
    expect(lit()).toBe(4);
    rerender(<HeroGraph playing={false} onReady={() => {}} />);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('picks nothing under reduced motion, and still answers', () => {
    stubMedia({ '(prefers-reduced-motion: reduce)': true });
    show();
    expect(vi.getTimerCount()).toBe(0);
    point(6);
    expect(lit()).toBe(6);
  });

  it('says once that it is drawn, takes no focus and leaves no timer', () => {
    const onReady = vi.fn();
    const { container, unmount } = render(<HeroGraph playing onReady={onReady} />);
    expect(onReady).toHaveBeenCalledExactlyOnceWith(true);
    expect(container.querySelector('a, button, input, [tabindex]')).toBeNull();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the graph's stylesheet", () => {
  it('moves only where motion is allowed', () => {
    show();
    for (const selector of ['.hero-graph__review', '.hero-graph__lines .hero-graph__lit', '.hero-graph__person', '.hero-graph__body']) {
      expect(cssRules(selector, 'prefers-reduced-motion: no-preference')[0].getPropertyValue('transition'), selector).toContain('var(--gt-dur-');
      for (const still of cssRules(selector)) expect(still.getPropertyValue('transition'), selector).toBe('');
    }
  });

  it('keeps every review in one place, so the card never changes height', () => {
    show();
    expect(cssRules('.hero-graph__review')[0].getPropertyValue('grid-area')).toBe('1 / 1');
  });

  it('lets only the unseen strokes over the lines take the pointer', () => {
    show();
    expect(cssRules('.hero-graph__lines path')[0].getPropertyValue('pointer-events')).toBe('none');
    expect(cssRules('.hero-graph__lines .hero-graph__reach')[0].getPropertyValue('pointer-events')).toBe('stroke');
    const widths = all('.hero-graph__reach').map((line) => Number(line.getAttribute('stroke-width')));
    expect(widths.slice(0, 16).every((width) => width >= 24)).toBe(true);
    expect(widths.slice(16).every((width) => width < 24)).toBe(true); // on top, to settle an overlap
  });
});
