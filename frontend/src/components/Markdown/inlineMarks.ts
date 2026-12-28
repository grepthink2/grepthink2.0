/**
 * Markdown cut down to four marks: bold, italics, inline code and links, in paragraphs. MarkdownText's
 * `marks="inline"` renders what this returns, so anything else Markdown would read shows as it was typed.
 */

/** What opens a block at the start of a line; the first group is what stands before the character to escape. */
const BLOCK_STARTS = [
  /^()#{1,6}(?=[ \t]|$)/, // a heading
  /^()>/, // a quote
  /^()[-+*](?=[ \t]|$)/, // a list, or the line under a heading
  /^(\d{1,9})[.)](?=[ \t]|$)/, // a numbered list
  /^()([*_-])(?:[ \t]*\2){2,}[ \t]*$/, // a rule
  /^()(?:=+|-+)[ \t]*$/, // the line under a heading
  /^()~{3}/, // a code fence
];
/** A fence of backticks: nothing else on its line has one, or it is inline code. */
const BACKTICK_FENCE = /^(`{3,})[^`]*$/;
const ENTITY = /^&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][a-z\d]*);/i;
const PUNCTUATION = /[!-/:-@[-`{-~]/;

/** The escaped text, and where each of its characters (and its end) is in the text as typed. */
export interface EscapedText {
  text: string;
  at: number[];
}

/** Characters of the escaped text, and where they were typed. */
interface Piece {
  out: string;
  from: number;
}

interface Bracket {
  /** Its `[` among the pieces. */
  piece: number;
  image: boolean;
  startsLine: boolean;
}

/** How many backticks stand in a row from `at`. */
function backticksAt(text: string, at: number): number {
  let end = at;
  while (text[end] === '`') end += 1;
  return end - at;
}

/** Escapes one paragraph, which starts at `offset` in the text as typed. */
function escapeParagraph(text: string, offset: number): Piece[] {
  const pieces: Piece[] = [];
  const brackets: Bracket[] = [];
  const push = (out: string, at: number) => pieces.push({ out, from: offset + at });
  let lineStart = true;
  /** Where the address of a link would start: after the "](" of its words. */
  let address = -1;
  let i = 0;
  while (i < text.length) {
    if (lineStart) {
      // An indent would make the line code, or part of a list: it goes.
      if (text[i] === ' ' || text[i] === '\t') {
        i += 1;
        continue;
      }
      const end = text.indexOf('\n', i);
      const line = text.slice(i, end === -1 ? undefined : end);
      const fence = BACKTICK_FENCE.exec(line);
      if (fence) {
        for (let k = 0; k < fence[1].length; k += 1) push('\\`', i + k);
        i += fence[1].length;
        lineStart = false;
        continue;
      }
      const block = BLOCK_STARTS.map((start) => start.exec(line)).find(Boolean);
      if (block) {
        const before = block[1].length;
        for (let k = 0; k < before; k += 1) push(line[k], i + k);
        push(`\\${line[before]}`, i + before);
        i += before + 1;
        lineStart = false;
        continue;
      }
    }
    const c = text[i];
    const startsLine = lineStart;
    lineStart = c === '\n';

    if (c === '`') {
      const run = backticksAt(text, i);
      // Inline code ends at the next run of the same length; with none, the run is only characters.
      let close = i + run;
      while (close < text.length && !(text[close] === '`' && backticksAt(text, close) === run)) {
        close += backticksAt(text, close) || 1;
      }
      const end = close < text.length ? close + run : i + run;
      while (i < end) {
        // A line end inside code reads as a space. As a space, it cannot start a block either.
        push(text[i] === '\n' ? ' ' : text[i], i);
        i += 1;
      }
    } else if (c === '\\') {
      const next = text[i + 1] ?? '';
      if (PUNCTUATION.test(next)) {
        push(c, i);
        push(next, i + 1);
        i += 2;
      } else {
        // At the end of a line it would be a line break, and not show.
        push(next === '\n' ? '\\\\' : c, i);
        i += 1;
      }
    } else if (c === '!' && text[i + 1] === '[') {
      brackets.push({ piece: pieces.length + 1, image: true, startsLine: false });
      push('!', i);
      push('\\[', i + 1);
      i += 2;
    } else if (c === '[') {
      brackets.push({ piece: pieces.length, image: false, startsLine });
      push(c, i);
      i += 1;
    } else if (c === ']') {
      const open = brackets.pop();
      // "[note]: https://…" gives an address a name, and would not show.
      const names = !!open?.startsLine && text[i + 1] === ':';
      if (open && names) pieces[open.piece].out = '\\[';
      push(names || open?.image ? '\\]' : c, i);
      if (open && !open.image && text[i + 1] === '(') address = i + 2;
      i += 1;
    } else {
      // "<" opens HTML and <https://…>, except around the address of a link.
      const opens = c === '<' && i !== address;
      push(opens || (c === '&' && ENTITY.test(text.slice(i, i + 40))) ? `\\${c}` : c, i);
      i += 1;
    }
  }
  return pieces;
}

/** The text with everything but the four marks and paragraphs escaped, and where its characters were typed. */
export function escapeForInline(markdown: string): EscapedText {
  const text = markdown.replace(/\r\n?/g, '\n');
  let out = '';
  const at: number[] = [];
  let offset = 0;
  // The odd parts are the blank lines between the paragraphs.
  text.split(/(\n(?:[ \t]*\n)+)/).forEach((part, k) => {
    const pieces = k % 2 ? [{ out: '\n\n', from: offset }] : escapeParagraph(part, offset);
    for (const piece of pieces) {
      out += piece.out;
      for (let n = 0; n < piece.out.length; n += 1) at.push(piece.from);
    }
    offset += part.length;
  });
  at.push(text.length);
  return { text: out, at };
}

/** The text with everything but the four marks and paragraphs escaped. */
export function inlineMarks(markdown: string): string {
  return escapeForInline(markdown).text;
}
