/**
 * A project's description from the answers to its class's template, and back. The description is one Markdown text and
 * the only thing that is stored: `### <title>` and its introduction for a Section, `#### <question>` and the answer
 * for a question. What an answer was is known by the heading it stands under.
 */
import { isEmpty, keyOf, missingRequired } from './answers';
import { isQuestion, nameOf, ownerOf } from './blocks';
import type { AnswerMap, AnswerValue, Block, QuestionBlock, SectionBlock } from './types';

type Headed = SectionBlock | QuestionBlock;

/** What stood for an empty prompt in the descriptions Create Project wrote before a class had a template. */
const OLD_TOKENS = /\{\{(?:what_are_you_solving|project_goals|what_you_are_working_on|tech_stack)\}\}/g;

const keyFor = (b: Block) => keyOf({ block_id: b.id, role: null, subject_id: null });
const oneLine = (text: string) => text.trim().replace(/\s+/g, ' ');
const headingOf = (b: Headed) => `${b.kind === 'section' ? '###' : '####'} ${oneLine(nameOf(b))}`;
const isHeaded = (b: Block): b is Headed => b.kind === 'section' || isQuestion(b);
const optionsOf = (b: QuestionBlock) => (b.options ?? []).map((o) => ({ id: o.id, label: oneLine(o.label) })).filter((o) => o.label);

function answerText(b: QuestionBlock, value: AnswerValue | undefined): string {
  if (value === undefined || isEmpty(value)) return '';
  if (b.kind !== 'choice') return String(value).trim();
  const options = optionsOf(b);
  return [value].flat().map((id) => options.find((o) => o.id === id)?.label).filter(Boolean).join(', ');
}

/** Every Section, and the questions that have an answer. */
function write(blocks: Block[], values: AnswerMap): string {
  return blocks.filter(isHeaded).flatMap((b) => {
    if (b.kind === 'section') return [headingOf(b), b.intro_md.trim()];
    const text = answerText(b, values[keyFor(b)]);
    return text ? [headingOf(b), text] : [];
  }).filter(Boolean).join('\n\n');
}

/** The description these answers make; '' when every question is empty. */
export function describe(blocks: Block[], values: AnswerMap): string {
  return blocks.some((b) => isQuestion(b) && answerText(b, values[keyFor(b)])) ? write(blocks, values) : '';
}

/** The options a text names, in its order; null when it says anything else. A label may have a comma of its own. */
function optionsIn(text: string, options: { id: string; label: string }[]): string[] | null {
  for (const { id, label } of options) {
    if (text === label) return [id];
    if (text.startsWith(`${label}, `)) {
      const rest = optionsIn(text.slice(label.length + 2), options.filter((o) => o.id !== id));
      if (rest) return [id, ...rest];
    }
  }
  return null;
}

function answerIn(b: QuestionBlock, lines: string[]): AnswerValue {
  if (b.kind === 'long_answer') return lines.join('\n').trim() || null;
  // One line, whatever stands there: its input holds no more.
  const text = lines.map((l) => l.trim()).filter(Boolean).join(' ');
  if (b.kind !== 'choice') return text || null;
  const picked = optionsIn(oneLine(text), optionsOf(b));
  if (!picked) return null;
  if (b.multiple) return picked;
  return picked.length === 1 ? picked[0] : null;
}

/** How many of `lines` are the introduction, blank ones around it included; 0 when they are something else. */
function introLength(intro: string, lines: string[]): number {
  const expected = intro.split('\n').map(oneLine).filter(Boolean);
  let at = 0;
  for (const line of expected) {
    while (at < lines.length && !lines[at].trim()) at += 1;
    if (at >= lines.length || oneLine(lines[at]) !== line) return 0;
    at += 1;
  }
  return at;
}

/** The lines that say something, for comparing two texts whatever their spacing. */
const said = (text: string) => text.split('\n').map(oneLine).filter(Boolean).join('\n');

/**
 * The answers a description holds. `fits` is false when they would not give the text back (spacing aside), or when its
 * headings do not say for certain which prompt a text is the answer to: going on may then lose or move something.
 */
export function readBack(blocks: Block[], markdown: string): { values: AnswerMap; fits: boolean } {
  const lines = markdown.replace(OLD_TOKENS, '').split(/\r?\n/);
  const headed = blocks.filter(isHeaded);
  const headings = headed.map(headingOf);
  const parts: { of: Headed | null; lines: string[] }[] = [{ of: null, lines: [] }];
  const read = new Set<number>();
  let certain = true;
  let last = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const line = oneLine(lines[i]);
    const unread = headings.flatMap((h, at) => (h === line && !read.has(at) ? [at] : []));
    const at = unread.find((n) => n > last) ?? unread[0];
    if (at === undefined) {
      // A heading like a prompt's that is none, or one that was read already.
      if (/^####(\s|$)/.test(line) || headings.includes(line)) certain = false;
      parts[parts.length - 1].lines.push(lines[i]);
      continue;
    }
    const b = headed[at];
    if (at < last) certain = false;
    if (isQuestion(b) && ownerOf(blocks, b.id)?.items.some((x) => x.id !== b.id && isQuestion(x) && headingOf(x) === line)) certain = false;
    read.add(at);
    last = at;
    const intro = b.kind === 'section' ? introLength(b.intro_md, lines.slice(i + 1)) : 0;
    parts.push({ of: b, lines: lines.slice(i + 1, i + 1 + intro) });
    i += intro;
  }

  const values: AnswerMap = {};
  const kept = parts.flatMap(({ of: b, lines: under }) => {
    const text = under.join('\n');
    if (b && isQuestion(b)) {
      if (!text.trim()) return [];
      const value = answerIn(b, under);
      if (!isEmpty(value)) values[keyFor(b)] = value;
    }
    return b ? [headingOf(b), text] : [text];
  }).join('\n');
  return { values, fits: !kept.trim() || (certain && said(kept) === said(write(blocks, values))) };
}

/** The ids of the required questions left empty. */
export const missing = (blocks: Block[], values: AnswerMap): string[] =>
  missingRequired(blocks, values, [], null).map((k) => k.block_id);
