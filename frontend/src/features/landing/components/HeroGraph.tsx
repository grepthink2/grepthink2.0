import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { useMediaQuery } from '../scroll/useMediaQuery';
import './HeroGraph.scss';

/** The team, in the order of the rows, with the initials and avatar colours the board gives them. */
const PEOPLE = [
  { name: 'Jordan Lee', initials: 'JL', tone: 'blue' },
  { name: 'Alex Kim', initials: 'AK', tone: 'amber' },
  { name: 'Sam Rivera', initials: 'SR', tone: 'green' },
  { name: 'Priya Shah', initials: 'PS', tone: 'purple' },
];

type Answers = [contribution: number, wentWell: string, toImprove: string];

/** What each of them wrote about each, themselves included. A writer's four contributions add up to 100. */
const WRITTEN: Answers[][] = [
  [
    [30, 'Merged the roster API by Tuesday, with tests.', "I'll open pull requests as drafts, a day sooner."],
    [20, 'Built the attendance tab with clear empty states.', 'Rebase on main before review: #38 had conflicts.'],
    [20, 'Search bar shipped with tests for empty results.', 'Split the invite flow copy into two smaller tasks.'],
    [30, 'Team channels worked the first time we tried them.', 'Add points to the CSV export before we start it.'],
  ],
  [
    [40, 'Had the roster API merged by Tuesday, with tests.', 'Write the new endpoints down in the README.'],
    [15, 'Finished the login page and its error messages.', 'Ask for help sooner with merge conflicts.'],
    [20, 'Reviewed my login page the same day.', 'Note the screen size when you file a layout bug.'],
    [25, 'Wrote up a CSV format we all agreed on.', 'Say in the task which columns the export needs.'],
  ],
  [
    [30, 'Paired on the search query and halved its load time.', 'Leave a comment when you rename a field.'],
    [20, 'The attendance tab saves without a page reload.', 'Ask for review sooner: #38 sat for three days.'],
    [25, 'Wrote the search bar and its keyboard shortcuts.', "I'll move tasks on the board the day I start them."],
    [25, 'Caught a login bug in review, before the demo.', 'Post the sample CSV where we can all find it.'],
  ],
  [
    [30, "The roster API's errors say what to fix.", 'Share the test data you use, so we can run it too.'],
    [15, 'Took the login page from sketch to done in a week.', 'Break the attendance tab into tasks we can share.'],
    [25, 'The draft invite flow reads well on a phone.', 'Add a test for a search with two matching names.'],
    [30, 'Finished team channels and wrote up the CSV format.', "I'll estimate the CSV export in smaller pieces."],
  ],
];

/** A row's height in the drawing's own units, which are stretched to whatever room the lines have. */
const ROW = 100;
/** Between two lines where they meet a person, in the same units. */
const SPREAD = 16;

const heightAt = (person: number, other: number) => ROW * (person + 0.5) + (other - (PEOPLE.length - 1) / 2) * SPREAD;

interface Line {
  from: number;
  about: number;
  answers: Answers;
  path: string;
  /** Thicker for more than an equal share of the work, as in the app's own graph. In px. */
  width: number;
}

const LINES: Line[] = WRITTEN.flatMap((row, from) =>
  row.map((answers, about) => {
    const [y1, y2] = [heightAt(from, about), heightAt(about, from)];
    return {
      from,
      about,
      answers,
      path: `M0 ${y1}C37.5 ${y1} 62.5 ${y2} 100 ${y2}`,
      width: 3 * ((answers[0] * PEOPLE.length) / 100) ** 1.25,
    };
  }),
);

/** Alex about Jordan: the thickest line. */
const FIRST = 4;

/** How long a line picked at random stays, in ms: time to read two short answers. */
const STAYS = 4500;

/**
 * How wide the unseen strokes that take the pointer are, in px. The wide ones make a line easy to hit, and the thin
 * ones, over all of them, settle which line it is where the wide ones overlap.
 */
const REACHES = [26, 9];

const lineUnder = (target: EventTarget): number | null => {
  const line = (target as Element).closest('[data-line]')?.getAttribute('data-line');
  return line ? Number(line) : null;
};

interface HeroGraphProps {
  /** The card is in front and on screen, so lines may be picked at random. */
  playing: boolean;
  /** Called with true once the graph is drawn. */
  onReady: (ready: true) => void;
}

/**
 * A team's TSR as the app's Graph view draws it, with sample data: a line from each writer to each person written
 * about. One line is always lit, and the panel says what is written on it: the one under the pointer; or the one
 * last clicked or tapped, until the reader leaves the card; or, with no pointer there, one picked at random every
 * few seconds. Decoration: its card is hidden from assistive tech, and nothing here takes the focus.
 */
export default function HeroGraph({ playing, onReady }: HeroGraphProps) {
  const body = useRef<HTMLDivElement>(null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [lit, setLit] = useState(FIRST);
  /** A mouse is on the card. A finger never is: it leaves as it taps. */
  const [pointed, setPointed] = useState(false);
  const [kept, setKept] = useState(false);
  const picks = playing && !reduced && !pointed && !kept;

  useEffect(() => onReady(true), [onReady]);

  useEffect(() => {
    if (!picks) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      const step = 1 + Math.floor(Math.random() * (LINES.length - 1));
      setLit((line) => (line + step) % LINES.length);
    }, STAYS);
    return () => clearInterval(timer);
  }, [picks]);

  // After a tap, the reader leaves the card by touching something else.
  useEffect(() => {
    if (!kept) return;
    const onDown = (event: Event) => {
      if (!body.current?.contains(event.target as Node)) setKept(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [kept]);

  const onOver = ({ pointerType, target }: PointerEvent) => {
    if (pointerType === 'touch') return;
    setPointed(true);
    const line = lineUnder(target);
    if (line !== null && !kept) setLit(line);
  };
  const onLeave = ({ pointerType }: PointerEvent) => {
    if (pointerType === 'touch') return;
    setPointed(false);
    setKept(false);
  };
  const onClick = ({ target }: MouseEvent) => {
    const line = lineUnder(target);
    if (line === null) return;
    setLit(line);
    setKept(true);
  };

  const { from, about } = LINES[lit];

  return (
    <div ref={body} className="hero-graph__body" onPointerOver={onOver} onPointerLeave={onLeave} onClick={onClick}>
      <div className="hero-graph__picture">
        <People side="Wrote" lit={from} />
        <div className="hero-graph__lines">
          <svg viewBox={`0 0 100 ${ROW * PEOPLE.length}`} preserveAspectRatio="none">
            {LINES.map(({ path, width }) => (
              <path key={path} d={path} strokeWidth={width} />
            ))}
            {LINES.map(({ path, width }, line) => (
              <path
                key={path}
                className={line === lit ? 'hero-graph__lit is-lit' : 'hero-graph__lit'}
                d={path}
                strokeWidth={width + 1}
              />
            ))}
            {/* A self-review has a ring near its writer: dots, since a circle would be stretched. */}
            {LINES.filter(({ from, about }) => from === about).map(({ from }) => (
              <g key={from} className="hero-graph__ring">
                <path d={`M5 ${heightAt(from, from)}h.01`} />
                <path d={`M5 ${heightAt(from, from)}h.01`} />
              </g>
            ))}
            {REACHES.map((reach) =>
              LINES.map(({ path }, line) => (
                <path key={`${reach} ${path}`} className="hero-graph__reach" data-line={line} d={path} strokeWidth={reach} />
              )),
            )}
          </svg>
        </div>
        <People side="About" lit={about} />
      </div>
      {/* All of them in one place, so the panel is as tall as the longest and stays so. */}
      <div className="hero-graph__panel">
        {LINES.map((line, index) => (
          <Review key={line.path} line={line} lit={index === lit} />
        ))}
      </div>
    </div>
  );
}

/** One side of the graph: the team, a row each, level with the ends of their lines. */
function People({ side, lit }: { side: 'Wrote' | 'About'; lit: number }) {
  return (
    <div className={`hero-graph__people hero-graph__people--${side.toLowerCase()}`}>
      <span className="hero-graph__side">{side}</span>
      {PEOPLE.map(({ name, initials, tone }, person) => (
        <span key={name} className={person === lit ? 'hero-graph__person is-lit' : 'hero-graph__person'}>
          {name}
          <i className={`stage-avatar stage-avatar--${tone}`}>{initials}</i>
        </span>
      ))}
    </div>
  );
}

/** What is written on a line: who about whom, how much, and the two answers. */
function Review({ line: { from, about, answers }, lit }: { line: Line; lit: boolean }) {
  const [contribution, wentWell, toImprove] = answers;
  return (
    <div className={lit ? 'hero-graph__review is-lit' : 'hero-graph__review'}>
      <p className="hero-graph__pair">
        <span>
          <b>{PEOPLE[from].name}</b>
          {from === about ? (
            <b>&apos;s self-review</b>
          ) : (
            <>
              {' about '}
              <b>{PEOPLE[about].name}</b>
            </>
          )}
        </span>
        <span>
          Contribution <b>{contribution}%</b>
        </span>
      </p>
      <p>
        <b>Went well</b>
        {wentWell}
      </p>
      <p>
        <b>To improve</b>
        {toImprove}
      </p>
    </div>
  );
}
