import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import HeroGraph from '../components/HeroGraph';
import HeroStack from '../components/HeroStack';
import { endIdle, stubIdle } from './stubIdle';
import { stubMedia } from './stubMedia';
import { arrive, stubObserver } from './stubObserver';

/** The animations the stack has started, each with the card it moves. */
let moves: { card: Element; frames: Keyframe[]; ms: number; playState: string; cancel: () => void }[] = [];
const animated = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');

beforeEach(() => {
  expect(HeroGraph).toBeDefined(); // imported here, so the stack's own import is answered at once
  moves = [];
  stubObserver();
  stubIdle();
  Element.prototype.animate = function animate(this: Element, frames, ms) {
    const move = { card: this, frames: frames as Keyframe[], ms: ms as number, playState: 'finished', cancel: vi.fn() };
    moves.push(move);
    return move as unknown as Animation;
  };
});

afterEach(() => {
  if (animated) Object.defineProperty(Element.prototype, 'animate', animated);
  else delete (Element.prototype as Partial<Element>).animate;
  endIdle();
});

const SHOW_GRAPH = 'Show the TSR graph';
const SHOW_BOARD = 'Show the board';
const swapButton = () => screen.getByRole('button');
const isBehind = (card: 'board' | 'graph') => document.querySelector(`.hero-stack__card--${card}`)!.classList.contains('is-behind');
const front = () => {
  expect(isBehind('board')).toBe(!isBehind('graph'));
  return isBehind('board') ? 'graph' : 'board';
};
const marks = () => Array.from(document.querySelectorAll('.hero-stack__marks i'), (mark) => mark.classList.contains('is-front'));

/** The stack once its graph has come. */
async function show(props: Partial<Parameters<typeof HeroStack>[0]> = {}) {
  const view = render(<HeroStack held={false} past={false} {...props} />);
  await screen.findByRole('button');
  return view;
}

describe('HeroStack', () => {
  it('shows both cards from the first render, the board in front, and no button before there is something to show', async () => {
    render(<HeroStack held={false} past={false} />);
    expect(front()).toBe('board');
    expect(document.querySelector('.hero-graph')).toHaveTextContent('TSR 4 · Anylog');
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.querySelector('.hero-graph__body')).toBeNull();
    expect(await screen.findByRole('button', { name: SHOW_GRAPH })).toBeInTheDocument();
    expect(document.querySelector('.hero-graph__body')).not.toBeNull();
  });

  it('is decoration, but for the button', async () => {
    const { container } = await show();
    for (const card of ['.hero__board', '.hero-graph', '.hero-stack__marks']) {
      expect(container.querySelector(card), card).toHaveAttribute('aria-hidden', 'true');
    }
    expect(container.querySelectorAll('a, button:not([tabindex="-1"]), input')).toHaveLength(1);
  });

  it('swaps on a press of the marks too, which no keyboard reaches', async () => {
    const { container } = await show();
    const tap = container.querySelector('.hero-stack__marks')!;
    expect(tap).toHaveAttribute('tabindex', '-1');
    fireEvent.click(tap);
    expect(front()).toBe('graph');
    fireEvent.click(tap);
    expect(front()).toBe('board');
  });

  it('brings the card behind to the front, and says which one that is', async () => {
    await show();
    expect(marks()).toEqual([true, false]);
    fireEvent.click(swapButton());
    expect(front()).toBe('graph');
    expect(swapButton()).toHaveAccessibleName(SHOW_BOARD);
    expect(marks()).toEqual([false, true]);
    fireEvent.click(swapButton());
    expect(front()).toBe('board');
    expect(swapButton()).toHaveAccessibleName(SHOW_GRAPH);
    expect(marks()).toEqual([true, false]);
  });

  it('has no marks where scrolling swaps the cards', async () => {
    await show({ held: true });
    expect(marks()).toEqual([]);
    expect(swapButton()).toHaveAccessibleName(SHOW_GRAPH);
  });

  it('follows the scrolling, and a click only until the next crossing', async () => {
    const { rerender } = await show({ held: true });
    const cross = (past: boolean) => rerender(<HeroStack held past={past} />);
    cross(true);
    expect(front()).toBe('graph');
    fireEvent.click(swapButton());
    expect(front()).toBe('board');
    cross(true); // still past it
    expect(front()).toBe('board');
    cross(false);
    expect(front()).toBe('board');
    cross(true);
    expect(front()).toBe('graph');
  });

  it('keeps the board in front until the graph has come, however far the reader is', async () => {
    render(<HeroStack held past />);
    expect(front()).toBe('board');
    await screen.findByRole('button', { name: SHOW_BOARD });
    expect(front()).toBe('graph');
  });

  it('plays the same swap either way: the front card out and under, the other straight to the front', async () => {
    await show();
    act(() => arrive('.hero-stack', true));
    expect(moves).toHaveLength(0);
    const played = () => moves.map(({ card, ms, frames }) => [card.classList[1].split('--')[1], ms, Object.keys(frames[0])[0]]);
    fireEvent.click(swapButton());
    expect(played()).toEqual([
      ['board', 800, 'transform'],
      ['board', 800, 'opacity'],
      ['graph', 800, 'transform'],
      ['board', 800, 'zIndex'],
    ]);
    const first = moves.splice(0);
    fireEvent.click(swapButton());
    for (const { cancel } of first) expect(cancel).toHaveBeenCalledOnce();
    expect(played()).toEqual([
      ['graph', 800, 'transform'],
      ['graph', 800, 'opacity'],
      ['board', 800, 'transform'],
      ['board', 800, 'zIndex'],
    ]);
    expect(moves[3].frames.map(({ zIndex }) => zIndex)).toEqual([0, 0, 4, 4]);
  });

  it('turns the cards over only while the one that leaves cannot be seen', async () => {
    await show();
    act(() => arrive('.hero-stack', true));
    fireEvent.click(swapButton());
    const [away, fade, forward, under] = moves.map(({ frames }) => frames);
    expect(away.map(({ transform }) => transform)).toEqual(['none', 'var(--aside)', 'var(--behind)']);
    expect(forward.map(({ transform, opacity }) => [transform, opacity])).toEqual([
      ['var(--behind)', 1],
      ['none', 1],
    ]);
    expect(under.map(({ zIndex }) => zIndex)).toEqual([4, 4, 0, 0]);
    const turn = under[1].offset;
    expect(under[2].offset).toBe(turn);
    expect(away[1].offset).toBe(turn);
    expect(fade.find(({ offset }) => offset === turn)?.opacity).toBe(0);
    expect([fade[0].opacity, fade.at(-1)?.opacity]).toEqual([1, 1]);
  });

  it('starts a swap that interrupts another from where the cards are', async () => {
    await show();
    act(() => arrive('.hero-stack', true));
    fireEvent.click(swapButton());
    for (const move of moves) move.playState = 'running';
    moves.length = 0;
    const computed = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
      const style = computed(element);
      if (!element.matches('.hero-stack__card')) return style;
      const board = element.matches('.hero-stack__card--board');
      return { transform: board ? 'matrix(1, 0, 0, 1, 90, 0)' : 'matrix(1, 0, 0, 1, 9, -9)', opacity: board ? '0.6' : '1', zIndex: '4' } as CSSStyleDeclaration;
    });
    fireEvent.click(swapButton());
    const [away, fade, forward, under] = moves.map(({ frames }) => frames);
    expect(away[0].transform).toBe('matrix(1, 0, 0, 1, 9, -9)');
    expect(fade[0].opacity).toBe('1');
    expect([forward[0].transform, forward[0].opacity]).toEqual(['matrix(1, 0, 0, 1, 90, 0)', '0.6']);
    // The board was still on top, and stays there.
    expect(under.map(({ zIndex }) => zIndex)).toEqual([4, 4, 4, 4]);
    vi.restoreAllMocks();
  });

  it('is there at once where nobody sees it swap', async () => {
    await show();
    fireEvent.click(swapButton()); // not on screen
    expect(front()).toBe('graph');
    expect(moves).toHaveLength(0);
  });

  it('is there at once under reduced motion', async () => {
    stubMedia({ '(prefers-reduced-motion: reduce)': true });
    await show();
    act(() => arrive('.hero-stack', true));
    fireEvent.click(swapButton());
    expect(front()).toBe('graph');
    expect(moves).toHaveLength(0);
  });

  it('floats while it is on screen, each card in its own time, and only where motion is allowed', async () => {
    const { container } = await show();
    const stack = container.querySelector('.hero-stack')!;
    expect(stack).not.toHaveClass('is-on-screen');
    act(() => arrive('.hero-stack', true));
    expect(stack).toHaveClass('is-on-screen');
    act(() => arrive('.hero-stack', false));
    expect(stack).not.toHaveClass('is-on-screen');

    const allowed = 'prefers-reduced-motion: no-preference';
    const [float] = cssRules('.hero-stack__card > *', allowed);
    expect(float.getPropertyValue('animation-name')).toBe('hero-stack-float');
    expect(float.getPropertyValue('animation-duration')).toBe('7s');
    expect(float.getPropertyValue('animation-play-state')).toBe('paused');
    expect(cssRules('.hero-stack__card--graph > *', allowed)[0].getPropertyValue('animation-duration')).toBe('9s');
    expect(cssRules('.hero-stack.is-on-screen .hero-stack__card > *', allowed)[0].getPropertyValue('animation-play-state')).toBe('running');
    expect(cssRules('.hero-stack__card > *')).toHaveLength(0);
  });
});
