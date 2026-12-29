import React from 'react';
import { Alert, Badge, Button, Dropdown, Fold, Icon, IconButton, Input, Menu, MenuItem, OrderControls, Popover, SegmentedControl, Select, Textarea, Toggle } from '@gt/kit';
import { MarkdownField } from './MarkdownField.jsx';
import { Evidence } from './Answer.jsx';
import { KIND, KIND_ICON, ROLE, ROLES, SOURCES, data, errorsOf, evidenceFor, isQuestion, listOf, nameOf, newId, optionErrors, range, touches, withKind } from './model.js';

const icon = (name, size = 16) => <Icon name={name} size={size} aria-hidden="true" />;

/** Who answers: one, two or all three. The last one cannot be taken off. */
export function AnsweredBy({ value, onChange, label = 'Answered by', empty }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onClose={() => setOpen(false)} padded={false}
      anchor={<Button size="sm" variant="outline" aria-haspopup="menu" aria-expanded={open} aria-label={`${label}: ${value.map((r) => ROLE[r]).join(', ') || empty}`} iconRight={icon('ChevronDown', 14)} onClick={() => setOpen(!open)}>{value.map((r) => ROLE[r]).join(', ') || empty}</Button>}>
      <Menu ariaLabel={label} autoFocus>
        {ROLES.map((r) => (
          <MenuItem key={r} checked={value.includes(r)} disabled={value.length === 1 && value[0] === r}
            onSelect={() => onChange(ROLES.filter((x) => (x === r ? !value.includes(r) : value.includes(x))))}>{ROLE[r]}</MenuItem>
        ))}
      </Menu>
    </Popover>
  );
}

function Options({ block, set, error }) {
  const list = React.useRef(null);
  const wrong = error && optionErrors(block.options);
  const change = (options) => set({ options });
  const swap = (i, dir) => { const next = [...block.options]; const j = i + (dir === 'up' ? -1 : 1); [next[i], next[j]] = [next[j], next[i]]; change(next); };
  const add = () => { change([...block.options, { id: newId(), label: '' }]); requestAnimationFrame(() => list.current?.querySelector('li:last-child input')?.focus()); };
  const full = block.options.length >= data.limits.options_max;
  return (
    <div className="gt-fb-options">
      <div className="gt-fb-options__head">
        <span className="gt-fb-label">Options</span>
        <SegmentedControl size="sm" ariaLabel="How many they may pick" value={block.multiple ? 'several' : 'one'} onChange={(v) => set({ multiple: v === 'several' })} options={[{ value: 'one', label: 'Pick one' }, { value: 'several', label: 'Pick several' }]} />
      </div>
      <ol ref={list}>
        {block.options.map((o, i) => (
          <li key={o.id}>
            <OrderControls inline name={o.label || `option ${i + 1}`} first={i === 0} last={i === block.options.length - 1} onMove={(d) => swap(i, d)} />
            <Input label={`Option ${i + 1}`} hideLabel value={o.label} maxLength={data.limits.option_max} placeholder={`Option ${i + 1}`} error={wrong?.at === o.id ? wrong.message : undefined}
              onChange={(e) => change(block.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)))}
              onKeyDown={(e) => { if (e.key === 'Enter' && !full) { e.preventDefault(); add(); } }} />
            <IconButton size="sm" ariaLabel={`Remove ${o.label || `option ${i + 1}`}`} tooltip="Remove" onClick={() => change(block.options.filter((x) => x.id !== o.id))}>{icon('X', 14)}</IconButton>
          </li>
        ))}
      </ol>
      {wrong && !wrong.at ? <p className="gt-fb-error" role="alert">{icon('CircleAlert', 14)}{wrong.message}</p> : null}
      <Button size="sm" variant="ghost" iconLeft={icon('Plus', 14)} onClick={add} disabled={full}>{full ? `${data.limits.options_max} options is the most` : 'Add an option'}</Button>
    </div>
  );
}

const ASIDE = { number: (b) => (b.min !== undefined ? `Its range, ${range(b)}, is kept` : null), choice: (b) => (b.options?.some((o) => o.label) ? `Its ${b.options.filter((o) => o.label).length} options are kept` : null) };

/** What an edit does to answers already given, said on the block (brief §5.9). */
export function Impact({ change, onUndo }) {
  if (!touches(change)) return null;
  const n = change.teams;
  return (
    <Alert tone="warning" title={`${n} ${n === 1 ? 'team' : 'teams'} answered ${change.line}`} actions={onUndo ? <Button size="sm" variant="outline" onClick={onUndo}>Put it back as it was</Button> : undefined}>
      Their answers stay exactly as given, and are read as from an earlier version.
    </Alert>
  );
}

/**
 * A block that is being worked on, in its own place in the form. Its order is the reader's: the question, the
 * guidelines, the answer; then the note for the team, and one line that says who answers what, and how often.
 */
export function BlockEditor({ block, use, blocks, team, errors: show, change, set, onKind, onUndoChange, onDuplicate, onDelete, onClose, onAddLike, onAddEvidence, order, onSection, focusKey, demo = {} }) {
  const first = React.useRef(null);
  const errors = show ? errorsOf(block) : {};
  const [note, setNote] = React.useState(!!block.team_note_md);
  const [from] = React.useState(block.kind);
  const review = use === 'final_review';
  const readers = review && block.answered_by ? listOf(block.answered_by.map((r) => `the ${ROLE[r]}`)) : 'the students';
  React.useEffect(() => { if (focusKey) { const el = first.current; el?.focus({ preventScroll: true }); el?.setSelectionRange?.(el.value.length, el.value.length); } }, [focusKey]);
  const text = (k) => (e) => set({ [k]: e.target.value });
  const offer = evidenceFor(blocks, block);
  const aside = from !== block.kind && ASIDE[from]?.(block);
  const line = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) onAddLike(); else onClose(true);
  };

  let body;
  if (block.kind === 'section') {
    const items = blocks.length ? blocks.slice(blocks.indexOf(block) + 1) : [];
    const end = items.findIndex((b) => b.kind === 'section');
    const mine = (end < 0 ? items : items.slice(0, end)).filter(isQuestion);
    const same = mine.length && mine.every((b) => String(b.answered_by) === String(mine[0].answered_by)) ? mine[0].answered_by : [];
    body = (
      <>
        <Input ref={first} label="Section title" value={block.title} error={errors.title} maxLength={data.limits.question_max} onChange={text('title')} onKeyDown={line} />
        <MarkdownField label="Introduction" helperText="Shown under the title. Leave it empty if the title says enough." value={block.intro_md} error={errors.intro_md} onChange={(v) => set({ intro_md: v })} />
        {review && mine.length ? <div className="gt-fb-sentence"><span>All {mine.length} questions here are answered by</span><AnsweredBy label="Everything in this section is answered by" value={same} empty="Different people" onChange={onSection} /></div> : null}
      </>
    );
  } else if (block.kind === 'text') {
    body = <MarkdownField textRef={first} label="Text" rows={3} helperText="Your own words. There is nothing to answer." value={block.body_md} error={errors.body_md} onChange={(v) => set({ body_md: v })} />;
  } else if (block.kind === 'evidence') {
    body = (
      <>
        <Select ref={first} label="Show" value={block.source} onChange={text('source')} options={Object.entries(SOURCES).map(([value, s]) => ({ value, label: s.label }))} />
        <div inert=""><Evidence source={block.source} team={team} state={demo.evidence} /></div>
        <p className="gt-fb-hint">Each reviewer sees their own team’s, as it is on the day.</p>
      </>
    );
  } else {
    body = (
      <>
        <Textarea ref={first} className="gt-fb-question" label="Question" rows={1} value={block.question} error={errors.question} maxLength={data.limits.question_max} showCount={block.question.length > 160} onChange={(e) => set({ question: e.target.value.replace(/\n/g, ' ') })} onKeyDown={line} />
        <MarkdownField label="Guidelines" helperText={`Shown under the question, to ${readers}.`} value={block.guidelines_md} error={errors.guidelines_md} onChange={(v) => set({ guidelines_md: v })} linkOpen={demo.link} linkDraft={demo.badLink ? 'example.edu/testing' : ''} />
        {block.kind === 'short_answer' ? <Input label="Placeholder, shown until someone types" value={block.placeholder} onChange={text('placeholder')} /> : null}
        {block.kind === 'long_answer' ? <Textarea className="gt-fb-placeholder" label="Placeholder, shown until someone types" rows={2} value={block.placeholder} onChange={text('placeholder')} /> : null}
        {block.kind === 'number' ? (
          <div>
            <div className="gt-fb-range">
              <Input label="Lowest" inputMode="decimal" value={String(block.min)} onChange={text('min')} />
              <Input label="Highest" inputMode="decimal" value={String(block.max)} onChange={text('max')} />
              <Select label="In steps of" value={String(block.step)} onChange={(e) => set({ step: Number(e.target.value) })} options={data.limits.number_steps.map((n) => ({ value: String(n), label: String(n) }))} />
              <Input label="Unit" optional value={block.unit} placeholder="h, %" onChange={text('unit')} />
            </div>
            {errors.range ? <p className="gt-fb-error" role="alert">{icon('CircleAlert', 14)}{errors.range}</p> : <p className="gt-fb-hint">Reads as “{range(block)}”.</p>}
          </div>
        ) : null}
        {block.kind === 'choice' ? <Options block={block} set={set} error={errors.options} /> : null}
        {review ? (
          <div className={`gt-fb-note gt-fb-note--edit${note ? '' : ' gt-fb-note--none'}`}>
            <Fold open={note}><MarkdownField label="For the team" helperText="Students read this before the review, with the question. They never see your guidelines or the answers." value={block.team_note_md} error={errors.team_note_md} onChange={(v) => set({ team_note_md: v })} /></Fold>
            {note ? null : <Button size="sm" variant="ghost" iconLeft={icon('GraduationCap')} onClick={() => setNote(true)}>Add a note for the team</Button>}
          </div>
        ) : null}
        <div className="gt-fb-sentence">
          {review ? <AnsweredBy value={block.answered_by} onChange={(v) => set({ answered_by: v })} /> : <span className="gt-fb-sentence__who">Students</span>}
          <span>{review && block.answered_by.length > 1 ? 'each give' : review ? 'gives' : 'give'} a</span>
          <Dropdown compact label="Kind" value={block.kind} onChange={(k) => onKind(withKind(block, k))} options={data.block_kinds.filter((k) => !['section', 'text', 'evidence'].includes(k.kind)).map((k) => ({ value: k.kind, label: k.label }))} />
          <Dropdown compact label="Asked" value={block.asked} onChange={(v) => set({ asked: v })} options={data.asked} />
          <Toggle label="Required" checked={block.required} onChange={(e) => set({ required: e.target.checked })} />
        </div>
        {aside ? <p className="gt-fb-hint" role="status">{aside}: choose {KIND[from].label} again and it comes back.</p> : null}
        {offer ? (
          <div className="gt-fb-offer"><span>{icon(KIND_ICON.evidence)} GrepThink holds each team’s {SOURCES[offer].label.toLowerCase()}.</span><Button size="sm" variant="outline" onClick={() => onAddEvidence(offer)}>Show it here</Button></div>
        ) : null}
      </>
    );
  }
  return (
    <div className="gt-fb-open">
      <div className="gt-fb-open__bar">
        {order}
        <span className="gt-fb-open__kind">{icon(KIND_ICON[block.kind])}{KIND[block.kind].label}</span>
        {change?.change === 'added' ? <Badge tone="info" size="sm">New</Badge> : null}
        <IconButton size="sm" ariaLabel={`Duplicate ${nameOf(block)}`} tooltip="Duplicate" onClick={onDuplicate}>{icon('Copy')}</IconButton>
        <IconButton size="sm" variant="danger" ariaLabel={`Delete ${nameOf(block)}`} tooltip="Delete" onClick={onDelete}>{icon('Trash2')}</IconButton>
        <Button size="sm" variant="outline" onClick={() => onClose(true)}>Done</Button>
      </div>
      {change ? <Impact change={change} onUndo={onUndoChange} /> : null}
      {body}
    </div>
  );
}
