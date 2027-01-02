import React, { useState, useEffect, useRef } from 'react';
import { api } from '@/lib/api';
import type { ApiFeedbackSubmission } from '@/lib/api';
import NonSubmittersList from '@features/app/components/NonSubmittersList/NonSubmittersList';
import { useStagger } from '@/components/hooks/useStagger';
import { Badge } from '@/components/Badge/Badge';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import './FeedbackView.scss';

const QUESTIONS: { key: keyof ApiFeedbackSubmission; label: string }[] = [
  { key: 'q1_liked',           label: 'What did you like most?' },
  { key: 'q2_frustrating',     label: 'Most frustrating or confusing?' },
  { key: 'q3_missing_feature', label: 'Feature expected but not found?' },
  { key: 'q4_bugs',            label: 'Bugs or issues?' },
  { key: 'q5_suggestions',     label: 'Other suggestions?' },
];

/** Beside the name of someone who is not in the count: a TA, or a student no longer taking the class. */
function RespondentMark({ respondent }: Pick<ApiFeedbackSubmission, 'respondent'>) {
  switch (respondent) {
    case 'ta':
      return <>{' '}<Badge category="ta" size="sm" /></>;
    case 'dropped':
      return <>{' '}<Badge status="roster.dropped" size="sm" /></>;
    case 'left':
      return <>{' '}<Badge size="sm">Left the class</Badge></>;
    default:
      return null;
  }
}

interface FeedbackViewProps {
  assignmentId: string;
}

const FeedbackView: React.FC<FeedbackViewProps> = ({ assignmentId }) => {
  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [submissions, setSubmissions] = useState<ApiFeedbackSubmission[]>([]);
  const [submittedCount, setSubmittedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [nonSubmitters, setNonSubmitters] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useStagger(bodyRef, !loading && error === null, { arrivalKey: submissions[0]?.assignment_id });

  useEffect(() => {
    let cancelled = false;
    api.getFeedbackOverview(assignmentId)
      .then(({ assignment, submissions: subs, submitted_count, total_count, non_submitters }) => {
        if (cancelled) return;
        setAssignmentTitle(assignment.Title);
        setSubmissions(subs);
        setSubmittedCount(submitted_count);
        setTotalCount(total_count);
        setNonSubmitters(non_submitters ?? []);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load responses');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [assignmentId]);

  if (loading) {
    return (
      <div className="feedback-view" aria-busy="true">
        <div className="feedback-view__header">
          <Skeleton width={240} height={22} />
          <Skeleton width={160} height={13} style={{ marginTop: 6 }} />
        </div>
        <div className="feedback-view__table-card">
          <div className="feedback-view__table-wrapper">
            <table className="feedback-view__table">
              <thead>
                <tr>
                  <th className="feedback-view__th">Student</th>
                  {QUESTIONS.map((q) => (
                    <th key={q.key} className="feedback-view__th">{q.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 4 }).map((_, i) => (
                  <tr className="feedback-view__row" key={i}>
                    <td className="feedback-view__name"><Skeleton width="70%" height={13} /></td>
                    {QUESTIONS.map((q) => (
                      <td className="feedback-view__answer" key={q.key}><Skeleton width="85%" height={13} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }
  if (error)   return <div className="feedback-view feedback-view--error"><p>{error}</p></div>;

  return (
    <div className="feedback-view">
      <div className="feedback-view__header">
        <h1 className="feedback-view__title">{assignmentTitle}</h1>
        <p className="feedback-view__count">
          {submittedCount} of {totalCount} students responded
        </p>
      </div>

      <NonSubmittersList nonSubmitters={nonSubmitters} />

      {submissions.length === 0 ? (
        <p className="feedback-view__empty">No responses yet.</p>
      ) : (
        <div className="feedback-view__table-card">
          <div className="feedback-view__table-wrapper">
            <table className="feedback-view__table">
              <thead>
                <tr>
                  <th className="feedback-view__th">Student</th>
                  {QUESTIONS.map((q) => (
                    <th key={q.key} className="feedback-view__th">{q.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody ref={bodyRef}>
                {submissions.map((sub) => (
                  <tr key={sub.id} className="feedback-view__row">
                    <td className="feedback-view__name">
                      {sub.student_name || '—'}
                      <RespondentMark respondent={sub.respondent} />
                    </td>
                    {QUESTIONS.map((q) => (
                      <td key={q.key} className="feedback-view__answer">
                        {(sub[q.key] as string) || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default FeedbackView;
