// @vitest-environment node
// A field that a feature draws itself shows one focus mark, not its own border colour inside the global ring.
import { describe, expect, it } from 'vitest';
import { cssOf, rulesOf, sourceFiles } from './stylesheets.mjs';

/** Folders whose fields still wait for the fix; take one out when it has it. */
const WAITING = ['features/app/components/Roster/'];

/** The `:focus` and `:focus-within` rules that colour a border and leave the global ring outside it. */
function twoMarks(css) {
  return rulesOf(css)
    .filter(({ selector, body }) =>
      /:focus(?!-visible)/.test(selector) && !/:not\([^)]*:focus/.test(selector)
      && /border(-bottom)?-color:/.test(body) && !/box-shadow:/.test(body))
    .map(({ selector }) => selector);
}

describe('a field shows one focus mark', () => {
  it('finds a border colour with no box-shadow, and nothing else', () => {
    expect(twoMarks('.a:focus { outline: none; border-color: red; }')).toEqual(['.a:focus']);
    expect(twoMarks('.a:focus { border-color: red; box-shadow: 0 0 0 2px red; }')).toEqual([]);
    expect(twoMarks('.a:hover:not(.b, :focus-within) { border-color: red; }')).toEqual([]);
  });

  it('holds in every feature stylesheet', { timeout: 60_000 }, () => {
    const files = sourceFiles('features', (name) => name.endsWith('.scss') && !name.startsWith('_'))
      .filter((f) => !WAITING.some((folder) => f.startsWith(folder)));
    expect(files.length).toBeGreaterThan(50);
    const found = files.flatMap((f) => twoMarks(cssOf(f)).map((s) => `${f}: ${s}`));
    expect(found).toEqual([]);
  });
});
