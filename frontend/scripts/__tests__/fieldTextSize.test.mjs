// @vitest-environment node
// A field's text is 16px or more on phones: iOS zooms the page in on a smaller one, and leaves it zoomed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SRC, cssOf, rulesOf, sourceFiles } from './stylesheets.mjs';

const NO_TEXT = /\btype="(checkbox|radio|range|file|hidden)"/;

/** The opening tags of the fields a person types or picks in: input, select, textarea and contentEditable. */
function fieldTags(tsx) {
  const tags = [];
  for (const { index } of tsx.matchAll(/<[a-z][a-z0-9]*(?=[\s/>])/g)) {
    let depth = 0;
    let end = index + 1;
    for (; end < tsx.length && !(tsx[end] === '>' && depth === 0); end += 1) {
      if (tsx[end] === '{') depth += 1;
      if (tsx[end] === '}') depth -= 1;
    }
    const tag = tsx.slice(index, end);
    if (/^<(input|select|textarea)\b|\scontentEditable(?!="false")/.test(tag) && !NO_TEXT.test(tag)) tags.push(tag);
  }
  return tags;
}

/** The class names in a field's `className`, a conditional one's included. */
function classesOf(tag) {
  const value = tag.match(/\bclassName=("[^"]*"|\{[\s\S]*)/)?.[1] ?? '';
  const literals = value.startsWith('"') ? [value] : value.match(/'[^']*'|"[^"]*"|`[^`]*`/g) ?? [];
  return literals.flatMap((text) => text.match(/[a-zA-Z][\w-]*[_-][\w-]*|\binput[A-Z]\w*/g) ?? []);
}

/** The element a selector styles: its last compound, without what `:not()` rules out. */
const subjectOf = (selector) => selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '').trim().split(/[\s>+~]+(?![^(]*\))/).pop();

const isField = (subject, classes) => !subject.includes('::')
  && (/(^|[(,\s])(input|select|textarea)(?![\w-])/.test(subject)
    || [...subject.matchAll(/\.([\w-]+)/g)].some(([, name]) => classes.has(name)));

/** Whether a `font-size` or `font` value is 16px or more on phones. */
function bigEnough(value) {
  if (/^max\(.*var\(--gt-field-text-min\)\)$|^var\(--gt-(field-text-min|text-(body-lg|h[1-3]|display))\)$/.test(value)) return true;
  const size = value.match(/^([\d.]+)(px|rem)$/);
  return size !== null && Number(size[1]) * (size[2] === 'rem' ? 16 : 1) >= 16;
}

/** The rules that give a field a text under 16px, or one that depends on its parent. */
function smallFields(css, classes) {
  return rulesOf(css).flatMap(({ selector, body }) => {
    const size = [...body.matchAll(/(?:^|[;\s])font(?:-size)?\s*:\s*([^;]+)/g)].pop()?.[1].trim();
    if (size === undefined || bigEnough(size)) return [];
    return selector.split(/,(?![^(]*\))/).map((one) => one.trim())
      .filter((one) => isField(subjectOf(one), classes)).map((one) => `${one} (${size})`);
  });
}

describe("a field's text on phones", () => {
  it('reads the fields and their classes out of the markup', () => {
    const tags = fieldTags(`
      <input type="checkbox" className="a-check" />
      <input type="text" onChange={(e) => set(e.target.value)} className={\`a-field\${bad ? ' a-field--error' : ''}\`} />
      <div className="an-editor" contentEditable onInput={save}>`);
    expect(tags.map(classesOf)).toEqual([['a-field', 'a-field--error'], ['an-editor']]);
  });

  it('finds a small size, an inherited one and one on a tag, and nothing else', () => {
    const small = (css) => smallFields(css, new Set(['a-field']));
    expect(small('.a-field { font-size: 14px; }')).toEqual(['.a-field (14px)']);
    expect(small('.form .a-field:focus { font: inherit; }')).toEqual(['.form .a-field:focus (inherit)']);
    expect(small('@media print { .form input:not(.b), .form p { font-size: 0.9rem; } }')).toEqual(['.form input:not(.b) (0.9rem)']);
    expect(small('.a-field { font: inherit; font-size: max(14px, var(--gt-field-text-min)); }')).toEqual([]);
    expect(small('.a-field { font-size: 1.25rem; } .a-field::placeholder, .a-field .b, .a-field-note { font-size: 12px; }')).toEqual([]);
  });

  it('has its 16px below 768px', () => {
    expect(cssOf('styles/tokens/typography.css')).toMatch(/@media \(max-width: 767px\) \{\s*:root \{ --gt-field-text-min: 16px; \}/);
  });

  it('is 16px or more in every stylesheet and every inline style', { timeout: 60_000 }, () => {
    const tags = sourceFiles('.', (name) => name.endsWith('.tsx') && !/\.(test|preview)\.tsx$/.test(name))
      .flatMap((file) => fieldTags(readFileSync(join(SRC, file), 'utf8')).map((tag) => ({ file, tag })));
    expect(tags.length).toBeGreaterThan(80);
    expect(tags.filter(({ tag }) => tag.includes('fontSize')).map(({ file }) => file)).toEqual([]);

    const classes = new Set(tags.flatMap(({ tag }) => classesOf(tag)));
    const sheets = sourceFiles('.', (name) => /\.s?css$/.test(name) && !name.startsWith('_'));
    expect(sheets.length).toBeGreaterThan(80);
    expect(sheets.flatMap((file) => smallFields(cssOf(file), classes).map((rule) => `${file}: ${rule}`))).toEqual([]);
  });
});
