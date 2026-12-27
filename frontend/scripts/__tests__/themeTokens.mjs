// The theme's token files, parsed, for the tests beside this file.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const read = (path) => readFileSync(fileURLToPath(new URL(`../../src/${path}`, import.meta.url)), 'utf8');

// The top-level blocks of a token file, each with its declarations in order.
export function blocks(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations = new Map();
    for (const part of match[2].split(';')) {
      const colon = part.indexOf(':');
      if (colon === -1) continue;
      declarations.set(part.slice(0, colon).trim(), part.slice(colon + 1).trim());
    }
    out.push({ prelude: match[1].trim().replace(/\s+/g, ' '), declarations });
  }
  return out;
}

export const colors = blocks(read('styles/tokens/colors.css'));
const [primitives, light, dark, derived] = colors;

// A token's value in a theme, through the primitives, as written in the file.
export function valueIn(theme, name) {
  const scopes = theme === 'dark' ? [primitives, light, dark, derived] : [primitives, light, derived];
  const lookup = (token, seen = new Set()) => {
    if (seen.has(token)) throw new Error(`a cycle through ${token}`);
    let value;
    for (const scope of scopes) if (scope.declarations.has(token)) value = scope.declarations.get(token);
    if (value === undefined) throw new Error(`${token} is not declared`);
    return value.replace(/var\((--[\w-]+)\)/g, (_, inner) => lookup(inner, new Set([...seen, token])));
  };
  return lookup(name);
}
