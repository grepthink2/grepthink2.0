import { useEffect, useRef, useState } from 'react';
import { Alert } from '@components/Alert/Alert';
import { Button } from '@components/Button/Button';
import type { ReviewFormState } from '../../hooks/useReviewForm';
import './review.scss';

export interface StaleAlertProps extends Pick<ReviewFormState, 'stale' | 'reload' | 'dismissDropped'> {
  disabled?: boolean;
  /** Someone else on the team submitted it, which is why it has to be read again. */
  overtaken?: boolean;
  /** The form was read again. */
  onReloaded?: () => void;
}

/** The form or the team changed under the page: the way on, then what the new form has no place for. */
export function StaleAlert({ stale, reload, dismissDropped, disabled = false, overtaken = false, onReloaded }: StaleAlertProps) {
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
        title={overtaken ? 'A teammate has submitted this since you opened this page' : 'The form or the team has changed since you opened this page'}
        actions={<Button size="sm" variant="outline" loading={trying === 'busy'} disabled={disabled} onClick={() => void again()}>Reload the form</Button>}
      >
        {overtaken
          ? 'Your answers are not submitted yet. Reload the form to see theirs: what you typed stays, over what they wrote.'
          : 'Your answers are not saved yet. Reload the form to go on: what you typed stays wherever the question is still asked the same way.'}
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
