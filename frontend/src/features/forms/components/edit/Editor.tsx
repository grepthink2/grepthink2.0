import {
  useEffect, useLayoutEffect, useRef, useState, type Dispatch, type KeyboardEvent, type ReactNode, type SetStateAction,
} from 'react';
import { ChevronDown, ChevronRight, List, Plus, Trash2, Users } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { useReorder } from '@components/hooks/useReorder';
import { IconButton } from '@components/IconButton/IconButton';
import { OrderControls } from '@components/OrderControls/OrderControls';
import { Popover } from '@components/Popover/Popover';
import type { useToasts } from '@components/Toast/useToasts';
import {
  blankBlock, canMove, dropAt, groups, isQuestion, move, nameOf, ownerOf, runs, whereabouts, type Direction, type Group, type Run,
} from '../../model/blocks';
import { KIND_LABEL } from '../../model/labels';
import { LIMITS } from '../../model/limits';
import type {
  Block, BlockKind, Change, EvidenceMap, FormUse, Person, QuestionBlock, SectionBlock, Team,
} from '../../model/types';
import { firstError } from '../../model/validate';
import { plural } from '../../model/words';
import { MemberTable } from '../read/MemberTable';
import { AddMenu, FULL } from './AddMenu';
import { AtRest } from './AtRest';
import { BlockEditor } from './BlockEditor';
import { Marks, type Unit } from './Marks';
import { duplicateOf, keptBefore, landsIn, putBack, sectionIds } from './places';
import { ScoresLocked } from './ScoresLocked';
import { SectionsOutline } from './SectionsOutline';
import { useDragging } from './useDragging';
import { useSectionInView } from './useSectionInView';
import './forms.scss';

export interface EditorProps {
  use: FormUse;
  blocks: Block[];
  setBlocks: (next: Block[] | ((blocks: Block[]) => Block[])) => void;
  /** The blocks as they are now, for an Undo pressed some edits later, in another view even. */
  getBlocks: () => Block[];
  /** The team the form is shown with; null while the class has none. */
  team: Team | null;
  /** Whom its questions "for each team member" are about. */
  people: Person[];
  published: Block[] | null;
  changes: Change[];
  answersByBlock: Record<string, number>;
  /** Whose answers those are. @default 'team' */
  unit?: Unit;
  openId: string | null;
  setOpenId: Dispatch<SetStateAction<string | null>>;
  /** The block that is open as the editor appears takes focus: the page went to it. @default false */
  goToOpen?: boolean;
  /** The blocks whose errors may show: opened and closed again, or all of them once Publish was pressed. */
  seen: ReadonlySet<string>;
  setSeen: Dispatch<SetStateAction<ReadonlySet<string>>>;
  toasts: Pick<ReturnType<typeof useToasts>, 'push' | 'dismiss'>;
  evidence: EvidenceMap;
  /** What stands beside the form, under its Sections. */
  rail: ReactNode;
  /** Asks before a question that has answers goes. */
  onRemoveAnswered: (block: Block) => void;
}

/** What a press on is not a press outside the open block. */
const INSIDE = '[data-open-block], .gt-popover, [role="dialog"], [role="alertdialog"], .gt-toast-stack, .fb-table [data-opens]';
const isInside = (target: EventTarget | null) => target instanceof Element && target.closest(INSIDE) !== null;

const linkOf = (id: string) => `[data-block-id="${id}"] .gt-card__link, [data-opens="${id}"]`;
const without = (set: ReadonlySet<string>, id: string) => new Set([...set].filter((x) => x !== id));
/** Columns need somebody to have a row each: without a team, each is a block like any other. */
const runsFor = (items: Block[], people: Person[]): Run[] => (people.length ? runs(items) : items.map((block) => ({ block })));

/**
 * The editor: the form itself, in one column, each block as its reader will meet it. What moves and adds things stands
 * in the margin, so editing never changes the form's own shape.
 */
export function Editor({
  use, blocks, setBlocks, getBlocks, team, people, published, changes, answersByBlock, unit = 'team', openId, setOpenId,
  goToOpen = false, seen, setSeen, toasts, evidence, rail, onRemoveAnswered,
}: EditorProps) {
  const root = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState('');
  const [moved, setMoved] = useState<string | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [focusKey, setFocusKey] = useState(goToOpen ? 1 : 0);
  const [panel, setPanel] = useState<'sections' | 'about' | null>(null);
  const current = useSectionInView();
  const teamName = team?.name ?? 'The team';
  const gs = groups(blocks);
  const full = blocks.length >= LIMITS.blocks;
  const byId = new Map(changes.map((c) => [c.id, c]));
  const errors: Record<string, string> = {};
  blocks.forEach((b) => {
    const error = seen.has(b.id) && b.id !== openId ? firstError(b) : undefined;
    if (error) errors[b.id] = error;
  });
  useReorder(root, { order: blocks.map((b) => b.id).join(), moved });

  // What takes focus, once the change that calls for it is on the page.
  const focusNext = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    const el = root.current?.querySelector<HTMLElement>(focusNext.current);
    focusNext.current = null;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView?.({ block: 'nearest' });
  });
  // A tall block that closed above it may have taken the one that opens out of the window.
  useEffect(() => {
    if (focusKey) root.current?.querySelector('[data-open-block]')?.scrollIntoView?.({ block: 'nearest' });
  }, [focusKey]);

  const markSeen = (id: string) => setSeen((s) => (s.has(id) ? s : new Set(s).add(id)));
  const close = (returnFocus: boolean) => {
    if (!openId) return;
    markSeen(openId);
    if (returnFocus) focusNext.current = linkOf(openId);
    setOpenId(null);
  };

  // A press outside keeps what was typed and closes the block. It closes on the click, not as the pointer goes down:
  // the page would move under the pointer, and the press would miss what it was on.
  useEffect(() => {
    if (!openId) return undefined;
    let outside = false;
    const down = (e: PointerEvent) => {
      outside = !isInside(e.target);
    };
    const click = (e: MouseEvent) => {
      if (!outside || isInside(e.target)) return;
      setSeen((s) => new Set(s).add(openId));
      setOpenId((id) => (id === openId ? null : id));
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('click', click, true);
    };
  }, [openId, setOpenId, setSeen]);

  const unfold = (next: Block[], id: string) => {
    const owner = ownerOf(next, id)?.section?.id;
    if (owner && owner !== id) setFolded((s) => without(s, owner));
  };
  const open = (id: string) => {
    if (openId && openId !== id) markSeen(openId);
    setOpenId(id);
    setFocusKey((n) => n + 1);
  };

  /* ── Changing the form ── */
  const patch = (id: string, change: Partial<Block>) =>
    setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...change } as Block : b)));
  const insert = (added: Block[], at: number) => {
    setMoved(null);
    setBlocks((bs) => [...bs.slice(0, at), ...added, ...bs.slice(at)]);
  };
  const add = (kind: BlockKind, at: number, asked?: QuestionBlock['asked']) => {
    if (full) {
      toasts.push('info', `${FULL} Delete one to add another.`);
      return;
    }
    const like = blocks.slice(0, at).reverse().find(isQuestion);
    const blank = blankBlock(kind, like, use);
    const block = asked && isQuestion(blank) ? { ...blank, asked } : blank;
    insert([block], at);
    unfold([...blocks.slice(0, at), block, ...blocks.slice(at)], block.id);
    open(block.id);
    setSaid(`${KIND_LABEL[kind]} added`);
  };
  /** Right after the block; after its last block, for a Section. */
  const addLike = (b: Block) => {
    const items = b.kind === 'section' ? ownerOf(blocks, b.id)?.items.length ?? 0 : 0;
    add(b.kind, blocks.indexOf(b) + 1 + items);
  };
  const duplicate = (id: string) => {
    const { copies, at } = duplicateOf(blocks, id);
    if (!copies.length) return;
    if (blocks.length + copies.length > LIMITS.blocks) {
      toasts.push('info', copies.length > 1 ? `${FULL} The copy would add ${copies.length}.` : FULL);
      return;
    }
    insert(copies, at);
    open(copies[0].id);
    setSaid('Duplicated');
  };
  const restore = (was: Block[], id: string) => {
    const next = putBack(was, getBlocks(), id);
    if (next.length > LIMITS.blocks) {
      toasts.push('info', `${FULL} Delete one to put this one back.`);
      return;
    }
    setMoved(null);
    // The button pressed goes with its toast, or with the line it was on.
    focusNext.current = linkOf(id);
    // An editor drawn since takes the focus itself.
    if (!root.current) requestAnimationFrame(() => document.querySelector<HTMLElement>(linkOf(id))?.focus());
    setBlocks((bs) => putBack(was, bs, id));
    setSaid(whereabouts(next, id));
  };
  const remove = (block: Block) => {
    if (answersByBlock[block.id]) {
      onRemoveAnswered(block);
      return;
    }
    const at = blocks.indexOf(block);
    const beside = blocks[at + 1] ?? blocks[at - 1];
    focusNext.current = beside ? linkOf(beside.id) : '.fb-empty button';
    setMoved(null);
    setOpenId(null);
    setBlocks((bs) => bs.filter((b) => b.id !== block.id));
    const toast = toasts.push('neutral', `Deleted “${nameOf(block)}”${block.kind === 'section' ? '. Its blocks stay' : ''}`, {
      actionLabel: 'Undo',
      onAction: () => {
        toasts.dismiss(toast);
        restore(blocks, block.id);
      },
    });
  };

  /* ── Moving ── */
  const place = (next: Block[], id: string) => {
    if (next === blocks) return;
    setMoved(id);
    // An open block that lands in another Section is drawn anew there, and must not take focus as if it had just opened.
    setFocusKey(0);
    setBlocks(next);
    unfold(next, id);
    setSaid(whereabouts(next, id));
  };
  const step = (id: string, direction: Direction) => {
    focusNext.current = `[data-block-id="${id}"] [data-direction="${direction}"]`;
    place(move(blocks, id, direction), id);
  };
  const dragging = useDragging(blocks, (id, before) => place(dropAt(blocks, id, before), id));
  const landing = (id: string | null) => (dragging.lifted && dragging.landsBefore(id) ? (
    <div className="fb-landing" aria-hidden="true">
      <span>{dragging.lifted.kind === 'section' ? `${nameOf(dragging.lifted)} and its blocks` : `Into ${landsIn(blocks, id)}`}</span>
    </div>
  ) : null);
  const nextOf = (id: string) => blocks[blocks.findIndex((b) => b.id === id) + 1]?.id ?? null;
  const order = (b: Block, inline = false) => (
    <OrderControls
      inline={inline}
      name={nameOf(b)}
      first={!canMove(blocks, b.id, 'up')}
      last={!canMove(blocks, b.id, 'down')}
      onMove={(direction) => step(b.id, direction)}
      gripProps={dragging.grip(b.id)}
    />
  );

  const jump = (id: string) => {
    setPanel(null);
    const section = root.current?.querySelector(`[data-section="${id}"]`);
    section?.scrollIntoView?.({ block: 'start' });
    section?.querySelector<HTMLElement>('.gt-card__link')?.focus({ preventScroll: true });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && openId && !e.defaultPrevented) {
      e.preventDefault();
      close(true);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const stops = Array.from(root.current?.querySelectorAll<HTMLElement>('.fb-form .gt-card__link, .fb-form [data-opens]') ?? []);
    const at = stops.indexOf(e.target as HTMLElement);
    const to = at < 0 ? undefined : stops[at + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!to) return;
    e.preventDefault();
    to.focus();
  };

  /* ── Drawing it ── */
  const editor = (b: Block) => (
    <Card selected bordered className="fb-block fb-block--open">
      <BlockEditor
        key={b.id}
        block={b}
        use={use}
        blocks={blocks}
        showErrors={seen.has(b.id)}
        change={byId.get(b.id)}
        unit={unit}
        onChange={(change) => patch(b.id, change)}
        onClose={close}
        onDuplicate={() => duplicate(b.id)}
        onDelete={() => remove(b)}
        onAddLike={() => addLike(b)}
        onAddEvidence={(source) => {
          if (full) {
            toasts.push('info', `${FULL} Delete one to add another.`);
            return;
          }
          const card = { ...blankBlock('evidence', undefined, use), source } as Block;
          focusNext.current = linkOf(card.id);
          insert([card], blocks.indexOf(b) + 1);
          setSaid('Added under the question');
        }}
        onSection={(roles) => {
          const mine = new Set(ownerOf(blocks, b.id)?.items.map((x) => x.id));
          setBlocks((bs) => bs.map((x) => (mine.has(x.id) && isQuestion(x) ? { ...x, answered_by: roles } : x)));
        }}
        onUndoChange={() => {
          const was = byId.get(b.id)?.was;
          if (!was) return;
          setBlocks((bs) => bs.map((x) => (x.id === b.id ? structuredClone(was) : x)));
          setFocusKey((n) => n + 1);
        }}
        order={order(b, true)}
        focusKey={focusKey}
        evidence={evidence}
        teamName={teamName}
        people={people}
      />
    </Card>
  );
  const atRest = (b: Block) => (
    <AtRest
      block={b}
      use={use}
      teamName={teamName}
      people={people}
      alone={team !== null && !people.length}
      evidence={evidence}
      error={errors[b.id]}
      change={byId.get(b.id)}
      answers={answersByBlock[b.id]}
      unit={unit}
      onOpen={() => open(b.id)}
      onDuplicate={() => duplicate(b.id)}
      onDelete={() => remove(b)}
    />
  );
  /** The traces of published blocks that are gone, after the block they followed. */
  const gone = (id: string | null) => changes
    .filter((c) => c.change === 'removed' && published && keptBefore(published, blocks, c.id) === id)
    .map((c) => (
      <div key={c.id} className="fb-gone">
        <span>
          <Trash2 size={16} aria-hidden="true" />
          <span>
            <strong>{c.name}</strong> is removed.{' '}
            {c.teams ? `${plural(c.teams, unit)} answered it: their answers are kept, as from an earlier version.` : 'Nobody had answered it.'}
          </span>
        </span>
        <Button size="sm" variant="outline" data-put-back={c.id} aria-label={`Put back ${c.name}`} onClick={() => published && restore(published, c.id)}>Put it back</Button>
      </div>
    ));
  const between = (last: Block) => (full ? <div className="fb-between" /> : (
    <div className="fb-between"><AddMenu use={use} variant="ghost" onAdd={(kind) => add(kind, blocks.indexOf(last) + 1)} /></div>
  ));

  const row = (b: Block) => (
    <div
      key={b.id}
      className={`fb-row${dragging.lifted?.id === b.id ? ' fb-row--lifted' : ''}`}
      data-block-id={b.id}
      data-reorder-id={b.id}
      data-open-block={openId === b.id ? '' : undefined}
      {...dragging.target(b.id, nextOf(b.id))}
    >
      {landing(b.id)}
      {openId === b.id ? editor(b) : <><span className="fb-margin">{order(b)}</span>{atRest(b)}</>}
      {gone(b.id)}
      {between(b)}
    </div>
  );
  const table = (columns: QuestionBlock[]) => {
    const [head] = columns;
    const last = columns[columns.length - 1];
    const opened = columns.find((b) => b.id === openId);
    return (
      <div key={`table-${head.id}`} className="fb-row fb-row--table" data-reorder-id={`table-${head.id}`} {...dragging.target(head.id, nextOf(last.id))}>
        {landing(head.id)}
        <div className="fb-sheet">
          <div className="fb-sheet__head">
            <span className="fb-what">For each team member, side by side</span>
            <Button size="sm" variant="ghost" iconLeft={<Plus size={14} aria-hidden="true" />} disabled={full} onClick={() => add('number', blocks.indexOf(last) + 1, 'each_member')}>
              Add a column
            </Button>
          </div>
          <MemberTable
            columns={columns}
            people={people}
            openId={openId}
            onOpen={(id) => (openId === id ? close(true) : open(id))}
            marks={Object.fromEntries(columns.map((b) => [b.id, (
              <Marks key={b.id} error={errors[b.id]} change={byId.get(b.id)} answers={answersByBlock[b.id]} unit={unit} />
            )]))}
          />
        </div>
        {opened ? <div data-block-id={opened.id} data-open-block="">{editor(opened)}</div> : null}
        {columns.map((b) => gone(b.id))}
        {between(last)}
      </div>
    );
  };

  const heading = (section: SectionBlock, items: Block[]) => {
    const isFolded = folded.has(section.id);
    const Chevron = isFolded ? ChevronRight : ChevronDown;
    const names = items.slice(0, 4).map(nameOf).join(', ');
    return (
      <div
        className="fb-row fb-row--head"
        data-block-id={section.id}
        data-reorder-id={section.id}
        data-open-block={openId === section.id ? '' : undefined}
        {...dragging.target(section.id, nextOf(section.id))}
      >
        {landing(section.id)}
        {openId === section.id ? editor(section) : (
          <>
            <span className="fb-margin">{order(section)}</span>
            <span className="fb-fold">
              <IconButton
                size="sm"
                ariaLabel={`${isFolded ? 'Unfold' : 'Fold'} ${nameOf(section)}`}
                tooltip={false}
                aria-expanded={!isFolded}
                onClick={() => setFolded((s) => (isFolded ? without(s, section.id) : new Set(s).add(section.id)))}
              >
                <Chevron size={16} aria-hidden="true" />
              </IconButton>
            </span>
            {atRest(section)}
          </>
        )}
        {isFolded ? (
          <p className="fb-folded fb-what">{plural(items.length, 'block')}{items.length ? `: ${names}${items.length > 4 ? '…' : ''}` : ''}</p>
        ) : null}
        {gone(section.id)}
      </div>
    );
  };
  const sheet = ({ section, items }: Group) => {
    const end = blocks.indexOf(items[items.length - 1] ?? section) + 1;
    return (
      <section
        key={section?.id ?? 'opening'}
        className={`fb-section${section && dragging.lifted?.id === section.id ? ' fb-section--lifted' : ''}`}
        data-section={section?.id}
        aria-label={section ? nameOf(section) : 'Before the first section'}
      >
        {section ? heading(section, items) : null}
        {section && folded.has(section.id) ? null : (
          <>
            {runsFor(items, people).map((r) => ('columns' in r ? table(r.columns) : row(r.block)))}
            <div className="fb-section__end"><AddMenu use={use} variant="ghost" full={full} sections={false} onAdd={(kind) => add(kind, end)} /></div>
          </>
        )}
      </section>
    );
  };

  const sections = sectionIds(blocks);
  const allFolded = sections.length > 0 && sections.every((id) => folded.has(id));
  const FoldIcon = allFolded ? ChevronDown : ChevronRight;
  const outline = (
    <>
      <SectionsOutline
        groups={gs}
        current={current}
        onJump={jump}
        errors={errors}
        changes={changes}
        openOwner={openId ? ownerOf(blocks, openId)?.section?.id ?? null : null}
      />
      <Button size="sm" variant="ghost" iconLeft={<FoldIcon size={14} aria-hidden="true" />} onClick={() => setFolded(new Set(allFolded ? [] : sections))}>
        {allFolded ? 'Unfold all' : 'Fold all, to rearrange'}
      </Button>
    </>
  );
  const narrow = (which: 'sections' | 'about', label: string, Icon: typeof List, content: ReactNode) => (
    <Popover
      open={panel === which}
      onClose={() => setPanel(null)}
      anchor={(
        <Button size="sm" variant="outline" iconLeft={<Icon size={14} aria-hidden="true" />} aria-expanded={panel === which} onClick={() => setPanel(panel === which ? null : which)}>
          {label}
        </Button>
      )}
    >
      <div className="fb-narrow__panel">{content}</div>
    </Popover>
  );

  return (
    <div className="fb-editor" ref={root} onKeyDown={onKeyDown}>
      <span className="gt-visually-hidden" role="status">{said}</span>
      <aside className="fb-rail" aria-label="About this form">
        {sections.length ? <nav aria-label="Sections"><span className="fb-label">Sections</span>{outline}</nav> : null}
        {rail}
      </aside>
      <div className="fb-form">
        <div className="fb-narrow">
          {sections.length ? narrow('sections', 'Sections', List, outline) : null}
          {narrow('about', team ? `Shown with ${team.name}` : 'About this form', Users, rail)}
        </div>
        {use === 'final_review' ? <ScoresLocked people={people} /> : null}
        {gone(null)}
        {blocks.length ? gs.map(sheet) : (
          <div className="fb-empty">
            <p>This form is empty. Add its first block, and work down from there.</p>
            <AddMenu use={use} label="Add the first block" onAdd={(kind) => add(kind, 0)} />
          </div>
        )}
        {blocks.length ? (
          <div className="fb-end" {...dragging.target(null, null)}>
            {landing(null)}
            <Button variant="outline" iconLeft={<Plus size={16} aria-hidden="true" />} disabled={full} onClick={() => add('section', blocks.length)}>Add a section</Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
