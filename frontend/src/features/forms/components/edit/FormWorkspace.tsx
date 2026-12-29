import { useEffect, useMemo, useState } from 'react';
import { Alert } from '@components/Alert/Alert';
import { Button } from '@components/Button/Button';
import { ConfirmDialog } from '@components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { ToastStack } from '@components/Toast/Toast';
import { useToasts } from '@components/Toast/useToasts';
import { useLeaveGuard } from '@features/documents/hooks/useLeaveGuard';
import { api } from '@/lib/api';
import { reasonOf } from '../../hooks/formDraftStore';
import type { useClassTeams } from '../../hooks/useClassTeams';
import { useEvidence } from '../../hooks/useEvidence';
import { useFormDraft } from '../../hooks/useFormDraft';
import { isQuestion, nameOf } from '../../model/blocks';
import { changesInWords, changesOf, orderChanged } from '../../model/changes';
import type { Block, FormUse } from '../../model/types';
import { firstError, type PublishError } from '../../model/validate';
import { NOUN } from '../../model/labels';
import messages from '../../model/messages.json';
import { listOf, plural } from '../../model/words';
import { Editor } from './Editor';
import { FormFacts } from './FormFacts';
import { FormSkeleton } from './FormSkeleton';
import { Head, type FormStatus, type FormView } from './Head';
import { Preview, type Viewer } from './Preview';
import { PublishDialogs, type Ask } from './PublishDialogs';
import './forms.scss';

export interface FormWorkspaceProps {
  formId: string;
  use: FormUse;
  classLine: string;
  classTeams: ReturnType<typeof useClassTeams>;
  /** An assignment's form: the assignment, and what to do once it is published. */
  assignment?: { id: string; published: boolean; dates: string } | null;
  onAssignmentPublished?: () => void;
  /** Whether something here is not saved yet, each time that changes. */
  onDirty: (dirty: boolean) => void;
  /** Another class was picked while something was not saved: the way on to it, and the way back. */
  leaving?: { proceed: () => void; stay: () => void } | null;
}

/** One form: its head, its editor or its preview, and everything asked before it is published. */
export function FormWorkspace({ formId, use, classLine, classTeams, assignment = null, onAssignmentPublished, onDirty, leaving = null }: FormWorkspaceProps) {
  const draft = useFormDraft(formId);
  const { form, blocks, title, published, answersByBlock, filledInBy, saving, dirty, setBlocks, flush } = draft;
  const [openId, setOpenId] = useState<string | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const [view, setView] = useState<FormView>('edit');
  const [viewer, setViewer] = useState<Viewer>('review_ta');
  const [teamId, setTeamId] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  /** Publish was pressed on a form that is not ready: what to say, until it is. */
  const [told, setTold] = useState<'none' | 'errors' | PublishError[] | null>(null);
  /** The form went out and its assignment did not. */
  const [halfway, setHalfway] = useState<{ reason: string; busy: boolean } | null>(null);
  /** Counts the times the page went to a block itself, each with an editor of its own. */
  const [visit, setVisit] = useState(0);
  const [settled, setSettled] = useState(0);
  const toasts = useToasts();
  const { push } = toasts;
  const guard = useLeaveGuard(dirty);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [onDirty, dirty]);
  // Held on the way out, a change does not wait for its turn; once it is saved, the way is free by itself.
  const held = guard.blocked || leaving !== null;
  useEffect(() => {
    if (held) void flush();
  }, [held, flush]);

  const { teams } = classTeams;
  const noun = NOUN[use];
  const team = teams.find((t) => t.id === teamId) ?? teams[0] ?? null;
  // An assignment's form shows nothing GrepThink holds about a team.
  const evidence = useEvidence(use === 'final_review' ? team?.id : undefined, blocks);
  // A student who answers for themself is not asked about themself.
  const people = useMemo(
    () => (use === 'assignment' && filledInBy !== 'team' ? team?.members.slice(1) : team?.members) ?? [],
    [use, filledInBy, team],
  );
  const changes = useMemo(() => changesOf(published, blocks, answersByBlock), [published, blocks, answersByBlock]);

  if (!form) {
    if (!draft.loadError) return <FormSkeleton />;
    return <EmptyState variant="error" titleAs="h2" title={`The ${noun} could not be loaded`} description={draft.loadError} onRetry={draft.reload} />;
  }

  const moved = orderChanged(published, blocks);
  const status: FormStatus = form.status === 'draft' ? 'draft' : changes.length || moved ? 'changed' : 'published';
  const unit = form.answers.unit === 'students' ? 'student' : 'team';
  const wrong = blocks.filter((b) => firstError(b));
  const facts = { published: form.status === 'published', teamPageOn: form.team_page_on, filledInBy };

  const show = (next: FormView) => {
    setOpenId(null);
    setView(next);
    window.scrollTo(0, 0);
  };
  const goTo = (b: Block) => {
    setView('edit');
    setOpenId(b.id);
    setVisit((n) => n + 1);
  };
  const setTeamPage = (on: boolean) => {
    draft.setTeamPage(on).catch((err: unknown) => push('error', `“Show to students” was not changed. ${reasonOf(err)}`));
  };

  /* ── Publishing ── */
  const askToPublish = () => {
    setSeen(new Set(blocks.map((b) => b.id)));
    if (!blocks.some(isQuestion)) {
      setTold('none');
      return;
    }
    if (wrong.length) {
      setTold('errors');
      goTo(wrong[0]);
      return;
    }
    setTold(null);
    setOpenId(null);
    setAsk({ kind: 'publish' });
  };
  const publishAssignment = async (id: string) => {
    setHalfway((h) => (h ? { ...h, busy: true } : h));
    try {
      await api.updateAssignment(id, { status: 'publish' });
      setHalfway(null);
      onAssignmentPublished?.();
      push('success', 'Published');
    } catch (err) {
      setHalfway({ reason: reasonOf(err), busy: false });
    }
  };
  const publish = async () => {
    const wasOut = form.status === 'published';
    if (status !== 'published') {
      const result = await draft.publish();
      if (!result.ok) {
        setAsk(null);
        setTold(result.errors as PublishError[]);
        const first = blocks.find((b) => b.id === result.errors.find((e) => e.block_id)?.block_id);
        if (first) goTo(first);
        return;
      }
    }
    setAsk(null);
    setSettled((n) => n + 1);
    if (assignment && !assignment.published) await publishAssignment(assignment.id);
    else push('success', wasOut ? 'Your changes are published' : 'Published');
  };
  const discard = async () => {
    await draft.discard();
    setAsk(null);
    setOpenId(null);
    setTold(null);
    setSettled((n) => n + 1);
    push('neutral', `Back to the published ${noun}`);
  };

  const rail = (
    <FormFacts
      use={use}
      form={facts}
      blocks={blocks}
      team={team}
      teams={teams}
      teamsFailed={classTeams.failed}
      onTeam={setTeamId}
      onTeamPage={setTeamPage}
      onSeeStudents={() => {
        setViewer('student');
        show('preview');
      }}
    />
  );

  return (
    <>
      <Head
        use={use}
        title={title}
        onTitle={draft.setTitle}
        classLine={classLine}
        status={status}
        changesLine={changesInWords(changes, moved)}
        saving={saving}
        saveError={draft.saveError}
        onRetry={() => {
          draft.retry();
          setSettled((n) => n + 1);
        }}
        onReload={() => {
          setOpenId(null);
          setSettled((n) => n + 1);
          draft.reload();
        }}
        view={view}
        onView={show}
        onPublish={askToPublish}
        onDiscard={() => setAsk({ kind: 'discard' })}
        assignment={assignment}
        filledInBy={filledInBy}
        onFilledInBy={draft.setFilledInBy}
        settled={settled}
      />
      <Alert open={saving === 'stale' && draft.loadError !== null} tone="error" title={`The ${noun} could not be reloaded`}>{draft.loadError}</Alert>
      <Alert
        open={told === 'errors' && wrong.length > 0}
        tone="error"
        title={`${plural(wrong.length, 'block')} to fix before publishing`}
        actions={<Button size="sm" variant="outline" onClick={() => wrong.length && goTo(wrong[0])}>Go to the first</Button>}
      >
        {listOf(wrong.map((b) => `“${nameOf(b)}”`))}.
      </Alert>
      <Alert open={told === 'none' && !blocks.some(isQuestion)} tone="error" title={messages.no_question}>
        There is nothing to answer in this {noun} yet.
      </Alert>
      <Alert open={Array.isArray(told)} tone="error" title={`The ${noun} is not ready to publish`} onDismiss={() => setTold(null)}>
        {Array.isArray(told) ? `${[...new Set(told.map((e) => e.message))].join('. ')}.` : null}
      </Alert>
      <Alert
        open={halfway !== null}
        tone="error"
        title="The form is published. The assignment is not: try again."
        actions={<Button size="sm" variant="outline" loading={halfway?.busy} onClick={() => assignment && void publishAssignment(assignment.id)}>Try again</Button>}
      >
        {halfway?.reason}
      </Alert>
      {view === 'preview' ? (
        <Preview
          use={use}
          title={title}
          form={facts}
          blocks={blocks}
          team={team}
          teams={teams}
          onTeam={setTeamId}
          people={people}
          evidence={evidence}
          viewer={viewer}
          onViewer={setViewer}
          onTeamPage={setTeamPage}
        />
      ) : (
        <Editor
          key={visit}
          goToOpen={visit > 0}
          use={use}
          blocks={blocks}
          setBlocks={setBlocks}
          getBlocks={draft.getBlocks}
          team={team}
          people={people}
          published={published}
          changes={changes}
          answersByBlock={answersByBlock}
          unit={unit}
          openId={openId}
          setOpenId={setOpenId}
          seen={seen}
          setSeen={setSeen}
          toasts={toasts}
          evidence={evidence}
          rail={rail}
          onRemoveAnswered={(block) => setAsk({ kind: 'remove', block })}
        />
      )}
      <PublishDialogs
        ask={ask}
        onClose={() => setAsk(null)}
        onPublish={publish}
        onDiscard={discard}
        onRemove={(block) => {
          setAsk(null);
          setOpenId(null);
          setBlocks((bs) => bs.filter((b) => b.id !== block.id));
          // The line it leaves, once the dialog has let go of the focus.
          requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-put-back="${block.id}"]`)?.focus());
        }}
        use={use}
        title={title}
        status={status}
        blocks={blocks}
        changes={changes}
        orderChanged={moved}
        answers={form.answers}
        answersByBlock={answersByBlock}
        unit={unit}
        teamPageOn={form.team_page_on}
        assignment={assignment}
        filledInBy={filledInBy}
      />
      <ConfirmDialog
        open={held}
        title="Leave before your changes are saved?"
        message="Your last changes are not on the server yet. If you leave now, they may be lost."
        confirmLabel="Leave"
        cancelLabel="Stay"
        destructive
        onConfirm={() => {
          guard.proceed();
          leaving?.proceed();
        }}
        onCancel={() => {
          guard.stay();
          leaving?.stay();
        }}
      />
      <ToastStack toasts={toasts.toasts} onDismiss={toasts.dismiss} />
    </>
  );
}
