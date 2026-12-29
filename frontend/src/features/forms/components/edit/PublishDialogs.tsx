import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '@components/ConfirmDialog/ConfirmDialog';
import { useHeld } from '@components/hooks/usePresence';
import { isQuestion, nameOf } from '../../model/blocks';
import { changesInWords, touches } from '../../model/changes';
import { FIXED_SCORES } from '../../model/fixedScores';
import { NOUN } from '../../model/labels';
import { studentsRead } from '../../model/load';
import type { Block, Change, FormUse, Role } from '../../model/types';
import { listOf, plural } from '../../model/words';
import { reasonOf } from '../../hooks/formDraftStore';
import type { FilledInBy } from '../../hooks/useFormDraft';
import type { FormStatus } from './Head';
import type { Unit } from './Marks';

export type Ask = { kind: 'publish' } | { kind: 'discard' } | { kind: 'remove'; block: Block };

export interface PublishDialogsProps {
  ask: Ask | null;
  onClose: () => void;
  /** Each may reject, and its reason then shows in the dialog. */
  onPublish: () => Promise<void>;
  onDiscard: () => Promise<void>;
  onRemove: (block: Block) => void;
  use: FormUse;
  title: string;
  status: FormStatus;
  blocks: Block[];
  changes: Change[];
  orderChanged: boolean;
  /** How many have answered the form, and of how many. */
  answers: { answered: number; total: number };
  answersByBlock: Record<string, number>;
  unit: Unit;
  teamPageOn: boolean;
  /** An assignment's form. */
  assignment?: { published: boolean; dates: string } | null;
  filledInBy?: FilledInBy | null;
}

const READERS: Role[] = ['review_ta', 'meeting_ta', 'instructor'];
const READER: Record<Role, string> = { meeting_ta: 'the Meeting TA', review_ta: 'the Review TA', instructor: 'you' };
const CHANGED: Partial<Record<Change['change'], string>> = { added: 'is new', removed: 'is removed', edited: 'has new text or settings' };

function OneChange({ change: c, unit }: { change: Change; unit: Unit }) {
  const what = c.change === 'reworded' && c.was ? `was “${nameOf(c.was)}”` : CHANGED[c.change] ?? 'changed';
  const answered = touches(c) ? ` ${plural(c.teams, unit)} answered ${c.change === 'removed' ? 'it' : c.line}.` : '';
  return <span><strong>{c.name}</strong> {what}.{answered}</span>;
}

/** What publishing does: who fills the form in from now, and what students read. */
function Tells({ use, status, blocks, changes, orderChanged, answers, unit, teamPageOn, assignment, filledInBy }: PublishDialogsProps) {
  const lines: ReactNode[] = [];
  if (status === 'changed') {
    lines.push(
      <span key="changes">
        {changesInWords(changes, orderChanged)}.
        {answers.answered ? ` What ${plural(answers.answered, unit)} already answered is kept.` : ''}
      </span>,
    );
    if (changes.length) {
      lines.push(<span key="list" className="fb-tell__list">{changes.map((c) => <OneChange key={c.id} change={c} unit={unit} />)}</span>);
    }
  }
  if (use === 'final_review' && status !== 'changed') {
    // The scores are part of what they fill in.
    const roles = READERS.filter((r) => [...FIXED_SCORES, ...blocks].some((b) => isQuestion(b) && b.answered_by?.includes(r)));
    const teams = answers.total ? `on the review page of each of the ${plural(answers.total, 'team')}` : 'on each team’s review page';
    const read = studentsRead(blocks).length;
    lines.push(<span key="who">From now on {listOf(roles.map((r) => READER[r]))} fill it in, {teams}.</span>);
    lines.push(
      <span key="students">
        {!teamPageOn ? '“Show to students” is off: they see nothing of it.'
          : read ? `Students can read “How you’ll be reviewed” at once: ${plural(read, 'question')}, with your notes.`
            : 'Students see nothing yet: no question has a note for the team.'}
      </span>,
    );
  }
  if (use === 'project_description') {
    lines.push(<span key="from">From now on, new projects in this class are described with this template. Projects that exist keep their description.</span>);
  }
  if (use === 'assignment' && assignment && !assignment.published) {
    lines.push(<span key="dates">{filledInBy === 'team' ? 'Each team fills it in once' : 'Each student fills it in'}. {assignment.dates}.</span>);
    lines.push(<span key="link">These are the assignment’s dates. <Link to="/app/modules">Change them in Modules</Link></span>);
  } else if (use === 'assignment' && status === 'draft') {
    lines.push(<span key="who">{filledInBy === 'team' ? 'Each team fills it in once' : 'Each student fills it in'}, while the assignment is open.</span>);
  }
  return <span className="fb-tell">{lines}</span>;
}

/** The questions asked before a form is published, goes back, or loses a question that has answers. */
export function PublishDialogs(props: PublishDialogsProps) {
  const { ask, onClose, onPublish, onDiscard, onRemove, use, title, status, changes, orderChanged, answersByBlock, unit } = props;
  const [error, setError] = useState<string | null>(null);
  // A dialog keeps its words while it leaves.
  const told = useHeld(ask);
  const shownStatus = useHeld(ask ? status : null) ?? status;
  const block = told?.kind === 'remove' ? told.block : null;
  const cancel = () => {
    setError(null);
    onClose();
  };
  const run = (work: () => Promise<void>) => async () => {
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(reasonOf(err));
      throw err;
    }
  };
  return (
    <>
      <ConfirmDialog
        open={ask?.kind === 'publish'}
        title={shownStatus === 'changed' ? 'Publish your changes?' : `Publish “${title.trim() || `Untitled ${NOUN[use]}`}”?`}
        message={<Tells {...props} status={shownStatus} />}
        confirmLabel="Publish"
        busyLabel="Publishing…"
        error={error}
        onConfirm={run(onPublish)}
        onCancel={cancel}
      />
      <ConfirmDialog
        open={ask?.kind === 'discard'}
        destructive
        title="Discard your changes?"
        message={`The ${NOUN[use]} goes back to what is published. ${changesInWords(changes, orderChanged)}: all of it is dropped.`}
        confirmLabel="Discard"
        busyLabel="Discarding…"
        error={error}
        onConfirm={run(onDiscard)}
        onCancel={cancel}
      />
      <ConfirmDialog
        open={ask?.kind === 'remove'}
        destructive
        title={block ? `Remove “${nameOf(block)}”?` : ''}
        message={block ? `${plural(answersByBlock[block.id] ?? 0, unit)} answered it. Their answers are kept, and are read as from an earlier version. Nobody is asked it once you publish.` : ''}
        confirmLabel="Remove"
        onConfirm={() => {
          if (block) onRemove(block);
        }}
        onCancel={cancel}
      />
    </>
  );
}
