import { Repeat2 } from 'lucide-react';
import './HeroBoard.scss';

interface BoardTask {
  id: string;
  title: string;
  lastMove?: string;
}

const COLUMNS: Array<{ name: string; tone: string; tasks: BoardTask[] }> = [
  {
    name: 'To do',
    tone: 'todo',
    tasks: [
      { id: 'GT-15', title: 'Invite flow copy' },
      { id: 'GT-16', title: 'Export grades CSV' },
    ],
  },
  { name: 'In progress', tone: 'doing', tasks: [{ id: 'GT-9', title: 'Attendance tab' }] },
  {
    name: 'Done',
    tone: 'done',
    tasks: [
      { id: 'GT-12', title: 'Roster API', lastMove: 'Done · Jordan · just now' },
      { id: 'GT-7', title: 'Login page' },
      { id: 'GT-8', title: 'Team channels' },
      { id: 'GT-10', title: 'Search bar' },
    ],
  },
];

/** The hero's picture of a team's scrum board, with sample data. Decoration: hidden from assistive tech, and inert. */
export default function HeroBoard() {
  return (
    <div className="hero__board" aria-hidden="true" inert>
      <div className="hero-board__head">
        <span className="hero-board__sprint">Sprint 3</span>
        <span className="hero-board__left">4 days left</span>
      </div>
      <div className="hero-board__cols">
        {COLUMNS.map(({ name, tone, tasks }) => (
          <div key={name} className="hero-board__col">
            <div className={`hero-board__col-head hero-board__col-head--${tone}`}>
              {name}
              <span className="hero-board__count">{tasks.length}</span>
            </div>
            {tasks.map(({ id, title, lastMove }) => (
              <div key={id} className={`hero-board__task${lastMove ? ' hero-board__task--moved' : ''}`}>
                <span className="hero-board__key">{id}</span>
                <span className="hero-board__title">{title}</span>
                {lastMove && (
                  <span className="hero-board__move">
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
