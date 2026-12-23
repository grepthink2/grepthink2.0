import type { CSSProperties } from 'react';
import { Repeat2 } from 'lucide-react';
import StageCard from '../spotlights/StageCard';
import StagePr from './StagePr';
import './AccountScene.scss';

const SHARES = [
  { name: 'Priya', share: 30 },
  { name: 'Jordan', share: 30 },
  { name: 'Sam', share: 25 },
  { name: 'Alex', share: 15 },
];

const ATTENDANCE = [
  { initials: 'PS', tone: 'purple', name: 'Priya', mark: 'Present', pill: 'green' },
  { initials: 'JL', tone: 'blue', name: 'Jordan', mark: 'Present', pill: 'green' },
  { initials: 'SK', tone: 'green', name: 'Sam', mark: 'Late', pill: 'amber' },
  { initials: 'AR', tone: 'amber', name: 'Alex', mark: 'Absent', pill: 'red' },
  { initials: 'MT', tone: 'purple', name: 'Maya', mark: 'Present', pill: 'green' },
];

/** A self-review, a TA meeting's attendance and a task on the board, with sample data. */
export default function AccountScene() {
  return (
    <>
      <StageCard className="account-review-card" order={0}>
        <div className="stage-card__head">
          <span className="stage-card__title">Team self-review</span>
          <span className="stage-pill stage-pill--amber">Late</span>
        </div>
        <div className="account-review">
          {SHARES.map(({ name, share }) => (
            <div key={name} className="account-review__row">
              <span>{name}</span>
              <span className="account-review__bar" style={{ '--share': `${share}%` } as CSSProperties} />
              <b>{share}%</b>
            </div>
          ))}
        </div>
        <p className="account-review__missing">1 not submitted</p>
      </StageCard>

      <StageCard className="account-attendance-card" order={1}>
        <div className="stage-card__head">
          <span className="stage-card__title">TA meeting · Week 6</span>
        </div>
        <div className="account-attendance">
          {ATTENDANCE.map(({ initials, tone, name, mark, pill }) => (
            <div key={name} className="account-attendance__row">
              <span className={`stage-avatar stage-avatar--${tone}`}>{initials}</span>
              <span className="account-attendance__name">{name}</span>
              <span className={`stage-pill stage-pill--${pill}`}>{mark}</span>
            </div>
          ))}
        </div>
      </StageCard>

      <StageCard className="account-task-card" order={2}>
        <span className="stage-key">GT-12</span>
        <p className="account-task__title">Connect the class roster API</p>
        <div className="account-task__foot">
          <span className="account-task__assignee">
            <span className="stage-avatar stage-avatar--blue">JL</span>
            Jordan
          </span>
          <StagePr label="#41" state="merged" />
        </div>
        <div className="stage-last-move">
          <Repeat2 size={11} strokeWidth={2.5} />
          Done · Jordan · 2h ago
        </div>
      </StageCard>
    </>
  );
}
