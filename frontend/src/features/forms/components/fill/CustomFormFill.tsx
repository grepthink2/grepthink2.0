import { useEffect, useRef, useState } from 'react';
import { Users } from 'lucide-react';
import { Alert } from '@components/Alert/Alert';
import { Button } from '@components/Button/Button';
import { ConfirmDialog } from '@components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { SegmentedControl } from '@components/SegmentedControl/SegmentedControl';
import { Skeleton } from '@components/Skeleton/Skeleton';
import { ToastStack } from '@components/Toast/Toast';
import { useToasts } from '@components/Toast/useToasts';
import { resolveAssignmentState, submissionWindowNotice } from '@features/app/utils/assignmentState';
import { useLeaveGuard } from '@features/documents/hooks/useLeaveGuard';
import type { ApiAssignmentForm, ApiFormPlace, ApiPublishedForm } from '@/lib/api';
import { formatDeadline, formatInstant } from '@/lib/dateUtils';
import { useNow } from '@/lib/useNow';
import { useFormFill } from '../../hooks/useFormFill';
import { keyOf } from '../../model/answers';
import type { AnswerErrors } from '../../model/types';
import { FormPaper } from '../read/FormPaper';
import { EarlierAnswers } from '../review/EarlierAnswers';
import { StaleAlert } from '../review/StaleAlert';
import './fill.scss';

export interface CustomFormFillProps {
  assignmentId: string;
  /** The team of the row that was opened; a link opens with none. */
  projectId?: string;
  /** "View class as student": the form can be tried, and nothing is submitted. */
  preview?: boolean;
  /** The school's zone, where the open date starts. */
  zone?: string;
  /** Whether something typed is not submitted, each time that changes. */
  onUnsaved?: (unsaved: boolean) => void;
  /** The reader was asked, and stays on the page. */
  onStay?: () => void;
}

const ANSWER_THIS = 'Answer this question';

/** When it is due, and until when late work is taken while it still is. */
function dueLine(dates: ApiAssignmentForm['window'], now: Date, zone?: string): string {
  const { due_at, accept_until } = dates;
  const window = { open_date: dates.open_date ?? '', close_date: dates.close_date ?? '', due_at, accept_until };
  const { lateUntil } = resolveAssignmentState(window, now, false, null, zone);
  return `Due ${formatDeadline(window)}${lateUntil ? `. Late submissions until ${formatInstant(lateUntil)}` : ''}`;
}

/** Whom the place is for, and what is submitted there. */
function placeLine({ filled_in_by }: ApiPublishedForm, place: ApiFormPlace | null): string {
  if (!place) return '';
  const when = place.updated_at ? formatInstant(place.updated_at) : null;
  if (filled_in_by === 'team') {
    const last = when ? ` Last submitted by ${place.submitted_by?.name ?? 'a former member'}, ${when}.` : '';
    return `One per team: anyone on ${place.project_name} can fill this in.${last}`;
  }
  const whose = place.project_name ? `Filled in by each student. This one is about your work on ${place.project_name}.` : 'Filled in by each student.';
  return when ? `${whose} You submitted it ${when}.` : whose;
}

/** Puts the focus in the first answer that is marked. */
function focusFirstMarked(root: HTMLElement | null) {
  const marked = [...(root?.querySelectorAll('.fb-input') ?? [])].find((el) => el.querySelector('[aria-invalid="true"], .fb-error'));
  marked?.querySelector<HTMLElement>('input, textarea')?.focus();
}

/** A custom assignment's form, for the student who fills it in; a class TA reads it. */
export default function CustomFormFill({ assignmentId, projectId, preview = false, zone, onUnsaved, onStay }: CustomFormFillProps) {
  const fill = useFormFill(assignmentId, projectId);
  const { form, window: dates, canSubmit, place, places, values, missing, heldBack, submitting, failure } = fill;
  // Ticks, so the page follows the assignment as it opens and closes.
  const now = useNow(30000);
  const toasts = useToasts();
  const paper = useRef<HTMLDivElement>(null);
  /** The team to go to once the reader has said that what is typed may go. */
  const [next, setNext] = useState<string | null>(null);
  const dirty = fill.dirty && !preview;
  const guard = useLeaveGuard(dirty);

  useEffect(() => {
    onUnsaved?.(dirty);
    return () => onUnsaved?.(false);
  }, [onUnsaved, dirty]);
  useEffect(() => {
    if (heldBack) focusFirstMarked(paper.current);
  }, [heldBack]);

  if (fill.status === 'error') {
    return <EmptyState variant="error" titleAs="h1" title="The form could not be loaded" description={fill.error} onRetry={fill.retry} />;
  }
  if (!form || !dates) {
    return (
      <div className="fb-fill" aria-busy="true">
        <Skeleton width={260} height={30} />
        <Skeleton width={340} height={14} />
        {[0, 1, 2].map((i) => <Skeleton key={i} height={120} radius={10} />)}
      </div>
    );
  }

  const reading = !canSubmit && !preview;
  const noPlace = canSubmit && !place;
  const notice = reading
    ? null
    : submissionWindowNotice({ openDate: dates.open_date, dueAt: dates.due_at, acceptUntil: dates.accept_until }, now, zone);
  const errors: AnswerErrors = Object.fromEntries(missing.map((key) => [keyOf(key), ANSWER_THIS]));
  const marked = missing.length + fill.invalid.length;
  const why = preview ? 'Read-only preview — changes are disabled.' : notice;

  const submit = async () => {
    if (await fill.submit()) toasts.push('success', 'Submitted');
  };
  const goTo = (id: string) => (dirty ? setNext(id) : fill.choose(id));

  return (
    <div className="fb-fill">
      <header className="fb-fill__head">
        <h1>{form.title}</h1>
        <p>{dueLine(dates, now, zone)}</p>
        {placeLine(form, place) ? <p>{placeLine(form, place)}</p> : null}
      </header>
      {places.length > 1 && place?.project_id ? (
        <div className="fb-fill__team">
          <span className="fb-label" aria-hidden="true">Team</span>
          <SegmentedControl
            ariaLabel="Team"
            value={place.project_id}
            onChange={goTo}
            options={places.map((p) => ({ value: p.project_id ?? '', label: p.project_name ?? '', disabled: submitting || fill.reloading }))}
          />
        </div>
      ) : null}
      <Alert open={notice !== null} tone="warning">{notice}</Alert>
      {reading ? <Alert tone="info">Students fill this in. You can read it here.</Alert> : null}

      {noPlace ? (
        <EmptyState
          icon={<Users size={28} />}
          titleAs="h2"
          title="Join a team to fill this in"
          description="It is filled in once for each team."
          action={<Button to="/app/browse-projects">Browse projects</Button>}
        />
      ) : (
        <>
          <StaleAlert stale={fill.stale} reload={fill.reload} dismissDropped={fill.dismissDropped} disabled={submitting} overtaken={fill.overtaken} />
          <div ref={paper}>
            <FormPaper
              key={place?.project_id ?? ''}
              blocks={form.blocks}
              use="assignment"
              teamName={place?.project_name ?? 'The team'}
              people={place?.people ?? []}
              values={values}
              onChange={reading ? undefined : fill.setValue}
              disabled={submitting || fill.reloading}
              errors={errors}
            />
          </div>
          <EarlierAnswers
            answers={place?.earlier ?? []}
            nameOfPerson={(id) => place?.earlier.find((a) => a.subject_id === id)?.subject_name ?? 'A former member'}
          />
          {reading ? null : (
            <footer className="fb-fill__foot">
              <Alert open={failure !== null} tone="error" title="Your answers were not submitted">{failure}</Alert>
              <div className="fb-fill__submit">
                <Button
                  loading={submitting}
                  loadingLabel="Submitting…"
                  disabled={why !== null || fill.reloading || Boolean(fill.stale?.needsReload)}
                  aria-describedby="fb-fill-why"
                  onClick={() => void submit()}
                >
                  {place?.submitted_at ? 'Submit again' : 'Submit'}
                </Button>
                <p id="fb-fill-why" className="fb-what">
                  {why ?? (heldBack && marked ? `${marked} ${marked === 1 ? 'answer needs' : 'answers need'} your attention.` : dirty ? 'Your changes are not submitted yet.' : '')}
                </p>
              </div>
            </footer>
          )}
        </>
      )}

      <ConfirmDialog
        open={guard.blocked || next !== null}
        title="Leave without submitting?"
        message="What you typed since you last submitted will be lost."
        confirmLabel="Leave"
        cancelLabel="Stay"
        destructive
        onConfirm={() => {
          if (next === null) {
            guard.proceed();
            return;
          }
          setNext(null);
          fill.choose(next);
        }}
        onCancel={() => {
          if (next !== null) {
            setNext(null);
            return;
          }
          guard.stay();
          onStay?.();
        }}
      />
      <ToastStack toasts={toasts.toasts} onDismiss={toasts.dismiss} />
    </div>
  );
}
