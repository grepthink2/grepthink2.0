import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { ErrorBoundary } from '@components/ErrorBoundary/ErrorBoundary';
import { mediaMatches } from '../scroll/useMediaQuery';
import HeroBoard from './HeroBoard';
import './arrival.scss';
import './HeroStack.scss';

// A chunk of its own, asked for once the hero has been drawn. Until it comes its card is there with its title.
const HeroGraph = lazy(() => import('./HeroGraph'));

type Card = 'board' | 'graph';

/** The swap's length, in ms: twice --gt-dur-slow, as the board's own moves take. */
const SWAP_MS = 800;
/** When the card that leaves is furthest out, and goes under the other. */
const TURN = 0.45;
// The grammar's glide, without its long tail where a card turns round.
const OUT = 'cubic-bezier(.4, 0, .5, 1)';
const BACK = 'cubic-bezier(.4, 0, .2, 1)';

/** From the board in front to the graph in front. The poses are the stack's own (HeroStack.scss). */
const SWAP: [card: Card, frames: Keyframe[]][] = [
  [
    'board',
    [
      { transform: 'none', easing: OUT },
      { transform: 'var(--aside)', offset: TURN, easing: BACK },
      { transform: 'var(--behind)' },
    ],
  ],
  ['board', [{ zIndex: 4 }, { zIndex: 4, offset: TURN }, { zIndex: 0, offset: TURN }, { zIndex: 0 }]],
  [
    'graph',
    [
      { transform: 'var(--behind)', easing: OUT },
      { transform: 'var(--between)', offset: TURN, easing: BACK },
      { transform: 'none' },
    ],
  ],
];

/**
 * Plays the swap when the front card changes: forward when the graph comes to the front, and the same backward when
 * the board does, from wherever the cards are. The stylesheet already has both cards in their new places, so what
 * is not played (out of sight, under reduced motion) is there at once.
 */
function useSwap(stack: RefObject<HTMLElement | null>, front: Card, onScreen: boolean) {
  const last = useRef(front);
  const moves = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    if (last.current === front) return;
    last.current = front;
    if (!onScreen || mediaMatches('(prefers-reduced-motion: reduce)')) {
      for (const move of moves.current) move.cancel();
      return;
    }
    if (!moves.current.length) {
      moves.current = SWAP.flatMap(([card, frames]) => {
        const element = stack.current?.querySelector(`.hero-stack__card--${card}`);
        return element?.animate?.(frames, SWAP_MS) ?? [];
      });
    }
    for (const move of moves.current) {
      move.playbackRate = front === 'graph' ? 1 : -1;
      move.play();
    }
  }, [stack, front, onScreen]);
}

/** Whether an element is on screen now. Never, where nothing can say so. */
function useOnScreen(ref: RefObject<HTMLElement | null>): boolean {
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    if (!ref.current || !globalThis.IntersectionObserver) return;
    const observer = new IntersectionObserver((entries) => setOnScreen(entries[entries.length - 1].isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return onScreen;
}

/** False until the page has nothing more pressing to do. */
function useIdle(): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const done = () => setIdle(true);
    if (!globalThis.requestIdleCallback) {
      const timer = setTimeout(done, 300);
      return () => clearTimeout(timer);
    }
    const asked = requestIdleCallback(done, { timeout: 2000 });
    return () => cancelIdleCallback(asked);
  }, []);
  return idle;
}

interface HeroStackProps {
  /** The hero holds in place, so the reader's scrolling swaps the cards. Otherwise two marks say which is in front. */
  held: boolean;
  /** The reader is past the half of the hold. */
  past: boolean;
}

/**
 * The hero's two cards, one in front and the other showing behind it: a team's board, and a TSR as a graph. The
 * cards are decoration. Scrolling past the half of the hold brings the graph to the front, and back again the
 * board; the card behind is a button that does the same, and stands until the reader next crosses the half.
 */
export default function HeroStack({ held, past }: HeroStackProps) {
  const stack = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(stack);
  const idle = useIdle();
  const [ready, setReady] = useState(false);
  const [wanted, setWanted] = useState<Card>(past ? 'graph' : 'board');
  const [crossed, setCrossed] = useState(past);
  if (past !== crossed) {
    setCrossed(past);
    setWanted(past ? 'graph' : 'board');
  }
  // Nothing comes to the front before there is something on it.
  const front = ready ? wanted : 'board';
  useSwap(stack, front, onScreen);

  const place = (card: Card) => `hero-stack__card hero-stack__card--${card}${card === front ? '' : ' is-behind'}`;
  return (
    <div ref={stack} className={onScreen ? 'hero-stack is-on-screen' : 'hero-stack'}>
      <div className={place('board')}>
        <HeroBoard playing={front === 'board'} />
      </div>
      <div className={place('graph')}>
        <div className="hero-graph arrives-last" style={{ '--reveal-step': 1 } as CSSProperties} aria-hidden="true">
          <p className="hero-graph__title">TSR 4 · Anylog</p>
          {idle && (
            <ErrorBoundary fallback={null}>
              <Suspense fallback={null}>
                <HeroGraph playing={onScreen && front === 'graph'} onReady={setReady} />
              </Suspense>
            </ErrorBoundary>
          )}
        </div>
      </div>
      {ready && (
        <button
          type="button"
          className="hero-stack__swap"
          aria-label={front === 'board' ? 'Show the TSR graph' : 'Show the board'}
          onClick={() => setWanted(front === 'board' ? 'graph' : 'board')}
        />
      )}
      {/* For a finger, which finds the marks sooner than the edge of the card behind. The button above is the control. */}
      {!held && (
        <button
          type="button"
          className="hero-stack__marks"
          aria-hidden="true"
          tabIndex={-1}
          disabled={!ready}
          // A press never leaves the focus on what assistive technology cannot see.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setWanted(front === 'board' ? 'graph' : 'board')}
        >
          <i className={front === 'board' ? 'is-front' : undefined} />
          <i className={front === 'graph' ? 'is-front' : undefined} />
        </button>
      )}
    </div>
  );
}
