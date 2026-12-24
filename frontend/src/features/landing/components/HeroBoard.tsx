import { useState } from 'react';
import { Repeat2 } from 'lucide-react';
import './HeroBoard.scss';

interface BoardTask {
  id: string;
  title: string;
  lastMove?: string;
}

interface BoardColumn {
  name: string;
  tone: string;
  /** How many tasks it held before the move, if that is not how many it holds. */
  was?: number;
  tasks: BoardTask[];
}

const COLUMNS: BoardColumn[] = [
  {
    name: 'To do',
    tone: 'todo',
    tasks: [
      { id: 'GT-15', title: 'Invite flow copy' },
      { id: 'GT-16', title: 'Export grades CSV' },
    ],
  },
  { name: 'In progress', tone: 'doing', was: 2, tasks: [{ id: 'GT-9', title: 'Attendance tab' }] },
  {
    name: 'Done',
    tone: 'done',
    was: 3,
    tasks: [
      { id: 'GT-12', title: 'Roster API', lastMove: 'Done · Jordan · just now' },
      { id: 'GT-7', title: 'Login page' },
      { id: 'GT-8', title: 'Team channels' },
      { id: 'GT-10', title: 'Search bar' },
    ],
  },
];

/** Where HeroBoard.scss plays the move. */
const MOVES = '(min-width: 768px) and (prefers-reduced-motion: no-preference)';

/**
 * The hero's picture of a team's scrum board, with sample data. Decoration: hidden from assistive tech, and inert.
 *
 * What is drawn is how the board ends up. On wide screens it first plays the one move that led there
 * (HeroBoard.scss): GT-12 goes from In progress to Done. Its line is the last part to play; after that the
 * marks the move hangs on are gone, so a window that changes size later has nothing to play again. Where the
 * move does not play, they are never there, so a phone that is turned has nothing to play late.
 */
export default function HeroBoard() {
  const [played, setPlayed] = useState(() => globalThis.matchMedia?.(MOVES).matches === false);
  return (
    <div className="hero__board" aria-hidden="true" inert>
      <div className="hero-board__head">
        <span className="hero-board__sprint">Sprint 3</span>
        <span className="hero-board__status">Active</span>
      </div>
      <div className="hero-board__cols">
        {COLUMNS.map(({ name, tone, was, tasks }) => (
          <div key={name} className="hero-board__col">
            <div className={`hero-board__col-head hero-board__col-head--${tone}`}>
              {name}
              <span className="hero-board__count" data-was={played ? undefined : was}>
                <span>{tasks.length}</span>
              </span>
            </div>
            {tasks.map(({ id, title, lastMove }) => (
              <div
                key={id}
                className={[
                  'hero-board__task',
                  lastMove && 'hero-board__task--moved',
                  lastMove && !played && 'hero-board__mover',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <span className="hero-board__key">{id}</span>
                <span className="hero-board__title">{title}</span>
                {lastMove && (
                  <span className="hero-board__move" onAnimationEnd={() => setPlayed(true)}>
                    <Repeat2 size={10} strokeWidth={2.5} />
                    {lastMove}
                  </span>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
