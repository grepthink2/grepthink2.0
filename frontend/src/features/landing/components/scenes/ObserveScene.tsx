import type { CSSProperties } from 'react';
import StageCard from '../spotlights/StageCard';
import './ObserveScene.scss';

const TEAMS = [
  { name: 'Anylog', tasks: 26, done: 81 },
  { name: 'Chatcut', tasks: 19, done: 42 },
  { name: 'ShoeShopper', tasks: 24, done: 75 },
];

/** Complete, partial and no submissions, out of seven teams. */
const TSR_PARTS = [
  { kind: 'complete', teams: 5 },
  { kind: 'partial', teams: 1 },
  { kind: 'none', teams: 1 },
];

/** The board's burnup, Analytics' "By team" table and a self-review's submissions, with sample data. */
export default function ObserveScene() {
  return (
    <>
      <StageCard className="observe-burnup-card" order={0}>
        <div className="stage-card__head">
          <span className="stage-card__title">Sprint burnup</span>
          <span className="observe-burnup__stat">
            <strong>18</strong>/24 pts
          </span>
        </div>
        <svg className="observe-burnup__plot" viewBox="0 0 200 86" preserveAspectRatio="none">
          <path className="observe-burnup__grid" d="M0 21H200M0 43H200M0 64H200" />
          <path className="observe-burnup__area" d="M0 86V78L33 70L66 58L100 44L133 36L166 28V86Z" />
          <path className="observe-burnup__scope" d="M0 26H66V14H200" />
          <path className="observe-burnup__done" d="M0 78L33 70L66 58L100 44L133 36L166 28" />
        </svg>
        <div className="observe-legend">
          <span className="observe-legend__item observe-legend__item--complete">Completed</span>
          <span className="observe-legend__item observe-legend__item--scope">Scope</span>
        </div>
      </StageCard>

      <StageCard className="observe-teams-card" order={1}>
        <div className="stage-card__head">
          <span className="stage-card__title">By team</span>
        </div>
        <div className="observe-teams">
          <span className="observe-teams__label">Team</span>
          <span className="observe-teams__label">Tasks</span>
          <span className="observe-teams__label">Points done</span>
          {TEAMS.map(({ name, tasks, done }) => (
            <div key={name} className="observe-teams__row">
              <span className="observe-teams__name">{name}</span>
              <span>{tasks}</span>
              <span className="observe-teams__done" style={{ '--done': `${done}%` } as CSSProperties}>
                {done}%
              </span>
            </div>
          ))}
        </div>
      </StageCard>

      <StageCard className="observe-tsr-card" order={2}>
        <div className="stage-card__head">
          <span className="stage-card__title">TSR 4</span>
          <span className="stage-card__meta">of 7 teams</span>
        </div>
        <div className="observe-tsr__bar">
          {TSR_PARTS.map(({ kind, teams }) => (
            <span key={kind} className={`observe-tsr__part observe-tsr__part--${kind}`} style={{ flexGrow: teams }} />
          ))}
        </div>
        <div className="observe-legend">
          <span className="observe-legend__item observe-legend__item--complete">5 complete</span>
          <span className="observe-legend__item observe-legend__item--partial">1 partial</span>
        </div>
      </StageCard>
    </>
  );
}
