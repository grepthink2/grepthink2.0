/** What differs between the published blocks and the draft, and which of it answers already given depend on. */
import { isQuestion, nameOf, range } from './blocks';
import { KIND_LABEL, ROLE_LABEL } from './labels';
import type { Block, Change, QuestionBlock } from './types';
import { listOf, plural } from './words';

/** The options as they are published: a blank one is not. */
const optionsOf = (b: QuestionBlock) => (b.options ?? []).map((o) => ({ ...o, label: o.label.trim() })).filter((o) => o.label);
const labels = (b: QuestionBlock) => optionsOf(b).map((o) => o.label).join(', ');
const roles = (b: QuestionBlock) => [...(b.answered_by ?? [])].sort().join();
/** The options whatever their order, which no answer depends on. */
const optionSet = (b: QuestionBlock) => JSON.stringify(optionsOf(b).map((o) => [o.id, o.label]).sort());

/** What a block says and no answer depends on. Settings left over from another kind, and spaces around a text, are not part of it. */
function words(b: Block): string {
  if (b.kind === 'section') return b.intro_md.trim();
  if (b.kind === 'text') return b.body_md.trim();
  if (b.kind === 'evidence') return b.source;
  return JSON.stringify([
    b.guidelines_md.trim(), (b.team_note_md ?? '').trim(), b.required,
    b.kind === 'short_answer' || b.kind === 'long_answer' ? (b.placeholder ?? '').trim() : '',
    b.kind === 'number' ? (b.unit ?? '').trim() : '',
    b.kind === 'choice' ? optionsOf(b).map((o) => o.id) : [],
  ]);
}

/** How the answer's shape changed, with the words for "answered when …"; null when it did not. */
function reshaped(p: QuestionBlock, b: QuestionBlock): Pick<Change, 'change' | 'line'> | null {
  if (p.kind !== b.kind) return { change: 'kind', line: `when it was a ${KIND_LABEL[p.kind]}` };
  if (b.kind === 'number' && (p.min !== b.min || p.max !== b.max || p.step !== b.step)) {
    return { change: 'range', line: `when it was ${range(p)}` };
  }
  if (b.kind === 'choice' && optionSet(p) !== optionSet(b)) return { change: 'options', line: `when the options were ${labels(p)}` };
  if (b.kind === 'choice' && Boolean(p.multiple) !== Boolean(b.multiple)) {
    return { change: 'options', line: `when they could pick ${p.multiple ? 'several' : 'one'}` };
  }
  if (p.asked !== b.asked) return { change: 'asked', line: `when it was asked ${p.asked === 'once' ? 'once' : 'for each team member'}` };
  if (roles(p) !== roles(b)) {
    return { change: 'answered_by', line: `when ${listOf((p.answered_by ?? []).map((r) => `the ${ROLE_LABEL[r]}`))} answered it` };
  }
  return null;
}

/** One entry for each block that differs, in the draft's order, then the removed ones. None before a first publish. */
export function changesOf(published: Block[] | null, draft: Block[], answersByBlock: Record<string, number>): Change[] {
  if (!published) return [];
  const out: Change[] = [];
  const add = (b: Block, rest: Pick<Change, 'change' | 'was' | 'line'>) =>
    out.push({ id: b.id, name: nameOf(b), teams: answersByBlock[b.id] ?? 0, ...rest });
  draft.forEach((b) => {
    const p = published.find((x) => x.id === b.id);
    if (!p) {
      add(b, { change: 'added' });
      return;
    }
    const shape = isQuestion(p) && isQuestion(b) ? reshaped(p, b) : null;
    if (shape) add(b, { ...shape, was: p });
    else if (b.kind !== 'evidence' && nameOf(p) !== nameOf(b)) add(b, { change: 'reworded', was: p });
    else if (words(p) !== words(b)) add(b, { change: 'edited', was: p });
  });
  published.filter((p) => !draft.some((b) => b.id === p.id)).forEach((p) => add(p, { change: 'removed', was: p }));
  return out;
}

/** Whether the blocks both have stand in another order. A move alone must still be publishable. */
export function orderChanged(published: Block[] | null, draft: Block[]): boolean {
  if (!published) return false;
  const shared = (blocks: Block[], other: Block[]) => blocks.map((b) => b.id).filter((id) => other.some((x) => x.id === id));
  return shared(published, draft).join() !== shared(draft, published).join();
}

const TOUCHES: Change['change'][] = ['kind', 'range', 'options', 'asked', 'answered_by', 'removed'];

/** Whether answers already given were given to something this change replaces. */
export const touches = (c: Change): boolean => c.teams > 0 && TOUCHES.includes(c.change);

/** "2 blocks added, 1 reworded, 1 removed, order changed"; '' when nothing differs. */
export function changesInWords(changes: Change[], orderChanged: boolean): string {
  const n = (...kinds: Change['change'][]) => changes.filter((c) => kinds.includes(c.change)).length;
  const counted: [number, string][] = [
    [n('added'), 'added'],
    [n('reworded'), 'reworded'],
    [n('kind', 'range', 'options', 'asked', 'answered_by', 'edited'), 'changed'],
    [n('removed'), 'removed'],
  ];
  const parts = counted.filter(([k]) => k > 0).map(([k, word], i) => `${i ? k : plural(k, 'block')} ${word}`);
  if (orderChanged) parts.push('order changed');
  return parts.join(', ');
}
