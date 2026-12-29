import { useEffect, useRef, useState } from 'react';
import { Alert } from '@components/Alert/Alert';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { SegmentedControl } from '@components/SegmentedControl/SegmentedControl';
import { useEvidence } from '../../hooks/useEvidence';
import type { FormRole, ReviewFormState } from '../../hooks/useReviewForm';
import { ROLE_LABEL } from '../../model/labels';
import type { EvidenceMap, EvidenceSource } from '../../model/types';
import { plural } from '../../model/words';
import type { EvidenceLink } from '../read/EvidenceCard';
import { FormPaper } from '../read/FormPaper';
import { paperOf } from '../read/paper';
import { EarlierAnswers } from './EarlierAnswers';
import './review.scss';

export interface ReviewFormProps {
  state: ReviewFormState;
  teamName: string;
  projectId: string;
  /** While a save is on its way. */
  disabled?: boolean;
  /** The form was read again, after a save it refused. */
  onReloaded?: () => void;
}

const FILL_IN_AS: { value: FormRole; label: string }[] =
  (['instructor', 'review_ta', 'meeting_ta'] as const).map((value) => ({ value, label: ROLE_LABEL[value] }));

/** Where a card's button goes: the document it describes, or the team's board. */
function linksFor(projectId: string, evidence: EvidenceMap): Partial<Record<EvidenceSource, EvidenceLink>> {
  const links: Partial<Record<EvidenceSource, EvidenceLink>> = {
    burnup: { to: `/app/projects/${projectId}/board`, label: 'Open the board' },
  };
  (['sprint_report', 'release_summary', 'test_report'] as const).forEach((source) => {
    const data = evidence[source];
    if (data && data !== 'loading' && 'document_id' in data && data.document_id) {
      links[source] = { to: `/app/projects/${projectId}/documents/${data.document_id}`, label: 'Open the document' };
    }
  });
  return links;
}

/** The form or the team changed under the page: the way on, then what the new form has no place for. */
function StaleAlert({ state, disabled, onReloaded }: { state: ReviewFormState; disabled: boolean; onReloaded?: () => void }) {
  const { stale, reload, dismissDropped } = state;
  const [trying, setTrying] = useState<'busy' | 'failed' | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const needsReload = stale?.needsReload ?? false;
  // The save was pressed at the foot of the page, and this is at the head of the form.
  useEffect(() => {
    if (needsReload) ref.current?.scrollIntoView?.({ block: 'center' });
  }, [needsReload]);

  const again = async () => {
    setTrying('busy');
    try {
      await reload();
      setTrying(null);
      onReloaded?.();
    } catch {
      setTrying('failed');
    }
  };
  return (
    <div ref={ref} className="fb-review__stale">
      <Alert
        open={needsReload}
        tone="warning"
        title="The form or the team has changed since you opened this page"
        actions={<Button size="sm" variant="outline" loading={trying === 'busy'} disabled={disabled} onClick={() => void again()}>Reload the form</Button>}
      >
        Your answers are not saved yet. Reload the form to go on: what you typed stays wherever the question is still asked the same way.
        {trying === 'failed' ? ' It could not be reloaded. Try again.' : null}
      </Alert>
      <Alert
        open={Boolean(stale?.dropped.length)}
        tone="warning"
        title="Not everything you typed fits the new form"
        onDismiss={dismissDropped}
      >
        These were not saved. Copy what you want to keep.
        <dl className="fb-earlier">
          {stale?.dropped.map((d, i) => <div key={`${i}-${d.name}`}><dt>{d.name}</dt><dd>{d.words}</dd></div>)}
        </dl>
      </Alert>
    </div>
  );
}

/** The class's review form on a team's review page: what the viewer answers, and what everyone else did. */
export default function ReviewForm({ state, teamName, projectId, disabled = false, onReloaded }: ReviewFormProps) {
  const { form, viewerRole, as, setAs, values, others, people, missing, setValue } = state;
  const evidence = useEvidence(projectId, form?.blocks);
  if (!form) return null;
  const roles = as ? [as] : [];
  const nothing = !paperOf(form.blocks, { use: 'final_review', people, roles, others }).length;
  return (
    <div className="fb-review">
      <header className="fb-review__head">
        <div>
          <h2>{form.title}</h2>
          <p className="fb-what">
            {as ? `You answer as the ${ROLE_LABEL[as]}.` : 'Filled in by the team’s TAs and the instructor.'}
            {missing.length ? <>{' '}<strong>{plural(missing.length, 'required answer')} left</strong></> : null}
          </p>
        </div>
        {viewerRole === 'instructor' && as ? (
          <div className="fb-review__as">
            <span className="fb-label" aria-hidden="true">Fill in as</span>
            <SegmentedControl size="sm" ariaLabel="Fill in as" value={as} onChange={setAs} options={FILL_IN_AS} />
          </div>
        ) : null}
      </header>
      <StaleAlert state={state} disabled={disabled} onReloaded={onReloaded} />
      {nothing ? (
        <Card><EmptyState variant="card" title="Nobody has answered yet" description="Nothing in this form is yours to answer. What others answer shows here once it is saved." /></Card>
      ) : (
        <FormPaper
          blocks={form.blocks}
          use="final_review"
          teamName={teamName}
          people={people}
          roles={roles}
          values={values}
          onChange={as ? setValue : undefined}
          others={others}
          evidence={evidence}
          evidenceLinks={linksFor(projectId, evidence)}
          disabled={disabled || state.reloading}
        />
      )}
      <EarlierAnswers answers={state.earlier} nameOfPerson={state.nameOf} />
    </div>
  );
}
