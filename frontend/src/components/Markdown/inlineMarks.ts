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

interface Bracket {
  /** Where its `[` is in the pieces written so far. */
  at: number;
  image: boolean;
  startsLine: boolean;
}

/** How many backticks stand in a row from `at`. */
function backticksAt(text: string, at: number): number {
  let end = at;
  while (text[end] === '`') end += 1;
  return end - at;
}

function escapeParagraph(text: string): string {
  const out: string[] = [];
  const brackets: Bracket[] = [];
  let lineStart = true;
  let i = 0;
  while (i < text.length) {
    if (lineStart) {
      const end = text.indexOf('\n', i);
      const line = text.slice(i, end === -1 ? undefined : end);
      const fence = BACKTICK_FENCE.exec(line);
      if (fence) {
        out.push('\\`'.repeat(fence[1].length));
        i += fence[1].length;
        lineStart = false;
        continue;
      }
      const block = BLOCK_STARTS.map((start) => start.exec(line)).find(Boolean);
      if (block) {
        const before = block[1].length;
        out.push(line.slice(0, before), '\\', line[before]);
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
      const code = text.slice(i, close < text.length ? close + run : i + run);
      // A line end inside code reads as a space. As a space, it cannot start a block either.
      out.push(code.replace(/\n/g, ' '));
      i += code.length;
    } else if (c === '\\') {
      const next = text[i + 1] ?? '';
      if (PUNCTUATION.test(next)) {
        out.push(c, next);
        i += 2;
      } else {
        // At the end of a line it would be a line break, and not show.
        out.push(next === '\n' ? '\\\\' : c);
        i += 1;
      }
    } else if (c === '!' && text[i + 1] === '[') {
      brackets.push({ at: out.length + 1, image: true, startsLine: false });
      out.push('!', '\\[');
      i += 2;
    } else if (c === '[') {
      brackets.push({ at: out.length, image: false, startsLine });
      out.push(c);
      i += 1;
    } else if (c === ']') {
      const open = brackets.pop();
      // "[note]: https://…" gives an address a name, and would not show.
      const names = !!open?.startsLine && text[i + 1] === ':';
      if (open && names) out[open.at] = '\\[';
      out.push(names || open?.image ? '\\]' : c);
      i += 1;
    } else {
      // "<" opens HTML and <https://…>, except around the address of a link.
      const opens = c === '<' && text.slice(i - 2, i) !== '](';
      out.push(opens || (c === '&' && ENTITY.test(text.slice(i, i + 40))) ? `\\${c}` : c);
      i += 1;
    }
  }
  return out.join('');
}

/** The text with everything but the four marks and paragraphs escaped. */
export function inlineMarks(markdown: string): string {
  return markdown
    .replace(/\r\n?/g, '\n')
    // An indent would make a line code, or part of a list.
    .replace(/^[ \t]+/gm, '')
    .split(/(\n{2,})/)
    .map((part) => (part.startsWith('\n\n') ? part : escapeParagraph(part)))
    .join('');
}

const MARKS = [
  /\*[^\s*](?:[^\n]*?[^\s*])?\*/, // bold and italics
  /(?:^|\W)_[^\s_](?:[^\n]*?[^\s_])?_(?!\w)/,
  /(?:^|\W)__[^\s_](?:[^\n]*?[^\s_])?__(?!\w)/,
  /`[^`]+`/,
  /\[(?:\\.|[^\\\]])+\]\([^)\s]+\)/,
];

/** Whether the text has one of the four marks, so that it reads differently from how it was typed. */
export function hasInlineMark(markdown: string): boolean {
  return MARKS.some((mark) => mark.test(markdown));
}
