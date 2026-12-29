import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { motionTokens, play } from './motion';

/** The way a card turns: on to a view of its own, or back to the one it came from. */
export type Turn = 'next' | 'back';

export interface TurnFrom {
  /** The view that was left. */
  view: string | undefined;
  /** What had focus as the card last turned on: what a turn back gives it to, if it is still there. */
  opener: Element | null;
}

export interface TurnOptions {
  /** Names the view on show: a new name turns the card. */
  view: string | undefined;
  /** Which way the change to this view goes. Without it the views change at once. */
  turn: Turn | undefined;
  /** The card is open. One that opens on another view than it closed on does not turn. @default true */
  open?: boolean;
  /** What settles: the new view's title and body, read once they are in the page. */
  parts: () => Iterable<Element | null | undefined>;
  /** Gives focus to the new view. Not called when focus was moved out of the card on purpose. */
  focus: (turn: Turn, from: TurnFrom) => void;
}

/**
 * A card that moves on to a view of its own, and back: the new view settles from the right, and from the left on the way
 * back. The card itself stays; pair it with `useGlideHeight` where its height changes. Under reduced motion the view only
 * fades in. The animations run on the elements as they are, so a view kept under another (hidden) keeps its state.
 */
export function useTurn(cardRef: RefObject<HTMLElement | null>, { view, turn, open = true, parts, focus }: TurnOptions): void {
  // Read while rendering the turn, before the button that was pressed is hidden or gone.
  const [now, setNow] = useState<{ view: string | undefined; opener: Element | null }>({ view, opener: null });
  if (view !== now.view) setNow({ view, opener: open && turn === 'next' ? document.activeElement : now.opener });

  const last = useRef({ view, open });
  const moves = useRef<Animation[]>([]);
  /** The turn whose focus is still to move. */
  const turned = useRef<{ turn: Turn; from: TurnFrom } | null>(null);

  const settle = useEffectEvent((way: Turn) => {
    for (const move of moves.current) move.cancel();
    const { on, ms, ease, travel } = motionTokens();
    const x = (way === 'next' ? travel : -travel) * on;
    moves.current = Array.from(parts()).flatMap((el) => {
      const move = el && play(el, [{ offset: 0, opacity: 0, translate: `${x}px 0px` }], { duration: ms.base, easing: ease.settle });
      return move ? [move] : [];
    });
  });

  useLayoutEffect(() => {
    const was = last.current;
    last.current = { view, open };
    if (was.view === view || !was.open || !open || !turn) return;
    turned.current = { turn, from: { view: was.view, opener: now.opener } };
    settle(turn);
  }, [view, open, turn, now.opener]);

  const moveFocus = useEffectEvent((way: Turn, from: TurnFrom) => {
    const active = document.activeElement;
    if (active && active !== document.body && !cardRef.current?.contains(active)) return;
    focus(way, from);
  });

  useEffect(() => {
    const due = turned.current;
    turned.current = null;
    if (!due) return undefined;
    // Once the key that turned the card has run its course: at once, a field of the new view would take the same Enter.
    const timer = window.setTimeout(() => moveFocus(due.turn, due.from), 0);
    return () => window.clearTimeout(timer);
  }, [view, open]);
}
