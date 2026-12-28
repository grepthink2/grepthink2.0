/** What would start a heading, a quote, a list, a rule, a table's second row or a definition. */
const STARTS = /^(#{1,6}(?:\s|$)|>|[-+*](?:\s|$)|=+\s*$|-{2,}|:-|\[[^\]]+\]:|([*_])(?:\s*\2){2,}\s*$)/;

/** Inline code and bare addresses, where a backslash would show. */
const AS_IS = /(`[^`]+`|https?:\/\/[^\s)]+)/;

const plain = (text: string) => text.replace(/~/g, '\\~').replace(/\|/g, '\\|').replace(/!\[/g, '!\\[');

/**
 * Leaves the four marks (bold, italics, inline code, links) and paragraphs; whatever else Markdown would read
 * is escaped, so it shows as typed.
 */
export const fourMarks = (md: string): string =>
  md.split('\n').map((line) => line.trimStart()
    .replace(/```/g, '\\`\\`\\`')
    .split(AS_IS).map((part, i) => (i % 2 ? part : plain(part))).join('')
    .replace(STARTS, '\\$1')
    .replace(/^(\d+)([.)](?:\s|$))/, '$1\\$2')).join('\n');
