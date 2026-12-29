import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Copy, Database, GraduationCap, Trash2 } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Dropdown } from '@components/Dropdown/Dropdown';
import { Fold } from '@components/Fold/Fold';
import { IconButton } from '@components/IconButton/IconButton';
import { Input } from '@components/Input/Input';
import MarkdownField from '@components/MarkdownField/MarkdownField';
import { Select } from '@components/Select/Select';
import { Textarea } from '@components/Textarea/Textarea';
import { Toggle } from '@components/Toggle/Toggle';
import { isQuestion, nameOf, ownerOf, range, withKind } from '../../model/blocks';
import { KIND_ICON, KIND_LABEL, KINDS_OF_USE, ROLE_LABEL, SOURCE_LABEL } from '../../model/labels';
import { LIMITS } from '../../model/limits';
import { evidenceFor } from '../../model/load';
import type {
  Block, Change, EvidenceMap, EvidenceSource, FormUse, Person, QuestionBlock, QuestionKind, Role,
} from '../../model/types';
import { listOf } from '../../model/words';
import { errorsOf } from '../../model/validate';
import { EvidenceCard } from '../read/EvidenceCard';
import { AnsweredBy } from './AnsweredBy';
import { Impact } from './Impact';
import type { Unit } from './Marks';
import { NumberRange } from './NumberRange';
import { Options } from './Options';

const QUESTION_KINDS: QuestionKind[] = ['short_answer', 'long_answer', 'number', 'choice'];
const kindOptions = (use: FormUse) =>
  QUESTION_KINDS.filter((k) => KINDS_OF_USE[use].includes(k)).map((value) => ({ value, label: KIND_LABEL[value] }));
const ASKED: { value: QuestionBlock['asked']; label: string }[] = [
  { value: 'once', label: 'Once' },
  { value: 'each_member', label: 'For each team member' },
];
const SOURCES = (Object.keys(SOURCE_LABEL) as EvidenceSource[]).map((value) => ({ value, label: SOURCE_LABEL[value] }));
const PLACEHOLDER = 'Placeholder, shown until someone types';

/** What of the kind a question had is kept, for when it is chosen again. */
function kept(from: QuestionKind, b: QuestionBlock): string | null {
  if (from === 'number') return `Its range, ${range(b)}, is kept`;
  const options = b.options?.filter((o) => o.label.trim()).length ?? 0;
  if (from === 'choice' && options) return options === 1 ? 'Its option is kept' : `Its ${options} options are kept`;
  return null;
}

export interface BlockEditorProps {
  block: Block;
  use: FormUse;
  blocks: Block[];
  /** The block was left once, or Publish was pressed: what is wrong with it may be said. */
  showErrors: boolean;
  change?: Change;
  unit: Unit;
  onChange: (patch: Partial<Block>) => void;
  onClose: (returnFocus: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** Adds another block of the same kind. */
  onAddLike: () => void;
  onAddEvidence: (source: EvidenceSource) => void;
  /** Sets who answers every question of the Section. */
  onSection: (roles: Role[]) => void;
  onUndoChange: () => void;
  /** Its `OrderControls`. */
  order: ReactNode;
  /** A new value puts focus in the block's first field, or the first with an error. */
  focusKey: number;
  evidence: EvidenceMap;
  teamName: string;
  people: Person[];
}

type PartProps<B extends Block> = Omit<BlockEditorProps, 'block'> & {
  block: B;
  errors: ReturnType<typeof errorsOf>;
  /** Enter in a one-line text closes the block; with Ctrl or Cmd it adds another. */
  onLine: (e: KeyboardEvent) => void;
  /** Goes on the first field. */
  first: (el: HTMLElement | null) => void;
};

function SectionPart({ block, blocks, use, errors, onChange, onSection, onLine, first }: PartProps<Extract<Block, { kind: 'section' }>>) {
  const mine = ownerOf(blocks, block.id)?.items.filter(isQuestion) ?? [];
  const who = (b: QuestionBlock) => [...(b.answered_by ?? [])].sort().join();
  const same = mine.length && mine.every((b) => who(b) === who(mine[0])) ? mine[0].answered_by ?? [] : [];
  return (
    <>
      <Input ref={first} label="Section title" value={block.title} error={errors.title} maxLength={LIMITS.title} onChange={(e) => onChange({ title: e.target.value })} onKeyDown={onLine} />
      <MarkdownField
        label="Introduction"
        helperText="Shown under the title. Leave it empty if the title says enough."
        value={block.intro_md}
        error={errors.intro_md}
        onChange={(intro_md) => onChange({ intro_md })}
      />
      {use === 'final_review' && mine.length ? (
        <div className="fb-sentence">
          <span>{mine.length === 1 ? 'The question here is answered by' : `All ${mine.length} questions here are answered by`}</span>
          <AnsweredBy label="Everything in this section is answered by" value={same} empty="Different people" onChange={onSection} />
        </div>
      ) : null}
    </>
  );
}

function QuestionPart({ block, blocks, use, errors, showErrors, onChange, onAddEvidence, onLine, first }: PartProps<QuestionBlock>) {
  const review = use === 'final_review';
  const describes = use === 'project_description';
  const [from] = useState(block.kind);
  const [noteOpen, setNoteOpen] = useState(Boolean(block.team_note_md));
  const [noteAsked, setNoteAsked] = useState(false);
  const note = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (noteAsked) note.current?.focus();
  }, [noteAsked]);
  const answeredBy = block.answered_by ?? [];
  const readers = review ? listOf(answeredBy.map((r) => (r === 'instructor' ? 'you' : `the ${ROLE_LABEL[r]}`))) : describes ? 'whoever creates a project' : 'the students';
  const aside = from !== block.kind ? kept(from, block) : null;
  const offer = review ? evidenceFor(blocks, block) : null;
  const hasNote = noteOpen || Boolean(block.team_note_md);

  return (
    <>
      <Textarea
        ref={first}
        className="fb-question"
        label="Question"
        autoGrow
        rows={1}
        value={block.question}
        error={errors.question}
        maxLength={LIMITS.question}
        showCount={block.question.length > LIMITS.question * 0.8}
        // One line, whatever is pasted: it is a heading to its reader.
        onChange={(e) => onChange({ question: e.target.value.replace(/\s*[\r\n]+\s*/g, ' ') })}
        onKeyDown={onLine}
      />
      <MarkdownField
        label="Guidelines"
        helperText={`Shown under the question, to ${readers}.`}
        value={block.guidelines_md}
        error={errors.guidelines_md}
        onChange={(guidelines_md) => onChange({ guidelines_md })}
      />
      {block.kind === 'short_answer' ? (
        <Input label={PLACEHOLDER} value={block.placeholder ?? ''} maxLength={LIMITS.placeholder} onChange={(e) => onChange({ placeholder: e.target.value })} />
      ) : null}
      {block.kind === 'long_answer' ? (
        <Textarea
          label={PLACEHOLDER}
          autoGrow
          rows={2}
          value={block.placeholder ?? ''}
          maxLength={LIMITS.placeholder}
          showCount={(block.placeholder ?? '').length > LIMITS.placeholder * 0.8}
          // Cut like a one-line text's: the server takes no draft with a longer one.
          onChange={(e) => onChange({ placeholder: e.target.value.slice(0, LIMITS.placeholder) })}
        />
      ) : null}
      {block.kind === 'number' ? <NumberRange block={block} error={errors.range} onChange={onChange} /> : null}
      {block.kind === 'choice' ? <Options options={block.options} multiple={block.multiple} showErrors={showErrors} onChange={onChange} /> : null}
      {review ? (
        <div className={`fb-note fb-note--edit${hasNote ? '' : ' fb-note--none'}`}>
          <Fold open={hasNote}>
            <MarkdownField
              textareaRef={note}
              label="For the team"
              helperText="Students read this before the review, with the question. They never see your guidelines or the answers."
              value={block.team_note_md ?? ''}
              error={errors.team_note_md}
              onChange={(team_note_md) => onChange({ team_note_md })}
            />
          </Fold>
          {hasNote ? null : (
            <Button
              size="sm"
              variant="ghost"
              iconLeft={<GraduationCap size={16} aria-hidden="true" />}
              onClick={() => {
                setNoteOpen(true);
                setNoteAsked(true);
              }}
            >
              Add a note for the team
            </Button>
          )}
        </div>
      ) : null}
      <div className="fb-sentence">
        {review ? <AnsweredBy value={answeredBy} onChange={(roles) => onChange({ answered_by: roles })} /> : null}
        {!review && !describes ? <span className="fb-sentence__who">Students</span> : null}
        <span>{describes ? 'Answered with a' : `${!review ? 'give' : answeredBy.length > 1 ? 'each give' : 'gives'} a`}</span>
        <Dropdown compact label="Kind" value={block.kind} options={kindOptions(use)} onChange={(kind) => onChange(withKind(block, kind))} />
        {describes ? null : <Dropdown compact label="Asked" value={block.asked} options={ASKED} onChange={(asked) => onChange({ asked })} />}
        <Toggle label="Required" checked={block.required} onChange={(e) => onChange({ required: e.target.checked })} />
      </div>
      {aside ? <p className="fb-hint" role="status">{aside}: choose {KIND_LABEL[from]} again and it comes back.</p> : null}
      {offer ? (
        <div className="fb-offer">
          <span><Database size={16} aria-hidden="true" /> GrepThink holds each team’s {SOURCE_LABEL[offer].toLowerCase()}.</span>
          <Button size="sm" variant="outline" onClick={() => onAddEvidence(offer)}>Show it here</Button>
        </div>
      ) : null}
    </>
  );
}

function Part(props: PartProps<Block>) {
  const { block, errors, onChange, first, evidence, teamName, people } = props;
  if (block.kind === 'section') return <SectionPart {...props} block={block} />;
  if (block.kind === 'text') {
    return (
      <MarkdownField
        textareaRef={first}
        label="Text"
        rows={3}
        helperText="Your own words. There is nothing to answer."
        value={block.body_md}
        error={errors.body_md}
        onChange={(body_md) => onChange({ body_md })}
      />
    );
  }
  if (block.kind === 'evidence') {
    return (
      <>
        <Select ref={first} label="Show" value={block.source} options={SOURCES} onChange={(e) => onChange({ source: e.target.value as EvidenceSource })} />
        <div inert><EvidenceCard source={block.source} data={evidence[block.source]} teamName={teamName} people={people} /></div>
        <p className="fb-hint">Each reviewer sees their own team’s, as it is on the day.</p>
      </>
    );
  }
  return <QuestionPart {...props} block={block} />;
}

/**
 * A block being worked on, in its own place in the form. Its order is its reader's: the question, the guidelines, the
 * answer; then the note for the team, and one line that says who answers what, and how often.
 */
export function BlockEditor(props: BlockEditorProps) {
  const { block, showErrors, change, unit, onClose, onDuplicate, onDelete, onAddLike, onUndoChange, order, focusKey } = props;
  const root = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // Straight to what is wrong, when that may be said.
    const el = root.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? first.current;
    if (!focusKey || !el) return;
    el.focus({ preventScroll: true });
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.setSelectionRange(el.value.length, el.value.length);
  }, [focusKey]);
  const [setFirst] = useState(() => (el: HTMLElement | null) => {
    first.current = el;
  });
  const onLine = (e: KeyboardEvent) => {
    // An Enter that ends an IME composition is the text's.
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) onAddLike();
    else onClose(true);
  };
  const Icon = KIND_ICON[block.kind];
  const name = nameOf(block);

  return (
    <div ref={root} className="fb-open">
      <div className="fb-open__bar">
        {order}
        <span className="fb-open__kind"><Icon size={16} aria-hidden="true" />{KIND_LABEL[block.kind]}</span>
        {change?.change === 'added' ? <Badge tone="info" size="sm">New</Badge> : null}
        <IconButton size="sm" ariaLabel={`Duplicate ${name}`} tooltip="Duplicate" onClick={onDuplicate}><Copy size={16} aria-hidden="true" /></IconButton>
        <IconButton size="sm" variant="danger" ariaLabel={`Delete ${name}`} tooltip="Delete" onClick={onDelete}><Trash2 size={16} aria-hidden="true" /></IconButton>
        <Button size="sm" variant="outline" onClick={() => onClose(true)}>Done</Button>
      </div>
      {change ? <Impact change={change} unit={unit} onUndo={onUndoChange} /> : null}
      <Part {...props} errors={showErrors ? errorsOf(block) : {}} onLine={onLine} first={setFirst} />
    </div>
  );
}
