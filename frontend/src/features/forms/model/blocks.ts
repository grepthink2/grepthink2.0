/** Making, grouping, moving and naming a form's blocks. Every function returns new values; none mutates. */
import { KIND_LABEL, ROLE_LABEL, SOURCE_LABEL } from './labels';
import type { Block, BlockKind, FormUse, QuestionBlock, QuestionKind, SectionBlock } from './types';

export interface Group {
  /** Null for the opening: the blocks before the first Section. */
  section: SectionBlock | null;
  items: Block[];
}

/** A block on its own, or neighbours that stand side by side as one table. */
export type Run = { block: Block } | { columns: QuestionBlock[] };

export type Direction = 'up' | 'down';

export const isQuestion = (b: Block): b is QuestionBlock =>
  b.kind !== 'section' && b.kind !== 'text' && b.kind !== 'evidence';

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** An id for a new block or option. Answers are stored by it, so it never changes afterwards. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return `b-${Array.from(bytes, (n) => ID_CHARS[n % ID_CHARS.length]).join('')}`;
}

/** Gives a question what its kind needs. What the old kind had stays, so choosing it again brings it back. */
export function withKind(b: QuestionBlock, kind: QuestionKind, like?: QuestionBlock): QuestionBlock {
  if (kind === 'number') {
    return {
      ...b, kind,
      min: b.min ?? like?.min ?? 1, max: b.max ?? like?.max ?? 5, step: b.step ?? like?.step ?? 1, unit: b.unit ?? like?.unit ?? '',
    };
  }
  if (kind === 'choice') {
    const options = b.options?.length ? b.options : [{ id: newId(), label: '' }, { id: newId(), label: '' }];
    return { ...b, kind, multiple: b.multiple ?? false, options };
  }
  return { ...b, kind, placeholder: b.placeholder ?? '' };
}

/** An empty block. A question starts like the one above it (`like`): the same people, asked as often. */
export function blankBlock(kind: BlockKind, like: QuestionBlock | undefined, use: FormUse): Block {
  const id = newId();
  if (kind === 'section') return { id, kind, title: '', intro_md: '' };
  if (kind === 'text') return { id, kind, body_md: '' };
  if (kind === 'evidence') return { id, kind, source: 'sprint_report' };
  const b = { id, kind, question: '', guidelines_md: '', required: false, asked: use === 'project_description' ? 'once' : like?.asked ?? 'once' } as QuestionBlock;
  if (use === 'final_review') {
    b.team_note_md = '';
    b.answered_by = like?.answered_by?.length ? [...like.answered_by] : ['review_ta'];
  }
  return withKind(b, kind, like?.kind === kind ? like : undefined);
}

/** The Sections, each with the blocks it owns; the opening first, when there is one. */
export function groups(blocks: Block[]): Group[] {
  const out: Group[] = [];
  blocks.forEach((b) => {
    if (b.kind === 'section') {
      out.push({ section: b, items: [] });
      return;
    }
    if (!out.length) out.push({ section: null, items: [] });
    out[out.length - 1].items.push(b);
  });
  return out;
}

const flat = (gs: Group[]): Block[] => gs.flatMap((g) => (g.section ? [g.section, ...g.items] : g.items));

/** The group a block is in; a Section's own group for a Section. */
export const ownerOf = (blocks: Block[], id: string): Group | undefined =>
  groups(blocks).find((g) => g.section?.id === id || g.items.some((b) => b.id === id));

/** Asked for each member with a small answer: neighbours like this stand side by side. */
export const isColumn = (b: Block): b is QuestionBlock =>
  isQuestion(b) && b.asked === 'each_member' && (b.kind === 'number' || b.kind === 'short_answer');

/** A group's blocks as they are drawn. A column with no neighbour is a block like any other. */
export function runs(items: Block[]): Run[] {
  const out: Run[] = [];
  items.forEach((b) => {
    const last = out[out.length - 1];
    if (!isColumn(b)) out.push({ block: b });
    else if (last && 'columns' in last) last.columns.push(b);
    else out.push({ columns: [b] });
  });
  return out.map((r) => ('columns' in r && r.columns.length === 1 ? { block: r.columns[0] } : r));
}

export function canMove(blocks: Block[], id: string, dir: Direction): boolean {
  const step = dir === 'up' ? -1 : 1;
  const at = blocks.findIndex((b) => b.id === id);
  if (at < 0) return false;
  if (blocks[at].kind === 'section') {
    const gs = groups(blocks);
    // The opening has no heading to change places with.
    return Boolean(gs[gs.findIndex((g) => g.section?.id === id) + step]?.section);
  }
  return at + step >= 0 && at + step < blocks.length;
}

function swapped<T>(list: T[], a: number, b: number): T[] {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/** One place up or down. Past a heading, a block joins the neighbouring Section; a Section takes its blocks along. */
export function move(blocks: Block[], id: string, dir: Direction): Block[] {
  if (!canMove(blocks, id, dir)) return blocks;
  const step = dir === 'up' ? -1 : 1;
  const at = blocks.findIndex((b) => b.id === id);
  if (blocks[at].kind !== 'section') return swapped(blocks, at, at + step);
  const gs = groups(blocks);
  const i = gs.findIndex((g) => g.section?.id === id);
  return flat(swapped(gs, i, i + step));
}

/** Puts a dragged block, or a Section with its blocks, before the block `before`; at the end for null. */
export function dropAt(blocks: Block[], id: string, before: string | null): Block[] {
  const b = blocks.find((x) => x.id === id);
  const owner = ownerOf(blocks, id);
  if (!b || !owner) return blocks;
  const carried = b.kind === 'section' ? flat([owner]) : [b];
  if (carried.some((x) => x.id === before)) return blocks;
  const rest = blocks.filter((x) => !carried.includes(x));
  const at = before === null ? rest.length : rest.findIndex((x) => x.id === before);
  if (at < 0) return blocks;
  return [...rest.slice(0, at), ...carried, ...rest.slice(at)];
}

export function nameOf(b: Block): string {
  if (b.kind === 'section') return b.title.trim() || 'Untitled section';
  if (b.kind === 'text') return KIND_LABEL.text;
  if (b.kind === 'evidence') return SOURCE_LABEL[b.source];
  return b.question.trim() || 'Untitled question';
}

/** Where a block stands, as it is announced after a move: "Testing & CI/CD, 3 of 5 in Code". */
export function whereabouts(blocks: Block[], id: string): string {
  const b = blocks.find((x) => x.id === id);
  const owner = ownerOf(blocks, id);
  if (!b || !owner) return '';
  if (b.kind === 'section') {
    const sections = blocks.filter((x) => x.kind === 'section');
    return `${nameOf(b)}, section ${sections.indexOf(b) + 1} of ${sections.length}`;
  }
  const place = owner.section ? nameOf(owner.section) : 'the opening';
  return `${nameOf(b)}, ${owner.items.indexOf(b) + 1} of ${owner.items.length} in ${place}`;
}

/** A Number's value as it is read: one decimal place where the step has one, "…" where a draft has none yet. */
export const formatNumber = (n: number | null | undefined, step: number | undefined): string =>
  n === undefined || n === null || Number.isNaN(Number(n)) ? '…' : step === 0.1 ? Number(n).toFixed(1) : String(n);

/** "1.0 to 5.0", "0 to 40 h". */
export const range = (b: QuestionBlock): string =>
  `${formatNumber(b.min, b.step)} to ${formatNumber(b.max, b.step)}${b.unit ? ` ${b.unit}` : ''}`;

/** The one quiet line a block at rest has: what it is, how often it is asked, who answers. */
export function summary(b: Block, use: FormUse): string {
  if (!isQuestion(b)) return b.kind === 'section' ? KIND_LABEL.section : `${KIND_LABEL[b.kind]} · nothing to answer`;
  let what = KIND_LABEL[b.kind];
  if (b.kind === 'number') what += `, ${range(b)}`;
  if (b.kind === 'choice') what += b.multiple ? ', several' : ', one';
  return [
    what,
    use === 'project_description' ? '' : b.asked === 'once' ? 'Once' : 'For each team member',
    use === 'final_review' ? (b.answered_by ?? []).map((r) => ROLE_LABEL[r]).join(', ') : '',
    b.required ? 'Required' : '',
  ].filter(Boolean).join(' · ');
}

export const counts = (blocks: Block[]): { sections: number; questions: number } => ({
  sections: blocks.filter((b) => b.kind === 'section').length,
  questions: blocks.filter(isQuestion).length,
});
