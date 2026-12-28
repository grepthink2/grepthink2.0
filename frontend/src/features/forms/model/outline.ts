export interface OutlineLine {
  as: 'section' | 'long_answer';
  text: string;
}

/** A bullet or a number, with the space that makes it one: "3.5 hours" is not an item. */
const ITEM = /^\s*(?:[-*•]|\d+[.)])\s+/;
const HEADING = /^\s*#/;

/**
 * A plain reading of pasted text. A line with a # is a Section, and so is an unindented one when others are
 * bulleted, numbered or indented; the rest are questions. In text with no such marks, every line is a question.
 */
export function readOutline(text: string): OutlineLine[] {
  const lines = text.split('\n').filter((l) => l.trim());
  const nested = (l: string) => ITEM.test(l) || /^\s/.test(l);
  const marked = lines.some((l) => HEADING.test(l) || ITEM.test(l) || /^(?:\s{2,}|\t)/.test(l));
  return lines
    .map((l): OutlineLine => ({
      as: marked && (HEADING.test(l) || !nested(l)) ? 'section' : 'long_answer',
      text: l.replace(HEADING.test(l) ? /^\s*#+/ : ITEM, '').trim().replace(/\s*:$/, ''),
    }))
    // A rule, or a bullet with nothing after it, says nothing.
    .filter((l) => /[\p{L}\p{N}]/u.test(l.text));
}
