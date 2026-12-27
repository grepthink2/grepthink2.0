// @vitest-environment node
// A field that a feature draws itself shows one focus mark, not its own border colour inside the global ring.
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compile } from 'sass';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../src', import.meta.url));

/** Folders whose fields still wait for the fix; take one out when it has it. */
const WAITING = ['features/app/components/Roster/'];

const ALIASES = { '@styles/': 'styles/', '@components/': 'components/', '@features/': 'features/', '@assets/': 'assets/', '@/': '' };
const importers = [{
  findFileUrl(url) {
    const alias = Object.keys(ALIASES).find((a) => url.startsWith(a));
    return alias ? pathToFileURL(join(SRC, ALIASES[alias], url.slice(alias.length))) : null;
  },
}];

/** The `:focus` and `:focus-within` rules that colour a border and leave the global ring outside it. */
function twoMarks(css) {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selector, body]) =>
      /:focus(?!-visible)/.test(selector) && !/:not\([^)]*:focus/.test(selector)
      && /border(-bottom)?-color:/.test(body) && !/box-shadow:/.test(body))
    .map(([, selector]) => selector.trim().replace(/\s+/g, ' '));
}

describe('a field shows one focus mark', () => {
  it('finds a border colour with no box-shadow, and nothing else', () => {
    expect(twoMarks('.a:focus { outline: none; border-color: red; }')).toEqual(['.a:focus']);
    expect(twoMarks('.a:focus { border-color: red; box-shadow: 0 0 0 2px red; }')).toEqual([]);
    expect(twoMarks('.a:hover:not(.b, :focus-within) { border-color: red; }')).toEqual([]);
  });

  it('holds in every feature stylesheet', { timeout: 60_000 }, () => {
    const files = readdirSync(join(SRC, 'features'), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && f.name.endsWith('.scss') && !f.name.startsWith('_'))
      .map((f) => relative(SRC, join(f.parentPath, f.name)).replaceAll('\\', '/'))
      .filter((f) => !WAITING.some((folder) => f.startsWith(folder)));
    expect(files.length).toBeGreaterThan(50);
    const found = files.flatMap((f) => twoMarks(compile(join(SRC, f), { importers, quietDeps: true }).css).map((s) => `${f}: ${s}`));
    expect(found).toEqual([]);
  });
});
