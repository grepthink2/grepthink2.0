import React, { useState, useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import type { SubmitFeedbackPayload } from '@/lib/api';
import { useNow } from '@/lib/useNow';
import { Alert } from '@/components/Alert/Alert';
import { DrawnCheck } from '@/components/SwapLabel/SwapLabel';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { Textarea } from '@/components/Textarea/Textarea';
import { submissionWindowNotice } from '@/features/app/utils/assignmentState';
import { isSubmittedLate } from '@/features/app/components/TSRS/tsrLateStatus';
import './FeedbackForm.scss';

export interface FeedbackFormAssignment {
  id: string;
  name: string;
  dueDate: string;
  classId: string;
  /** The deadline instant from the backend; null or missing when not known. */
  dueAt?: string | null;
  /** The open date (YYYY-MM-DD); null or missing when not known. */
  openDate?: string | null;
  /** The late window's end from the backend; null or missing when there is none or it is not known. */
  acceptUntil?: string | null;
}

const QUESTIONS: { key: keyof SubmitFeedbackPayload; label: string; placeholder: string }[] = [
  {
    key: 'q1_liked',
    label: 'What did you like most about using GrepThink this term?',
    placeholder: 'Share what worked well for you...',
  },
  {
    key: 'q2_frustrating',
    label: 'What was the most frustrating or confusing part of the app?',
    placeholder: 'Describe any pain points...',
  },
  {
    key: 'q3_missing_feature',
    label: "Was there a feature you expected but didn't find?",
    placeholder: 'Describe the feature you expected...',
  },
  {
    key: 'q4_bugs',
    label: 'Any bugs or issues you ran into that we should know about?',
    placeholder: 'Describe any bugs or unexpected behavior...',
  },
  {
    key: 'q5_suggestions',
    label: "Anything else you'd change or suggest?",
    placeholder: 'Any other thoughts or suggestions...',
  },
];

const EMPTY_FORM: SubmitFeedbackPayload = {
  q1_liked: '',
  q2_frustrating: '',
  q3_missing_feature: '',
  q4_bugs: '',
  q5_suggestions: '',
};

interface FeedbackFormProps {
  assignment: FeedbackFormAssignment;
  isSubmitted?: boolean;
  /** The school's IANA zone, where the open date starts; Pacific when not given. */
  zone?: string;
}

const FeedbackForm: React.FC<FeedbackFormProps> = ({ assignment, isSubmitted = false, zone }) => {
  const navigate = useNavigate();
  const [form, setForm] = useState<SubmitFeedbackPayload>(EMPTY_FORM);
  const [loading, setLoading] = useState(!isSubmitted);
  const [submitting, setSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [isEditMode, setIsEditMode] = useState(isSubmitted);
  const [error, setError] = useState<string | null>(null);
  /** When the loaded submission was first made (its created_at). */
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  // Ticks, so the window notice changes when the assignment opens or closes.
  const now = useNow(30000);

  // An Effect Event reads the latest isSubmitted without making a change to it
  // a reason to fetch the submission again.
  const onLoadError = useEffectEvent((err: unknown) => {
    // If the student is already known to have submitted (isSubmitted prop),
    // keep showing the success screen. Otherwise surface the load error.
    if (!isSubmitted) {
      console.error('getMyFeedback failed:', err);
    }
  });

  useEffect(() => {
    let cancelled = false;
    api.getMyFeedback(assignment.id)
      .then(({ submission }) => {
        if (cancelled || !submission) return;
        setForm({
          q1_liked: submission.q1_liked,
          q2_frustrating: submission.q2_frustrating,
          q3_missing_feature: submission.q3_missing_feature,
          q4_bugs: submission.q4_bugs,
          q5_suggestions: submission.q5_suggestions,
        });
        setSubmittedAt(submission.created_at ?? null);
        setIsEditMode(true);
      })
      .catch((err) => onLoadError(err))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [assignment.id]);

  const handleChange = (key: keyof SubmitFeedbackPayload, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setJustSubmitted(false);
  };

  const isValid = Object.values(form).every((v) => v.trim().length > 0);

  // Late = first submitted at or after the deadline, by the same rule as the TSR form.
  const submittedLate = isSubmittedLate(submittedAt, assignment.dueAt);
  // Outside the window the server refuses the submission (403): say so before anything is typed.
  const windowNotice = submissionWindowNotice(assignment, now, zone);

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await api.submitFeedback(assignment.id, form);
      setJustSubmitted(true);
      setIsEditMode(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit feedback');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="feedback-form" aria-busy="true">
        <div className="feedback-form__card">
          <div className="feedback-form__header">
            <Skeleton width={220} height={22} />
            <Skeleton width={120} height={13} style={{ marginTop: 8 }} />
          </div>
          <div className="feedback-form__questions">
            {Array.from({ length: 3 }).map((_, i) => (
              <div className="feedback-form__question" key={i}>
                <Skeleton width="60%" height={13} />
                <Skeleton height={72} radius={8} style={{ marginTop: 8 }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (justSubmitted) {
    return (
      <div className="feedback-form__submitted">
        <div className="feedback-form__submitted-icon"><DrawnCheck size={32} /></div>
        <h3 className="feedback-form__submitted-title">Submission Received</h3>
        <p className="feedback-form__submitted-sub">
          Your feedback for <strong>{assignment.name}</strong> has been submitted.
        </p>
        <div className="feedback-form__submitted-actions">
          <button
            type="button"
            className="feedback-form__btn feedback-form__btn--secondary"
            onClick={() => setJustSubmitted(false)}
          >
            Edit
          </button>
          <button
            type="button"
            className="feedback-form__btn feedback-form__btn--primary"
            onClick={() => navigate('/app/assignments')}
          >
            Back to assignments
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="feedback-form">
      <div className="feedback-form__card">
        <div className="feedback-form__header">
          <h1 className="feedback-form__title">{assignment.name}</h1>
          <p className="feedback-form__due">Due {assignment.dueDate}</p>
        </div>

        {isEditMode && (
          <div className="feedback-form__banner feedback-form__banner--edit">
            You are editing your previous submission. Submit to update your answers.
          </div>
        )}

        {submittedLate && <p className="feedback-form__late-note">Submitted after the deadline</p>}

        {/* The clock opens and closes it. */}
        <Alert open={windowNotice !== null} tone="warning" className="feedback-form__window-notice">{windowNotice}</Alert>

        <div className="feedback-form__questions">
          {QUESTIONS.map(({ key, label, placeholder }, idx) => (
            <div className="feedback-form__question" key={key}>
              <label className="feedback-form__label" htmlFor={key}>
                {idx + 1}. {label}
              </label>
              <Textarea
                id={key}
                rows={4}
                placeholder={placeholder}
                value={form[key]}
                onChange={(e) => handleChange(key, e.target.value)}
              />
            </div>
          ))}
        </div>

        <Alert open={error !== null} tone="error" className="feedback-form__error">{error}</Alert>

        <div className="feedback-form__footer">
          <button
            type="button"
            className="feedback-form__submit"
            onClick={handleSubmit}
            disabled={submitting || !isValid || windowNotice !== null}
          >
            {submitting ? 'Submitting…' : isEditMode ? 'Update Feedback' : 'Submit Feedback'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FeedbackForm;
