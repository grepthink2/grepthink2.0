// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { hasLedgerMarker } from '../hexLedger.mjs';
import { splitCodeAndComments } from '../ownership.mjs';

const commentsOf = (source, script = false) => splitCodeAndComments(source, { script }).comments;

describe('hasLedgerMarker', () => {
  it('accepts a comment that names the kept colour', () => {
    for (const comment of [
      '// --gt-gray-* step, so left as raw hex.',
      '// custom property — left as the raw hex.',
      '// Kept as a raw hex (not var(--gt-success)).',
      '// No --gt-* soft pair exists for plain gray; left as raw rgba.',
      '// a bespoke 3-tone status palette',
      '// a few values have no --gt-* equivalent and are kept verbatim from the design',
      '// the six are pinned hex copies of the avatar tokens',
    ]) {
      expect(hasLedgerMarker(commentsOf(`${comment}\n$c: #abcdef;\n`)), comment).toBe(true);
    }
  });

  it('reads a marker that a comment wraps across lines', () => {
    const source = '/**\n * The palette predates the tokens and is left\n * as raw hex.\n */\n';
    expect(hasLedgerMarker(commentsOf(source, true))).toBe(true);
    expect(hasLedgerMarker(commentsOf('// left\n// as raw hex\n'))).toBe(true);
  });

  it('does not accept words that are about something other than colour', () => {
    for (const comment of [
      // scrum.scss, about class names
      '// stay diffable (D12 keeps the .gt-* class names verbatim). Only deltas:',
      // routePermissions.ts, about a path
      '/**\n * `decodePath`): a path with a malformed escape is\n * left as it is.\n */',
      '// visually distinct enough to leave as-is.',
      '// left as-is rather than churned as a side effect',
      '// blue tint and stay local.',
      '// kept literal rather than force a near-miss.',
      '// pinned to the top of the panel',
    ]) {
      expect(hasLedgerMarker(commentsOf(`${comment}\n$c: #abcdef;\n`)), comment).toBe(false);
    }
  });

  it('ignores a marker that appears only in code, not in a comment', () => {
    expect(hasLedgerMarker(commentsOf("const note = 'left as raw hex';\n", true))).toBe(false);
  });
});
