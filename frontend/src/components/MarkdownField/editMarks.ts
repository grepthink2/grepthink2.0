/**
 * The edits behind MarkdownField's buttons. A mark is changed on characters, not on the stars around them: the
 * paragraph is read as its reader will see it, the selected characters gain or lose the mark, and it is written back.
 * Each result is read again before it is used, so an edit never changes a word that shows, or another mark.
 */
import { readInline, type InlineChar, type InlineParagraph } from '@/components/Markdown/readInline';

export type MarkName = 'bold' | 'italics' | 'code';
type AnyMark = MarkName | 'link';

/** A text, its line ends "\n", and what is selected in it. */
export interface Edit {
  text: string;
  from: number;
  to: number;
}

/** A character as it will be: `selected` stays selected. */
type Char = InlineChar & { selected: boolean };
/** A piece of the written text: a character, or a mark. */
interface Token {
  out: string;
  char?: Char;
}
interface OpenMark {
  mark: AnyMark;
  /** The index after the last character that has it. */
  end: number;
  close: string;
  /** Its opening token. */
  token: Token;
}

/** From the outside in, for marks that end together. Code is always the innermost: nothing is a mark inside it. */
const ORDER: AnyMark[] = ['link', 'bold', 'italics', 'code'];
const WRAP = { bold: { '*': '**', _: '__' }, italics: { '*': '*', _: '_' } } as const;
const isSpace = (c: InlineChar) => /\s/.test(c.char);
const isWord = (c?: InlineChar) => !!c && /[\p{L}\p{N}_]/u.test(c.char);

/** The characters with their marks written around them. */
function write(chars: readonly Char[]): Token[] {
  const tokens: Token[] = [];
  let open: OpenMark[] = [];
  const endOf = (mark: AnyMark, i: number) => {
    let end = i;
    while (end < chars.length && chars[end][mark] && (mark !== 'link' || chars[end].link === chars[i].link)) end += 1;
    return end;
  };
  const closeTo = (count: number) => {
    while (open.length > count) {
      const { mark, close, token } = open.pop() as OpenMark;
      let at = tokens.length;
      if (mark === 'code') {
        // A fence longer than any run of backticks in the code, and a space where one touches it.
        const code = tokens.slice(tokens.indexOf(token) + 1).map((t) => t.out).join('');
        const runs = new Set((code.match(/`+/g) ?? []).map((run) => run.length));
        let ticks = 1;
        while (runs.has(ticks)) ticks += 1;
        const pad = code.startsWith('`') || code.endsWith('`') ? ' ' : '';
        token.out = '`'.repeat(ticks) + pad;
        tokens.push({ out: pad + '`'.repeat(ticks) });
        continue;
      }
      // Bold and italics cannot close after a space.
      while (mark !== 'link' && tokens[at - 1]?.char && isSpace(tokens[at - 1].char as Char)) at -= 1;
      tokens.splice(at, 0, { out: close });
    }
  };

  chars.forEach((char, i) => {
    const wanted = ORDER.filter((mark) => char[mark]);
    // What ends here goes, with everything inside it.
    const ended = open.findIndex((o) => o.end <= i);
    if (ended !== -1) closeTo(ended);
    // Bold and italics cannot open before a space, but for one in code, which its backtick stands before.
    const opens = (mark: AnyMark) =>
      !open.some((o) => o.mark === mark) && (mark === 'link' || mark === 'code' || !!char.code || !isSpace(char));
    const opening = wanted.filter(opens);
    if (opening.length) {
      const ends = new Map(wanted.map((mark) => [mark, endOf(mark, i)]));
      // A link is one piece: a mark that ends inside it closes before it, and opens again in it.
      const link = opening.includes('link') ? ends.get('link') ?? 0 : 0;
      const crossed = open.findIndex((o) => o.end < link);
      if (crossed !== -1) closeTo(crossed);
      // Nothing opens inside code: it closes, and opens again in the new mark.
      const code = open.findIndex((o) => o.mark === 'code');
      if (code !== -1) closeTo(code);
      wanted
        .filter(opens)
        .sort((a, b) => Number(a === 'code') - Number(b === 'code') || (ends.get(b) ?? 0) - (ends.get(a) ?? 0) || ORDER.indexOf(a) - ORDER.indexOf(b))
        .forEach((mark) => {
          const wrap = mark === 'link' ? '[' : mark === 'code' ? '`' : char[mark] as string;
          const token = { out: wrap };
          tokens.push(token);
          open = [...open, { mark, end: ends.get(mark) ?? i, close: mark === 'link' ? char.link?.end ?? '' : wrap, token }];
        });
    }
    tokens.push({ out: char.code ? char.char : char.typed, char });
  });
  closeTo(0);
  return tokens;
}

/** What a reader sees: every character but the spaces, with its marks. */
const seen = (chars: readonly InlineChar[]) =>
  chars.filter((c) => !isSpace(c))
    .map((c) => [c.char, c.bold ? 'b' : '', c.italics ? 'i' : '', c.code ? 'c' : '', c.link?.end ?? ''].join('\u0001'))
    .join('\u0002');

const ESCAPABLE = /[!-/:-@[-`{-~]/;

/**
 * The paragraph written with `change` on its selected characters, or null when Markdown has no way to say it. The
 * plainest way that reads right wins: as it was typed, then with other characters for the mark, then with escapes.
 */
function rewrite(chars: readonly Char[], change: (char: Char, star: '*' | '_') => Char): Token[] | null {
  for (const escapes of [false, true]) {
    for (const star of ['*', '_'] as const) {
      const changed = chars.map((char, i) => {
        const next = char.selected ? change(char, star) : char;
        const near = char.selected || chars[i + 1]?.selected;
        const escaped = escapes && near && !next.code && next.typed.length === 1 && ESCAPABLE.test(next.char);
        return escaped ? { ...next, typed: `\\${next.char}` } : next;
      });
      const tokens = write(changed);
      const read = readInline(tokens.map((t) => t.out).join(''));
      if (read.length === 1 && seen(read[0].chars) === seen(changed)) return tokens;
    }
  }
  return null;
}

/** The characters of a paragraph, the selected ones marked: from the first that is not a space to the last. */
function select({ chars }: InlineParagraph, { from, to }: Edit): Char[] {
  const inside = chars.map((c) => c.from < to && c.to > from);
  const first = chars.findIndex((c, i) => inside[i] && !isSpace(c));
  const last = chars.reduce((at, c, i) => (inside[i] && !isSpace(c) ? i : at), -1);
  return chars.map((c, i) => ({ ...c, selected: first !== -1 && i >= first && i <= last }));
}

/** The selection made wider, to whole pieces: `joined` says which neighbours belong together. */
function widen(chars: readonly Char[], joined: (a: Char, b: Char) => boolean): Char[] {
  const wide = chars.map((c) => ({ ...c }));
  for (let i = 1; i < wide.length; i += 1) if (wide[i - 1].selected && joined(wide[i - 1], wide[i])) wide[i].selected = true;
  for (let i = wide.length - 1; i > 0; i -= 1) if (wide[i].selected && joined(wide[i - 1], wide[i])) wide[i - 1].selected = true;
  return wide;
}

const inOneCode = (a: Char, b: Char) => !!a.code && !!b.code;
const inOneWord = (a: Char, b: Char) => (!isSpace(a) && !isSpace(b)) || inOneCode(a, b);

/** The text with its paragraphs changed by `change`, and the same words selected. The edit itself when none can be. */
function edited(
  edit: Edit, paragraphs: readonly { place: InlineParagraph; chars: Char[] }[], wholeCode: boolean,
  change: (char: Char, star: '*' | '_') => Char,
): Edit {
  let text = '';
  let done = 0;
  let from = -1;
  let to = -1;
  for (const { place, chars } of paragraphs) {
    if (!chars.some((c) => c.selected)) continue;
    const exact = wholeCode ? widen(chars, inOneCode) : chars;
    const tokens = rewrite(exact, change) ?? rewrite(widen(exact, inOneWord), change);
    if (!tokens) continue;
    text += edit.text.slice(done, place.from);
    for (const { out, char } of tokens) {
      if (char?.selected && from === -1) from = text.length;
      text += out;
      if (char?.selected) to = text.length;
    }
    // The spaces after the last word show nowhere, and stay for the next word.
    const typed = edit.text.slice(place.from, place.to);
    done = place.to - (isSpace(chars[chars.length - 1]) ? 0 : typed.length - typed.trimEnd().length);
  }
  return from === -1 ? edit : { text: text + edit.text.slice(done), from, to };
}

/** The empty mark a caret stands in ("**|**"), taken away; null when it stands in none. */
function withoutEmptyMark({ text, from }: Edit, mark: MarkName): Edit | null {
  const wraps = mark === 'code' ? ['`'] : Object.values(WRAP[mark]);
  const wrap = wraps.find((w) => {
    if (!text.slice(0, from).endsWith(w) || !text.startsWith(w, from)) return false;
    let before = 0;
    let after = 0;
    while (text[from - 1 - before] === w[0]) before += 1;
    while (text[from + after] === w[0]) after += 1;
    // Three on each side are bold and italics, two are bold alone.
    return before === after && (mark !== 'italics' || before % 2 === 1);
  });
  if (!wrap) return null;
  const n = wrap.length;
  return { text: text.slice(0, from - n) + text.slice(from + n), from: from - n, to: from - n };
}

/** A press with nothing selected: `run` is the stretch of characters around the caret to press the mark on. */
function atCaret(edit: Edit, mark: MarkName): Edit | { run: Edit } {
  const { text, from } = edit;
  const empty = withoutEmptyMark(edit, mark);
  if (empty) return empty;
  const chars = readInline(text).flatMap((p) => p.chars);
  const right = chars.findIndex((c) => c.from >= from);
  const before = chars.find((c) => c.to === from);
  const after = right !== -1 && chars[right].from === from ? chars[right] : undefined;
  if (before?.[mark] && !after) {
    // At the end of the mark's words, the next ones go after it.
    const wrap = mark === 'code' ? /^`+/.exec(text.slice(from))?.[0] : before[mark];
    if (wrap && text.startsWith(wrap, from)) return { text, from: from + wrap.length, to: from + wrap.length };
  }
  const joined = before && after && before[mark] && after[mark]
    ? (c: InlineChar) => !!c[mark]
    : before?.code && after?.code ? (c: InlineChar) => !!c.code
      : isWord(before) && isWord(after) ? isWord : null;
  if (joined && before && after) {
    let first = chars.indexOf(before);
    let last = chars.indexOf(after);
    while (first > 0 && joined(chars[first - 1]) && chars[first - 1].to === chars[first].from) first -= 1;
    while (last < chars.length - 1 && joined(chars[last + 1]) && chars[last + 1].from === chars[last].to) last += 1;
    return { run: { text, from: chars[first].from, to: chars[last].to } };
  }
  // An empty mark to type in, of other characters than a mark it touches.
  const star = text[from - 1] === '*' || text[from] === '*' ? '_' : '*';
  const wrap = mark === 'code' ? '`' : WRAP[mark][star];
  return { text: text.slice(0, from) + wrap + wrap + text.slice(from), from: from + wrap.length, to: from + wrap.length };
}

/** Puts the mark on the selection, or takes it off when all of it has the mark. */
export function toggleMark(edit: Edit, mark: MarkName): Edit {
  const { text, from, to } = edit;
  if (!text.slice(from, to).trim()) {
    const result = atCaret({ text, from, to: from }, mark);
    if (!('run' in result)) return result;
    const changed = toggleMark(result.run, mark);
    // The caret stays in its word.
    const at = changed.from + Math.min(from - result.run.from, changed.to - changed.from);
    return { text: changed.text, from: at, to: at };
  }
  const paragraphs = readInline(text).map((place) => ({ place, chars: select(place, edit) }));
  const marked = paragraphs.flatMap((p) => p.chars).filter((c) => c.selected && !isSpace(c));
  const off = marked.every((c) => c[mark]);
  return edited(edit, paragraphs, mark !== 'code', (char, star) => {
    if (off) return { ...char, [mark]: undefined };
    return { ...char, [mark]: char[mark] ?? (mark === 'code' ? true : WRAP[mark][star]) };
  });
}

/** The text without the links the selection, or the caret, is on; null when it is on none. */
export function withoutLink(edit: Edit): Edit | null {
  const { from, to } = edit;
  const paragraphs = readInline(edit.text).map((place) => {
    const links = new Set(place.chars.map((c) => c.link).filter((link) => {
      if (!link) return false;
      const words = place.chars.filter((c) => c.link === link);
      const start = words[0].from;
      const end = words[words.length - 1].to;
      return from === to ? from >= start && from <= end : from < end && to > start;
    }));
    return { place, chars: place.chars.map((c) => ({ ...c, selected: !!c.link && links.has(c.link) })) };
  });
  if (!paragraphs.some((p) => p.chars.some((c) => c.selected))) return null;
  const changed = edited(edit, paragraphs, false, (char) => ({ ...char, link: undefined }));
  return changed.text === edit.text ? null : changed;
}

/** The address with the characters that would end it, or the link, percent-encoded. */
const encoded = (address: string) =>
  address.replace(/[()\\<>`]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Links the selection to `address`, or the word "link" put at the caret. */
export function addLink(edit: Edit, address: string): Edit {
  const { text, from, to } = edit;
  const words = text.slice(from, to).trim();
  const target = words ? edit : { text: `${text.slice(0, from)}link${text.slice(from)}`, from, to: from + 4 };
  const link = { end: `](${encoded(address)})` };
  const paragraphs = readInline(target.text).map((place) => ({ place, chars: select(place, target) }));
  const changed = edited(target, paragraphs, true, (char) => ({ ...char, link }));
  return changed.text === target.text ? edit : changed;
}
