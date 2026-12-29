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

/**
 * The options a text names, in its order, each way it can be read: a label may have a comma of its own. The option
 * that is the whole text comes first, and two ways are enough to know that it is not certain.
 */
function optionsIn(text: string, options: { id: string; label: string }[]): string[][] {
  const readings = options.filter((o) => o.label === text).map((o) => [o.id]);
  for (const { id, label } of options) {
    if (readings.length > 1) break;
    if (!text.startsWith(`${label}, `)) continue;
    readings.push(...optionsIn(text.slice(label.length + 2), options.filter((o) => o.id !== id)).map((rest) => [id, ...rest]));
  }
  return readings.slice(0, 2);
}

/** The answer under a question's heading, and whether it can be read in one way only. */
function answerIn(b: QuestionBlock, lines: string[]): { value: AnswerValue; sure: boolean } {
  if (b.kind === 'long_answer') return { value: lines.join('\n').trim() || null, sure: true };
  // One line, whatever stands there: its input holds no more.
  const text = lines.map((l) => l.trim()).filter(Boolean).join(' ');
  if (b.kind !== 'choice') return { value: text || null, sure: true };
  if (!b.multiple) return { value: optionsOf(b).find((o) => o.label === oneLine(text))?.id ?? null, sure: true };
  const readings = optionsIn(oneLine(text), optionsOf(b));
  return { value: readings[0] ?? null, sure: readings.length < 2 };
}

/** The lines of fenced code, by their place. A fence that is never closed is none. */
function fencedIn(lines: string[]): Set<number> {
  const fenced = new Set<number>();
  let open: { mark: string; at: number } | null = null;
  lines.forEach((line, i) => {
    const [, mark, rest] = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (!mark) return;
    if (!open) {
      if (mark[0] === '~' || !rest.includes('`')) open = { mark, at: i };
    } else if (mark.startsWith(open.mark) && !rest.trim()) {
      for (let n = open.at; n <= i; n += 1) fenced.add(n);
      open = null;
    }
  });
  return fenced;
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
  const fenced = fencedIn(lines);
  const parts: { of: Headed | null; lines: string[] }[] = [{ of: null, lines: [] }];
  const read = new Set<number>();
  let certain = true;
  let last = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const line = oneLine(lines[i]);
    // A heading in fenced code is code, though it may also be a prompt's, between two fences left open.
    const unread = fenced.has(i) ? [] : headings.flatMap((h, at) => (h === line && !read.has(at) ? [at] : []));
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
      const { value, sure } = answerIn(b, under);
      if (!sure) certain = false;
      if (!isEmpty(value)) values[keyFor(b)] = value;
    }
    return b ? [headingOf(b), text] : [text];
  }).join('\n');
  return { values, fits: !kept.trim() || (certain && said(kept) === said(write(blocks, values))) };
}

/** The ids of the required questions left empty. */
export const missing = (blocks: Block[], values: AnswerMap): string[] =>
  missingRequired(blocks, values, [], null).map((k) => k.block_id);

/**
 * The ids of the required questions without an answer in a description. When questions of one Section share a heading,
 * an answer under it is as good for each: which one it was written for cannot be told.
 */
export function missingIn(blocks: Block[], markdown: string): string[] {
  const { values } = readBack(blocks, markdown);
  const answered = (b: Block) => !isEmpty(values[keyFor(b)]);
  return missing(blocks, values).filter((id) => {
    const b = blocks.find((x) => x.id === id) as QuestionBlock;
    return !ownerOf(blocks, id)?.items.some((x) => isQuestion(x) && headingOf(x) === headingOf(b) && answered(x));
  });
}
