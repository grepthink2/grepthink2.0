// The app's stylesheets, compiled, for the tests that read every rule.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compile } from 'sass';

export const SRC = fileURLToPath(new URL('../../src', import.meta.url));

const ALIASES = { '@styles/': 'styles/', '@components/': 'components/', '@features/': 'features/', '@assets/': 'assets/', '@/': '' };
const importers = [{
  findFileUrl(url) {
    const alias = Object.keys(ALIASES).find((a) => url.startsWith(a));
    return alias ? pathToFileURL(join(SRC, ALIASES[alias], url.slice(alias.length))) : null;
  },
}];

/** The files under `src/<folder>` that `keep` accepts by name, as paths from `src`. */
export function sourceFiles(folder, keep) {
  return readdirSync(join(SRC, folder), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && keep(f.name))
    .map((f) => relative(SRC, join(f.parentPath, f.name)).replaceAll('\\', '/'));
}

/** The CSS of a `.scss` or `.css` file, given by its path from `src`. */
export function cssOf(file) {
  const path = join(SRC, file);
  return file.endsWith('.scss') ? compile(path, { importers, quietDeps: true }).css : readFileSync(path, 'utf8');
}

/** The innermost rules of a stylesheet, as `{ selector, body }`, its comments gone. */
export function rulesOf(css) {
  return [...css.replace(/\/\*[\s\S]*?\*\/|@charset[^;]*;/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(([, selector, body]) => ({ selector: selector.trim().replace(/\s+/g, ' '), body }));
}
