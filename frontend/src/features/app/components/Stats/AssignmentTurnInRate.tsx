import React from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import './AssignmentTurnInRate.scss';

export interface TurnInRateData {
  rate: number;
  teamsSubmitted: { count: number; total: number };
  partialSubmissions: { count: number; total: number };
  currentAssignment: string;
  dueDate: string;
}

interface AssignmentTurnInRateProps {
  data: TurnInRateData;
  /** The first answer has not come: the data's zeros are not data. @default false */
  loading?: boolean;
}

/** Its count is printed above it. */
const TurnInBar: React.FC<{ known: boolean; share: { count: number; total: number }; tone?: 'warning' }> = ({ known, share, tone }) => (
  known
    ? <ProgressBar className="turn-in-card__bar" decorative value={share.count} max={share.total} tone={tone} />
    : <Skeleton className="turn-in-card__bar" height={8} />
);

const AssignmentTurnInRate: React.FC<AssignmentTurnInRateProps> = ({ data, loading = false }) => {
  // Once an answer is on screen it stays there while it is read again.
  const [known, setKnown] = React.useState(!loading);
  if (!loading && !known) setKnown(true);

  return (
    <div className="turn-in-card" aria-busy={!known}>
      <h3 className="turn-in-card__heading">Assignment Turn-In Rate</h3>

      <div className="turn-in-card__percentage">{known ? `${data.rate}%` : <Skeleton width={96} height={40} />}</div>

      <div className="turn-in-card__items">
        <div className="turn-in-item">
          <div className="turn-in-item__label">
            <CheckCircle2 size={15} className="turn-in-item__icon turn-in-item__icon--green" />
            <span>Teams Complete</span>
          </div>
          <span className="turn-in-item__count">
            {known ? `${data.teamsSubmitted.count}/${data.teamsSubmitted.total}` : <Skeleton width={32} height={12} />}
          </span>
        </div>
        <TurnInBar known={known} share={data.teamsSubmitted} />

        <div className="turn-in-item turn-in-item--spaced">
          <div className="turn-in-item__label">
            <Clock size={15} className="turn-in-item__icon turn-in-item__icon--orange" />
            <span>Partial Submissions</span>
          </div>
          <span className="turn-in-item__count">
            {known ? `${data.partialSubmissions.count}/${data.partialSubmissions.total}` : <Skeleton width={32} height={12} />}
          </span>
        </div>
        <TurnInBar known={known} share={data.partialSubmissions} tone="warning" />
      </div>

      <div className="turn-in-card__divider" />

      <div className="turn-in-card__current">
        <p>
          Current Assignment: {known ? <strong>{data.currentAssignment}</strong> : <Skeleton width={72} height={12} />}
        </p>
        <p>Due: {known ? data.dueDate : <Skeleton width={80} height={12} />}</p>
      </div>
    </div>
  );
};

export default AssignmentTurnInRate;
