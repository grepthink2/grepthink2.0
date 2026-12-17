/**
 * Ledger markers of the hex scan, the first check of `npm run lint:design` (design-adherence.mjs).
 *
 * A file whose comments hold one of these phrases documents a reviewed exception, and every hex
 * literal in it is allowed: the comment is the allowlist. Allowing is file-wide, so each marker
 * names a colour. A bare word such as "left as", "verbatim", "pinned" or "stay local" also turns
 * up in comments about class names, paths and positions ("keeps the .gt-* class names verbatim",
 * "is left as it is", "pinned to the top"), and would clear a file for a reason that has nothing
 * to do with colour.
 */
export const LEDGER_MARKERS = [
  'bespoke',
  'legacy palette',
  'left as raw hex',
  'left as a raw hex',
  'left as the raw hex',
  'kept as a raw hex',
  'left as raw rgba',
  'not tokeniz', // tokenized / tokenised
  'no --gt-* equivalent',
  'no close --gt-*',
  'no gt-* equivalent',
  'predates the design-token',
  'pinned literal',
  'pinned hex',
  'kept verbatim from the design',
];

/**
 * Whether a file's comments (the `comments` half of splitCodeAndComments) carry a ledger marker.
 * A wrapped comment still reads as one phrase: the comment delimiters, the `*` that starts a line
 * of a block comment, and every run of whitespace collapse to a single space, so both
 * `left\n * as raw hex` and `// left\n// as raw hex` match (splitCodeAndComments joins
 * consecutive line comments with a space, not a newline).
 */
export function hasLedgerMarker(comments) {
  const text = comments
    .toLowerCase()
    .replace(/\/\/+|\/\*+|\*+\//g, ' ')
    .replace(/^[ \t]*\*+/gm, ' ')
    .replace(/\s+/g, ' ');
  return LEDGER_MARKERS.some((marker) => text.includes(marker));
}
