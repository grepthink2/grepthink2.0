import React from 'react';
import { Alert, Button, ConfirmDialog, Icon, Modal } from '@gt/kit';
import { Stepper } from './Stepper.jsx';

const hasErrors = (e) => !!e && Object.keys(e).length > 0;
const BLANK = '—';

/**
 * Wizard — one frame for a flow of named steps. It knows nothing about what the steps collect.
 *
 * The Wizard owns: the draft (one object, above the steps, so nothing typed is lost by moving between
 * steps in any order), navigation (Next, Back, the Stepper), when errors show (only after an attempt
 * to advance; then live), focus and announcements on a step change, the foot, the save and its
 * failure, and leaving. A flow supplies: its steps (label, fields, validity, an optional summary for
 * Review), the last step's verb, and optionally a secondary action, an aside and a standing note.
 *
 * Two containers, one pattern: `container="page"` is the page's content; `container="dialog"` fills
 * the kit's Modal (the Stepper in its tabs slot, the foot in its footer).
 */
export function Wizard({
  container = 'page', open = true, title, description, steps = [], initialDraft = {}, initialStep = 0,
  initialVisited, initialAttempted, finishLabel = 'Finish', finishBusyLabel = 'Saving…', onFinish,
  secondaryAction, onCancel, cancelLabel = 'Cancel', aside, asideTitle, note, readOnly = false,
  readOnlyReason = 'Nothing is saved in preview', modalSize = 'lg', portal = true, onStepChange, initialState, className = '',
}) {
  // The draft is read from `initialDraft` once. A parent that refetches (on window focus, say) and
  // passes a new object does not reset it: only unmounting the Wizard ends a draft.
  const [draft, setDraft] = React.useState(initialDraft);
  const initialJson = React.useRef(JSON.stringify(initialDraft)).current;
  const shown = steps.filter((s) => !(s.hidden && s.hidden(draft)));
  const [index, setIndex] = React.useState(Math.min(initialStep, Math.max(shown.length - 1, 0)));
  const [visited, setVisited] = React.useState(() => new Set(initialVisited || shown.slice(0, initialStep + 1).map((s) => s.id)));
  // Opening on a later step (a demo, a test) counts the steps before it as passed.
  const [attempted, setAttempted] = React.useState(() => new Set([...(initialAttempted || []), ...shown.slice(0, initialStep).map((s) => s.id)]));
  const [saving, setSaving] = React.useState(!!initialState?.saving);
  const [failure, setFailure] = React.useState(initialState?.failure ? { message: initialState.failure, retry: () => setFailure(null) } : null);
  const [confirm, setConfirm] = React.useState(initialState?.confirm || null);      // 'leave' | 'secondary' | null
  const [moved, setMoved] = React.useState(0);             // bumps on every step change
  const [refused, setRefused] = React.useState(0);         // bumps when a step is refused
  const rootRef = React.useRef(null);
  const headingRef = React.useRef(null);
  const bodyRef = React.useRef(null);

  const step = shown[index] || shown[0];
  const dirty = !!initialState?.dirty || JSON.stringify(draft) !== initialJson;
  const set = React.useCallback((patch) => setDraft((d) => ({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) })), []);
  const validate = (s) => (s && s.validate ? s.validate(draft) || {} : {});
  const errorsOf = (s) => (attempted.has(s.id) ? validate(s) : {});
  const errors = step ? errorsOf(step) : {};
  const isLast = index === shown.length - 1;

  const stepperSteps = shown.map((s, i) => {
    const flagged = hasErrors(errorsOf(s));
    if (i === index) return { id: s.id, label: s.label, optional: s.optional, state: flagged ? 'error' : undefined };
    if (!visited.has(s.id)) return { id: s.id, label: s.label, optional: s.optional, state: 'upcoming' };
    // done: the user passed it with Next and it is still valid. visited: reached, then left another way.
    return { id: s.id, label: s.label, optional: s.optional, state: flagged ? 'error' : attempted.has(s.id) ? 'done' : 'visited' };
  });

  const goTo = (i) => {
    if (i < 0 || i >= shown.length || saving) return;
    setVisited((v) => new Set(v).add(shown[i].id));
    setIndex(i);
    setFailure(null);
    setMoved((n) => n + 1);
    onStepChange?.(shown[i].id, i);
  };
  const goToId = (id) => goTo(shown.findIndex((s) => s.id === id));
  const refuse = (i) => { if (i !== index) goTo(i); setRefused((n) => n + 1); };

  const next = () => {
    setAttempted((a) => new Set(a).add(step.id));
    if (hasErrors(validate(step))) { refuse(index); return; }
    goTo(index + 1);
  };
  const finish = async () => {
    setAttempted(new Set(shown.map((s) => s.id)));
    const bad = shown.findIndex((s) => hasErrors(validate(s)));
    if (bad !== -1) { refuse(bad); return; }
    await run(() => onFinish?.(draft));
  };
  const run = async (fn) => {
    setSaving(true); setFailure(null);
    try { await fn(); } catch (e) { setFailure({ message: (e && e.message) || 'Something went wrong. Nothing was saved.', retry: () => run(fn) }); }
    setSaving(false);
  };
  const leave = () => { if (saving) return; if (dirty) setConfirm('leave'); else onCancel?.(); };
  const secondary = () => {
    if (!secondaryAction || saving) return;
    if (dirty && secondaryAction.confirm) setConfirm('secondary'); else run(() => secondaryAction.onClick?.(draft));
  };

  // A step change: pin the wizard's top under the page header, then move focus to the step's heading.
  React.useEffect(() => {
    if (!moved) return;
    const root = rootRef.current;
    const pin = root ? parseFloat(getComputedStyle(root).scrollMarginTop) || 0 : 0;
    if (root && container === 'page' && root.getBoundingClientRect().top < pin) root.scrollIntoView({ block: 'start' });
    bodyRef.current?.closest('.gt-modal__body')?.scrollTo?.(0, 0);      // the dialog form: a new step starts at its top
    headingRef.current?.focus({ preventScroll: true });
  }, [moved]);
  // A refused step: focus goes to the first field with an error.
  React.useEffect(() => {
    if (!refused) return;
    const el = bodyRef.current?.querySelector('[aria-invalid="true"]');
    if (el) el.focus();
  }, [refused]);
  // Reload and close ask the browser's own question while the draft has changes.
  React.useEffect(() => {
    if (!dirty) return undefined;
    const ask = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);

  if (!step) return null;
  const ctx = { draft, set, errors, goTo: goToId, readOnly, saving, stepIndex: index, stepCount: shown.length };

  const stepper = (
    <div className="gt-wizard__stepper">
      <Stepper steps={stepperSteps} current={index} onStepClick={(_, i) => goTo(i)} compact={shown.length > 6} ariaLabel={`${typeof title === 'string' ? title : 'Wizard'} steps`} />
    </div>
  );

  const body = (
    <div className="gt-wizard__body" ref={bodyRef}>
      <p className="gt-visually-hidden" aria-live="polite">{`Step ${index + 1} of ${shown.length}, ${step.label}`}{hasErrors(errors) ? '. This step has errors.' : ''}</p>
      {failure ? (
        <div className="gt-wizard__alert">
          <Alert tone="error" title="That didn't save" actions={<Button size="sm" variant="secondary" onClick={failure.retry}>Try again</Button>}>
            {failure.message} Your answers are still here.
          </Alert>
        </div>
      ) : null}
      <div key={step.id} className={`gt-wizard__step${moved ? ' gt-wizard__step--enter' : ''}`}>
        <div>
          <h3 className="gt-wizard__step-heading" tabIndex={-1} ref={headingRef}>{step.heading || step.label}</h3>
          {step.lede ? <p className="gt-wizard__step-lede">{step.lede}</p> : null}
        </div>
        {step.review ? <WizardReview steps={shown} draft={draft} onEdit={goToId} /> : null}
        {step.render?.(ctx)}
      </div>
    </div>
  );

  const foot = (
    <div className="gt-wizard__foot" aria-busy={saving || undefined}>
      <div className="gt-wizard__foot-start">
        {onCancel ? <Button variant="ghost" onClick={leave}>{cancelLabel}</Button> : null}
        {secondaryAction ? (
          <Button variant="ghost" onClick={secondary} disabled={readOnly} title={readOnly ? readOnlyReason : undefined}>{secondaryAction.label}</Button>
        ) : null}
      </div>
      <div className="gt-wizard__foot-end">
        {index > 0 ? <Button className="gt-wizard__back" variant="secondary" onClick={() => goTo(index - 1)}>Back</Button> : null}
        {isLast
          ? <Button variant="primary" onClick={finish} loading={saving} loadingLabel={finishBusyLabel} disabled={readOnly} title={readOnly ? readOnlyReason : undefined}>{finishLabel}</Button>
          : <Button variant="primary" onClick={next} iconRight={<Icon name="ChevronRight" size={16} aria-hidden="true" />}>Next</Button>}
      </div>
      {note && container === 'dialog' ? <p className="gt-wizard__note"><Icon name="Info" size={14} aria-hidden="true" /><span>{note}</span></p> : null}
    </div>
  );

  const confirms = (
    <>
      <ConfirmDialog open={confirm === 'leave'} portal={portal} destructive title="Discard what you've entered?"
        message="Your answers on every step will be lost. Nothing has been saved yet."
        confirmLabel="Discard" cancelLabel="Keep editing"
        onConfirm={() => { setConfirm(null); onCancel?.(); }} onCancel={() => setConfirm(null)} />
      {secondaryAction && secondaryAction.confirm ? (
        <ConfirmDialog open={confirm === 'secondary'} portal={portal} title={secondaryAction.confirm.title}
          message={secondaryAction.confirm.message} confirmLabel={secondaryAction.confirm.confirmLabel || secondaryAction.label} cancelLabel="Keep editing"
          onConfirm={() => { setConfirm(null); run(() => secondaryAction.onClick?.(draft)); }} onCancel={() => setConfirm(null)} />
      ) : null}
    </>
  );

  const asideNode = aside ? aside(ctx) : null;
  const cls = ['gt-wizard', `gt-wizard--${container}`, asideNode && 'gt-wizard--with-aside', className].filter(Boolean).join(' ');

  if (container === 'dialog') {
    return (
      <>
        <Modal open={open} onClose={leave} title={title} subtitle={description} size={modalSize} portal={portal} closeDisabled={saving}
          tabs={<div className={cls}>{stepper}</div>} footer={<div className={cls} style={{ width: '100%' }}>{foot}</div>}>
          <div className={cls} ref={rootRef}>{body}</div>
        </Modal>
        {confirms}
      </>
    );
  }
  return (
    <section className={cls} ref={rootRef} aria-label={typeof title === 'string' ? title : undefined}>
      <header className="gt-wizard__head">
        <h2 className="gt-wizard__title">{title}</h2>
        {description ? <p className="gt-wizard__description">{description}</p> : null}
        {stepper}
      </header>
      <div className="gt-wizard__main">
        {body}
        {asideNode ? (
          <aside className="gt-wizard__aside" aria-label={asideTitle || 'More about this flow'}>
            {asideTitle ? <p className="gt-wizard__aside-title">{asideTitle}</p> : null}
            {asideNode}
          </aside>
        ) : null}
      </div>
      {foot}
      {note ? <p className="gt-wizard__note"><Icon name="Info" size={14} aria-hidden="true" /><span>{note}</span></p> : null}
      {confirms}
    </section>
  );
}

/** The Review step: every step's answers as they will be saved, with a link back to the step. */
export function WizardReview({ steps, draft, onEdit }) {
  const groups = steps.filter((s) => s.summary);
  return (
    <div className="gt-wizard-review">
      {groups.map((s) => (
        <section key={s.id} className="gt-wizard-review__group" aria-label={s.label}>
          <div className="gt-wizard-review__head">
            <h4 className="gt-wizard-review__step">{s.label}</h4>
            <Button size="sm" variant="ghost" onClick={() => onEdit(s.id)} aria-label={`Edit ${s.label}`}>Edit</Button>
          </div>
          <dl className="gt-wizard-review__list">
            {s.summary(draft).map((row) => {
              const blank = row.value == null || row.value === '' || (Array.isArray(row.value) && !row.value.length);
              return (
                <React.Fragment key={row.label}>
                  <dt className="gt-wizard-review__term">{row.label}</dt>
                  <dd className={`gt-wizard-review__value${blank ? ' gt-wizard-review__value--blank' : ''}`}>
                    {blank ? <><span aria-hidden="true">{BLANK}</span><span className="gt-visually-hidden">Left blank</span></> : Array.isArray(row.value) ? row.value.join(', ') : row.value}
                  </dd>
                </React.Fragment>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
