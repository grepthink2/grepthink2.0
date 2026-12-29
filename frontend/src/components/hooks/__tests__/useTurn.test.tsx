import { useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import { useTurn, type Turn } from '../useTurn';

const VIEWS = ['list', 'form', 'dates'];

/** A card that keeps every view in the page and hides those not on show, so what turned it can be read. */
function Card({ view = 'list', turn, open = true }: { view?: string; turn?: Turn; open?: boolean }) {
  const card = useRef<HTMLDivElement>(null);
  useTurn(card, {
    view,
    turn,
    open,
    parts: () => [card.current, null],
    focus: (way, { view: from, opener }) => {
      if (way === 'back' && opener instanceof HTMLElement) opener.focus();
      else screen.getByRole('button', { name: `in ${view}, from ${from}` }).focus();
    },
  });
  return (
    <>
      <div ref={card} data-testid="card">
        <button type="button">opener</button>
        {VIEWS.flatMap((from) => VIEWS.map((to) => <button key={from + to} type="button" hidden={to !== view}>{`in ${to}, from ${from}`}</button>))}
      </div>
      <button type="button">outside</button>
    </>
  );
}

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  motion = stubMotion();
});
afterEach(() => motion.restore());

const from = () => motion.played.map(({ frames }) => frames[0].translate);
/** The key that turned the card runs its course before focus moves. */
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 0); }));
const opener = () => screen.getByRole('button', { name: 'opener' });

describe('useTurn', () => {
  it('settles the new view from the right on the way there and from the left on the way back, once each', () => {
    const { rerender } = render(<Card />);
    rerender(<Card view="form" turn="next" />);
    rerender(<Card view="form" turn="next" />);
    expect(from()).toEqual(['8px 0px']);
    expect(motion.played[0].el).toBe(screen.getByTestId('card'));
    expect(motion.played[0].frames).toEqual([{ offset: 0, opacity: 0, translate: '8px 0px' }]);
    expect(motion.played[0].timing).toEqual({ duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    rerender(<Card view="list" turn="back" />);
    expect(from()).toEqual(['8px 0px', '-8px 0px']);
  });

  it('only fades under reduced motion', () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    const { rerender } = render(<Card />);
    rerender(<Card view="form" turn="next" />);
    expect(motion.played[0].frames).toEqual([{ offset: 0, opacity: 0, translate: '0px 0px' }]);
    expect(motion.played[0].timing.duration).toBe(240);
  });

  it('plays nothing without a turn, on the first render, or as the card opens on another view', async () => {
    const { rerender } = render(<Card view="form" turn="next" />);
    rerender(<Card view="dates" />);
    rerender(<Card view="dates" open={false} />);
    rerender(<Card view="list" turn="back" />);
    await settle();
    expect(motion.played).toEqual([]);
    expect(document.body).toHaveFocus();
  });

  it('moves focus into the view once the key is over, and back to what turned the card', async () => {
    const { rerender } = render(<Card />);
    opener().focus();
    fireEvent.keyDown(opener(), { key: 'Enter' });
    rerender(<Card view="form" turn="next" />);
    expect(opener()).toHaveFocus();
    await settle();
    expect(screen.getByRole('button', { name: 'in form, from list' })).toHaveFocus();
    rerender(<Card view="list" turn="back" />);
    await settle();
    expect(opener()).toHaveFocus();
  });

  it('goes back to the button a click turned it with, which Safari does not focus', async () => {
    const { rerender } = render(<Card />);
    fireEvent.click(opener());
    expect(document.body).toHaveFocus();
    rerender(<Card view="form" turn="next" />);
    await settle();
    rerender(<Card view="list" turn="back" />);
    await settle();
    expect(opener()).toHaveFocus();
  });

  it('keeps the key that turned the card, still held down, from the new view', async () => {
    const onKeyDown = vi.fn();
    const card = (props: { view?: string; turn?: Turn }) => <div onKeyDown={(e) => onKeyDown(e.repeat)}><Card {...props} /></div>;
    const { rerender } = render(card({}));
    opener().focus();
    fireEvent.keyDown(opener(), { key: 'Enter' });
    rerender(card({ view: 'form', turn: 'next' }));
    await settle();
    onKeyDown.mockClear();
    const field = () => document.activeElement!;
    expect(fireEvent.keyDown(field(), { key: 'Enter', repeat: true })).toBe(false);
    expect(onKeyDown).not.toHaveBeenCalled();
    // Let go and pressed again, it is the view's, and so is a key held there.
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(fireEvent.keyDown(field(), { key: 'Enter', repeat: true })).toBe(true);
    expect(onKeyDown.mock.calls).toEqual([[false], [true]]);
  });

  it('leaves focus that was moved out of the card where it is', async () => {
    const { rerender } = render(<Card />);
    screen.getByRole('button', { name: 'outside' }).focus();
    rerender(<Card view="form" turn="next" />);
    await settle();
    expect(screen.getByRole('button', { name: 'outside' })).toHaveFocus();
  });
});
