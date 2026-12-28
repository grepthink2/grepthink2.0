/**
 * What the four marks of a text read as, for MarkdownText's `marks="inline"` and for the MarkdownField that edits
 * them. It is the renderer's own reading, so what is edited is what shows.
 */
import ReactMarkdown from 'react-markdown';
import { isHttpLink } from '@/lib/links';
import { escapeForInline } from './inlineMarks';

/** The part of a Markdown tree this reads. */
interface Node {
  type: string;
  value?: string;
  url?: string;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

/** A character that shows, or a space, and the marks on it. */
export interface InlineChar {
  /** What shows. */
  char: string;
  /** How it was typed: "\*" for a star that is not a mark. */
  typed: string;
  /** Where it was typed. */
  from: number;
  to: number;
  /** The marks as they were typed, "**" or "__", and "*" or "_". */
  bold?: string;
  italics?: string;
  code?: true;
  /** One object for each link: two links side by side are two. */
  link?: { end: string };
}

export interface InlineParagraph {
  from: number;
  to: number;
  chars: InlineChar[];
}

const PUNCTUATION = /[!-/:-@[-`{-~]/;

/**
 * A remark plugin: a link whose address is not http(s) shows as typed, and so does one with no words. An address
 * the reader cannot open would otherwise vanish behind its words.
 */
export function onlyHttpLinks(markdown: string) {
  const { at } = escapeForInline(markdown);
  const typed = markdown.replace(/\r\n?/g, '\n');
  const text = (start: number, end: number): Node => ({
    type: 'text',
    value: typed.slice(at[start], at[end]),
    position: { start: { offset: start }, end: { offset: end } },
  });
  const visit = (node: Node) => {
    node.children = node.children?.flatMap((child) => {
      visit(child);
      if (child.type !== 'link') return [child];
      const start = child.position?.start.offset ?? 0;
      const end = child.position?.end.offset ?? 0;
      const words = child.children ?? [];
      const wordsEnd = words[words.length - 1]?.position?.end.offset;
      if (wordsEnd === undefined || typed[at[start]] !== '[') return [text(start, end)];
      if (isHttpLink(child.url ?? '')) return [child];
      return [text(start, start + 1), ...words, text(wordsEnd, end)];
    });
  };
  return () => visit;
}

/** The paragraphs of a text (its line ends "\n"), and every character of them with its marks. */
export function readInline(markdown: string): InlineParagraph[] {
  const escaped = escapeForInline(markdown);
  let root: Node = { type: 'root' };
  // The renderer without its result: a plugin after the others sees the tree they leave.
  ReactMarkdown({
    children: escaped.text,
    remarkPlugins: [onlyHttpLinks(markdown), () => (tree: Node) => { root = tree; }],
  });
  const place = (node: Node) => ({
    from: escaped.at[node.position?.start.offset ?? 0],
    to: escaped.at[node.position?.end.offset ?? 0],
  });

  const walk = (node: Node, marks: Partial<InlineChar>, chars: InlineChar[]) => {
    const { from, to } = place(node);
    let inside = marks;
    if (node.type === 'strong') inside = { ...marks, bold: markdown.slice(from, from + 2) };
    else if (node.type === 'emphasis') inside = { ...marks, italics: markdown[from] };
    else if (node.type === 'link') {
      const words = node.children ?? [];
      inside = { ...marks, link: { end: markdown.slice(place(words[words.length - 1]).to, to) } };
    } else if (node.type === 'inlineCode') {
      let ticks = 0;
      while (markdown[from + ticks] === '`') ticks += 1;
      for (let i = from + ticks; i < to - ticks; i += 1) {
        chars.push({ ...marks, code: true, char: markdown[i], typed: markdown[i], from: i, to: i + 1 });
      }
      return;
    } else if (!node.children) {
      for (let i = from; i < to;) {
        const escape = markdown[i] === '\\' && i + 1 < to && PUNCTUATION.test(markdown[i + 1]);
        const end = i + (escape ? 2 : 1);
        chars.push({ ...marks, char: markdown[end - 1], typed: markdown.slice(i, end), from: i, to: end });
        i = end;
      }
      return;
    }
    for (const child of node.children ?? []) walk(child, inside, chars);
  };

  return (root.children ?? []).map((node) => {
    const chars: InlineChar[] = [];
    walk(node, {}, chars);
    return { ...place(node), chars };
  });
}

/** Whether the text has one of the four marks, so that it reads differently from how it was typed. */
export function hasInlineMark(markdown: string): boolean {
  if (!/[*_`[]/.test(markdown)) return false;
  return readInline(markdown.replace(/\r\n?/g, '\n')).some(({ chars }) =>
    chars.some((c) => c.bold || c.italics || c.code || c.link));
}
