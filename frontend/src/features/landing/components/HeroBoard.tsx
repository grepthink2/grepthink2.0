import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Repeat2 } from 'lucide-react';
import { useMediaQuery } from '../scroll/useMediaQuery';
import StagePr from './scenes/StagePr';
import './arrival.scss';
import './HeroBoard.scss';

const COLUMNS = [
  { name: 'To do', tone: 'todo' },
  { name: 'In progress', tone: 'doing' },
  { name: 'In review', tone: 'review' },
  { name: 'Done', tone: 'done' },
];

interface BoardTask {
  id: string;
  title: string;
  points: number;
  /** The assignee's initials and their avatar's colour. */
  who: [initials: string, tone: string];
  pr?: string;
}

const TASKS: BoardTask[] = [
  { id: 'GT-15', title: 'Invite flow copy', points: 2, who: ['SR', 'green'] },
  { id: 'GT-16', title: 'Export grades CSV', points: 5, who: ['PS', 'purple'] },
  { id: 'GT-12', title: 'Roster API', points: 3, who: ['JL', 'blue'], pr: '#41' },
  { id: 'GT-9', title: 'Attendance tab', points: 3, who: ['AK', 'amber'], pr: '#38' },
  { id: 'GT-7', title: 'Login page', points: 2, who: ['AK', 'amber'] },
  { id: 'GT-8', title: 'Team channels', points: 3, who: ['PS', 'purple'] },
  { id: 'GT-10', title: 'Search bar', points: 1, who: ['SR', 'green'] },
];

interface Step {
  /** How long it is shown, in ms, the time its own motion takes included. */
  lasts: number;
  /** The tasks of each column, top to bottom. */
  board: string[][];
  /** The task that moves as the step begins. */
  moves?: string;
  /** The pull requests that are no longer open. */
  prs?: Record<string, 'failed' | 'merged'>;
  /** The line under a task. */
  notes?: Record<string, string>;
}

const TODO = ['GT-15', 'GT-16'];
const DONE = ['GT-7', 'GT-8', 'GT-10'];
const FAILED: Pick<Step, 'prs' | 'notes'> = { prs: { 'GT-9': 'failed' }, notes: { 'GT-9': 'Conflicts with main' } };
const MERGED: typeof FAILED = { prs: { ...FAILED.prs, 'GT-12': 'merged' }, notes: FAILED.notes };

const START: Step = { lasts: 1800, board: [TODO, ['GT-12'], ['GT-9'], DONE] };
const END: Step = {
  lasts: 2600,
  board: [TODO, ['GT-9'], [], ['GT-12', ...DONE]],
  moves: 'GT-12',
  prs: MERGED.prs,
  notes: { ...FAILED.notes, 'GT-12': 'Done · Jordan · just now' },
};

/** One loop, twelve seconds. In the last step the start fades in over the end, which then leaves. */
const STEPS: Step[] = [
  START,
  { lasts: 2000, board: [TODO, [], ['GT-12', 'GT-9'], DONE], moves: 'GT-12' },
  { lasts: 2200, board: [TODO, [], ['GT-12', 'GT-9'], DONE], ...FAILED },
  { lasts: 2000, board: [TODO, ['GT-9'], ['GT-12'], DONE], moves: 'GT-9', ...FAILED },
  { lasts: 900, board: [TODO, ['GT-9'], ['GT-12'], DONE], ...MERGED },
  END,
  { ...START, lasts: 500 },
];

/** How many steps have gone by while the board was playing, on screen, in a visible tab. Null where nothing plays. */
function useTurn(ref: RefObject<HTMLElement | null>, playing: boolean): number | null {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const still = reduced || !globalThis.IntersectionObserver;
  const [onScreen, setOnScreen] = useState(false);
  const [tabShown, setTabShown] = useState(() => !document.hidden);
  const [turn, setTurn] = useState(0);
  const plays = !still && playing && onScreen && tabShown;

  useEffect(() => {
    if (still || !ref.current) return;
    const observer = new IntersectionObserver((entries) => setOnScreen(entries[entries.length - 1].isIntersecting));
    observer.observe(ref.current);
    const onVisibility = () => setTabShown(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ref, still]);

  useEffect(() => {
    if (!plays) return;
    const timer = setTimeout(() => setTurn(turn + 1), STEPS[turn % STEPS.length].lasts);
    return () => clearTimeout(timer);
  }, [plays, turn]);

  return still ? null : turn;
}

/** Every task in its place for one step: its column, and what stands above it. HeroBoard.scss has the sizes. */
function Tasks({ step, before, leaving }: { step: Step; before?: Step; leaving?: boolean }) {
  return (
    <div className={`hero-board__tasks${leaving ? ' is-leaving' : ''}`}>
      {TASKS.map(({ id, title, points, who: [initials, tone], pr }) => {
        const column = step.board.findIndex((ids) => ids.includes(id));
        const above = step.board[column].slice(0, step.board[column].indexOf(id));
        const tall = above.filter((other) => TASKS.some((task) => task.id === other && task.pr)).length;
        const state = step.prs?.[id] ?? 'open';
        const was = before?.prs?.[id] ?? 'open';
        const note = step.notes?.[id];
        const place = {
          '--col': column,
          '--tall': tall,
          '--short': above.length - tall,
          '--notes': above.filter((other) => step.notes?.[other]).length,
        } as CSSProperties;
        const classes = [
          'hero-board__task',
          column === 0 && 'hero-board__task--todo',
          pr && `hero-board__task--pr is-${state}`,
          step.moves === id && 'is-moving',
        ];
        return (
          <div key={id} className={classes.filter(Boolean).join(' ')} style={place}>
            <div className="hero-board__card">
              {note && (
                <span className="hero-board__note">
                  {state === 'merged' && <Repeat2 size={9} strokeWidth={2.5} />}
                  {note}
                </span>
              )}
              <div className="hero-board__face">
                <span className="hero-board__key">
                  {id}
                  <b>{points}</b>
                  <i className={`stage-avatar stage-avatar--${tone}`}>{initials}</i>
                </span>
                <span className="hero-board__title">{title}</span>
                {pr && (
                  <span className="hero-board__pr">
                    {before && was !== state && (
                      <span className="hero-board__pr-was">
                        <StagePr label={pr} state={was} />
                      </span>
                    )}
                    <StagePr key={state} label={pr} state={state} />
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface HeroBoardProps {
  /** The loop runs. False holds it at the step it is on: the card is behind another. @default true */
  playing?: boolean;
}

/**
 * The hero's picture of a team's scrum board, with sample data. Decoration: hidden from assistive tech, and inert.
 *
 * It plays one loop over and over while it is on screen: a task goes to review, a check fails on another and sends
 * it back, and the first is merged and done. The steps are above; how each one moves is in HeroBoard.scss. Under
 * reduced motion it is drawn as the loop ends up, and nothing moves.
 */
export default function HeroBoard({ playing = true }: HeroBoardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const turn = useTurn(ref, playing);
  const step = turn === null ? END : STEPS[turn % STEPS.length];
  const before = turn ? STEPS[(turn - 1) % STEPS.length] : undefined;
  const restarting = step === STEPS[STEPS.length - 1];
  // The start that fades in belongs to the next loop already, so its tasks stay the same elements in it.
  const loop = Math.floor(((turn ?? 0) + 1) / STEPS.length);
  return (
    <div ref={ref} className="hero__board arrives-last" aria-hidden="true" inert>
      <div className="hero-board__head">
        <span className="hero-board__sprint">Sprint 3</span>
        <span className="hero-board__dates">Jan 12 – Jan 25</span>
        <span className="hero-board__status">Active</span>
      </div>
      <div className="hero-board__cols">
        {COLUMNS.map(({ name, tone }, column) => {
          const count = step.board[column].length;
          const was = before?.board[column].length;
          return (
            <div key={name} className={`hero-board__col hero-board__col--${tone}`}>
              {name}
              <span key={count} className="hero-board__count" data-was={was === count ? undefined : was}>
                <span>{count}</span>
              </span>
            </div>
          );
        })}
        {restarting && <Tasks key={loop - 1} step={END} leaving />}
        <Tasks key={loop} step={step} before={restarting ? undefined : before} />
      </div>
    </div>
  );
}
