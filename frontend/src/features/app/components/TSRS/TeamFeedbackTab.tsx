import { useRef, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import { User } from 'lucide-react';
import { projectRoleLabel } from '@/features/app/utils/memberUtils';
import type { TeamMember, FeedbackEntry } from './tsrsTypes';
import { emptyFeedbackFields, type FeedbackFieldKey } from './teamFeedbackValidation';
import './TeamFeedbackTab.scss';

type FieldKey = FeedbackFieldKey;

/** Who a question is about, in its own words: "you" on a self-review, else their first name. */
function subjectOf(member: TeamMember): string {
  return member.isCurrentUser ? 'you' : (member.firstName ?? 'this person');
}

export interface TeamFeedbackTabHandle {
  /** Returns true if all fields are valid (caller may navigate). If invalid, shows errors, scrolls to first, returns false. */
  validateForNavigation: () => boolean;
}

interface TeamFeedbackTabProps {
  members: TeamMember[];
  feedback: Record<string, FeedbackEntry>;
  onFeedbackChange: (f: Record<string, FeedbackEntry>) => void;
  onValidationSuccess?: () => void;
  onFieldChange?: () => void;
  onBack: () => void;
  onNext: () => void;
  isFinalStep: boolean;
  /** Disables the final step's Submit (the assignment is not open). */
  submitDisabled?: boolean;
}

const TeamFeedbackTab = forwardRef<TeamFeedbackTabHandle, TeamFeedbackTabProps>(function TeamFeedbackTab(
  {
    members,
    feedback,
    onFeedbackChange,
    onValidationSuccess,
    onFieldChange,
    onBack,
    onNext,
    isFinalStep,
    submitDisabled = false,
  },
  ref,
) {
  const fieldRefs = useRef<Record<FieldKey, HTMLTextAreaElement | null>>({} as Record<FieldKey, HTMLTextAreaElement | null>);
  const [invalidFields, setInvalidFields] = useState<Set<FieldKey>>(new Set());

  const runValidation = useCallback((): boolean => {
    const emptyKeys = emptyFeedbackFields(members, feedback);
    if (emptyKeys.length > 0) {
      setInvalidFields(new Set(emptyKeys));
      const firstKey = emptyKeys[0];
      const el = fieldRefs.current[firstKey];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => {
          el.focus();
        }, 500);
      }
      return false;
    }
    setInvalidFields(new Set());
    return true;
  }, [members, feedback]);

  useImperativeHandle(ref, () => ({
    validateForNavigation: runValidation,
  }), [runValidation]);

  const updateField = useCallback(
    (memberId: string, field: keyof FeedbackEntry, value: string) => {
      onFeedbackChange({
        ...feedback,
        [memberId]: { ...feedback[memberId], [field]: value },
      });
      onFieldChange?.();
      const key: FieldKey = field === 'contribution' ? `${memberId}-contribution` : `${memberId}-improvement`;
      setInvalidFields((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    },
    [feedback, onFeedbackChange, onFieldChange],
  );

  const handleNext = () => {
    if (!runValidation()) return;
    onValidationSuccess?.();
    onNext();
  };

  return (
    <div className="team-feedback-tab">
      <div className="team-feedback-tab__card">
        <div className="team-feedback-tab__card-header">
          <h3 className="team-feedback-tab__title">Provide Team Feedback</h3>
          <p className="team-feedback-tab__subtitle">
            Say what went well and what to improve, for each teammate and for yourself.
          </p>
        </div>

        <div className="team-feedback-tab__members">
          {members.map((member, idx, arr) => {
            const contributionKey: FieldKey = `${member.id}-contribution`;
            const improvementKey: FieldKey = `${member.id}-improvement`;
            const subject = subjectOf(member);
            return (
              <div
                key={member.id}
                className={`team-feedback-tab__member${idx < arr.length - 1 ? ' team-feedback-tab__member--divider' : ''}`}
              >
                <div className="team-feedback-tab__member-info">
                  <div className="team-feedback-tab__avatar">
                    <User size={20} />
                  </div>
                  <div>
                    <div className="team-feedback-tab__member-name">
                      {member.name}
                      {member.isCurrentUser && (
                        <span className="team-feedback-tab__you-label"> (You)</span>
                      )}
                    </div>
                    <div className="team-feedback-tab__member-role">{projectRoleLabel(member.role)}</div>
                  </div>
                </div>

                <div className="team-feedback-tab__questions">
                  <div className="team-feedback-tab__question">
                    <label className="team-feedback-tab__label" htmlFor={contributionKey}>
                      Went well{' '}
                      <span className="team-feedback-tab__prompt">What did {subject} do well this week?</span>
                    </label>
                    <textarea
                      id={contributionKey}
                      ref={(el) => {
                        fieldRefs.current[contributionKey] = el;
                      }}
                      className={`team-feedback-tab__textarea${invalidFields.has(contributionKey) ? ' team-feedback-tab__textarea--error' : ''}`}
                      placeholder="Something specific, and how it helped the team"
                      rows={3}
                      value={feedback[member.id]?.contribution ?? ''}
                      onChange={(e) => updateField(member.id, 'contribution', e.target.value)}
                    />
                  </div>
                  <div className="team-feedback-tab__question">
                    <label className="team-feedback-tab__label" htmlFor={improvementKey}>
                      To improve{' '}
                      <span className="team-feedback-tab__prompt">
                        What is one thing {subject} can improve for next week?
                      </span>
                    </label>
                    <textarea
                      id={improvementKey}
                      ref={(el) => {
                        fieldRefs.current[improvementKey] = el;
                      }}
                      className={`team-feedback-tab__textarea${invalidFields.has(improvementKey) ? ' team-feedback-tab__textarea--error' : ''}`}
                      placeholder="Something specific to try next week"
                      rows={3}
                      value={feedback[member.id]?.improvement ?? ''}
                      onChange={(e) => updateField(member.id, 'improvement', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="team-feedback-tab__footer">
        <button type="button" className="tsrs-btn tsrs-btn--secondary" onClick={onBack}>
          Back
        </button>
        <button
          type="button"
          className="tsrs-btn tsrs-btn--primary"
          onClick={handleNext}
          disabled={isFinalStep && submitDisabled}
        >
          {isFinalStep ? 'Submit' : 'Next'}
        </button>
      </div>
    </div>
  );
});

export default TeamFeedbackTab;
