import { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '@components/Alert/Alert';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Dropdown } from '@components/Dropdown/Dropdown';
import { IconButton } from '@components/IconButton/IconButton';
import { Input } from '@components/Input/Input';
import { SegmentedControl } from '@components/SegmentedControl/SegmentedControl';
import { SwapLabel } from '@components/SwapLabel/SwapLabel';
import { LIMITS } from '../../model/limits';
import { NOUN } from '../../model/labels';
import type { FormUse } from '../../model/types';
import type { FilledInBy, Saving } from '../../hooks/useFormDraft';

export type FormStatus = 'draft' | 'published' | 'changed';
export type FormView = 'edit' | 'preview';

export interface HeadProps {
  use: FormUse;
  title: string;
  onTitle: (title: string) => void;
  /** The class the form is of. */
  classLine: string;
  status: FormStatus;
  /** "2 blocks added, 1 reworded", while the form is published with changes. */
  changesLine: string;
  saving: Saving;
  saveError: string | null;
  onRetry: () => void;
  onReload: () => void;
  view: FormView;
  onView: (view: FormView) => void;
  onPublish: () => void;
  onDiscard: () => void;
  /** An assignment's form: the assignment it is of, once it is read. */
  assignment?: { published: boolean; dates: string } | null;
  filledInBy?: FilledInBy | null;
  onFilledInBy?: (value: FilledInBy) => void;
  /** Counts the times a button here was pressed that is off or gone after it: the form's name then takes focus. */
  settled?: number;
}

const SAVED: Record<Saving, string> = { idle: 'Saved', saving: 'Saving…', saved: 'Saved', failed: 'Not saved', stale: 'Not saved' };
const VIEWS: { value: FormView; label: string }[] = [{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }];
const FILLED_IN_BY: { value: FilledInBy; label: string }[] = [
  { value: 'each_student', label: 'Each student' },
  { value: 'team', label: 'Each team, once' },
];

function statusLine({ use, status, changesLine, assignment }: Pick<HeadProps, 'use' | 'status' | 'changesLine' | 'assignment'>): string {
  if (status === 'changed') return `${changesLine}.`;
  if (use === 'final_review') return status === 'draft' ? 'Only you can see it.' : 'Your staff are using it.';
  if (use === 'project_description') return status === 'draft' ? 'Only you can see it.' : 'Create Project asks its prompts.';
  if (status === 'draft') return 'Students cannot see it.';
  return assignment?.published ? 'Students have it while the assignment is open.' : 'Students see it once the assignment is published.';
}

function Title({ use, title, onTitle, settled = 0 }: Pick<HeadProps, 'use' | 'title' | 'onTitle' | 'settled'>) {
  const [naming, setNaming] = useState(false);
  const rename = useRef<HTMLButtonElement>(null);
  const name = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (settled) name.current?.focus({ preventScroll: true });
  }, [settled]);
  const done = (returnFocus: boolean) => {
    setNaming(false);
    if (returnFocus) requestAnimationFrame(() => rename.current?.focus());
  };
  if (naming) {
    return (
      <Input
        label={use === 'project_description' ? 'Template title' : 'Form title'}
        hideLabel
        autoFocus
        value={title}
        maxLength={LIMITS.title}
        onChange={(e) => onTitle(e.target.value)}
        onBlur={() => done(false)}
        onKeyDown={(e) => {
          if ((e.key !== 'Enter' && e.key !== 'Escape') || e.nativeEvent.isComposing) return;
          e.preventDefault();
          done(true);
        }}
      />
    );
  }
  return (
    <h2 ref={name} tabIndex={-1}>
      {title.trim() || `Untitled ${NOUN[use]}`}
      <IconButton ref={rename} size="sm" ariaLabel={`Rename the ${NOUN[use]}`} tooltip="Rename" tooltipSide="bottom" onClick={() => setNaming(true)}><Pencil size={14} aria-hidden="true" /></IconButton>
    </h2>
  );
}

/** The form's name, where it stands, and what can be done with the whole of it; then what is wrong with its saving. */
export function Head(props: HeadProps) {
  const { use, title, onTitle, classLine, status, saving, saveError, onRetry, onReload, view, onView, onPublish, onDiscard, assignment, filledInBy, onFilledInBy, settled } = props;
  // A published form whose assignment is not published still has something to publish.
  const waiting = use === 'assignment' && assignment?.published === false;
  const publishable = saving !== 'stale' && (status !== 'published' || waiting) && !(use === 'assignment' && !assignment);
  return (
    <>
      <div className="fb-head">
        <div className="fb-head__name">
          <Title use={use} title={title} onTitle={onTitle} settled={settled} />
          <p>{classLine}</p>
        </div>
        <div className="fb-head__bar">
          <div className="fb-head__status">
            <Badge status={`form.${status}`} size="sm" />
            <span className="fb-what">{statusLine(props)}</span>
            <span className="fb-what" role="status"><SwapLabel name={saving === 'idle' ? 'saved' : saving}>{SAVED[saving]}</SwapLabel></span>
          </div>
          <div className="fb-head__acts">
            <SegmentedControl size="sm" ariaLabel="Edit or preview" value={view} onChange={onView} options={VIEWS} />
            {status === 'changed' ? <Button size="sm" variant="outline" disabled={saving === 'stale'} onClick={onDiscard}>Discard changes</Button> : null}
            <Button size="sm" disabled={!publishable} onClick={onPublish}>{status === 'changed' && !waiting ? 'Publish changes' : 'Publish'}</Button>
          </div>
        </div>
        {use === 'assignment' ? (
          <div className="fb-head__assignment">
            <span>
              Filled in by
              <Dropdown compact label="Filled in by" value={filledInBy ?? 'each_student'} options={FILLED_IN_BY} disabled={status !== 'draft'} onChange={onFilledInBy} />
            </span>
            {assignment ? <span>{assignment.dates}. <Link to="/app/modules">Change them in Modules</Link></span> : null}
          </div>
        ) : null}
      </div>
      <div className="fb-unsaved">
        <Alert
          open={saving === 'failed'}
          tone="error"
          title="Your last changes are not saved"
          actions={<Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}
        >
          {saveError} Nothing you typed is lost: it stays on this page.
        </Alert>
        <Alert
          open={saving === 'stale'}
          tone="error"
          title={`This ${NOUN[use]} was changed somewhere else`}
          actions={<Button size="sm" variant="outline" onClick={onReload}>Reload the {NOUN[use]}</Button>}
        >
          Another tab or window saved it after you opened it here. Reload it to go on. What you typed here since is not saved, and reloading drops it.
        </Alert>
      </div>
    </>
  );
}
