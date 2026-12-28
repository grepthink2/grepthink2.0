import React from 'react';
import { DrawnCheck } from '@components/SwapLabel/SwapLabel';

interface SubmittedConfirmationProps {
  assignmentName: string;
  /** The form was sent just now, not on an earlier visit: the panel arrives and its check draws. */
  justSent: boolean;
  onEdit: () => void;
  onBackToAssignments: () => void;
}

const SubmittedConfirmation: React.FC<SubmittedConfirmationProps> = ({
  assignmentName,
  justSent,
  onEdit,
  onBackToAssignments,
}) => (
  <div className={`interest-form__submitted${justSent ? ' interest-form__submitted--arrives' : ''}`}>
    <div className="interest-form__submitted-icon"><DrawnCheck size={32} still={!justSent} /></div>
    <h3 className="interest-form__submitted-title">Interest Form Submitted</h3>
    <p className="interest-form__submitted-sub">
      Your preferences for <strong>{assignmentName}</strong> have been recorded.
      The instructor will use these to form project teams.
    </p>
    <div className="interest-form__submitted-actions">
      <button
        type="button"
        className="tsrs-btn tsrs-btn--secondary"
        onClick={onEdit}
      >
        Edit submission
      </button>
      <button
        type="button"
        className="tsrs-btn tsrs-btn--primary"
        onClick={onBackToAssignments}
      >
        Back to assignments
      </button>
    </div>
  </div>
);

export default SubmittedConfirmation;
