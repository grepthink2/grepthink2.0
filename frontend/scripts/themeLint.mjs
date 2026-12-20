/**
 * The theme rule, the fifth check of `npm run lint:design` (design-adherence.mjs): a feature's
 * colours come from the theme's tokens, so each theme's values stay in the token files.
 *
 * In every .scss, .css, .ts and .tsx file under src/features/, except src/features/landing/, the
 * code (comments blanked, strings kept) is read for:
 *   - `sass-variable`: a Sass colour variable that src/styles/_colors.scss defines (`$white`);
 *   - `sass-function`: a Sass colour function, `rgba($`, `rgb($`, `darken(`, `lighten(`,
 *     `color.adjust(`, `color.scale(` or `mix(` (`color-mix(` is CSS, and passes);
 *   - `ramp-step`: a direct ramp step, `var(--gt-gray-100)` and the like for the gray, green, blue,
 *     night, red, amber and purple ramps, unless a comment on the same line says
 *     `theme-constant: <why>` (a colour kept the same in both themes on purpose);
 *   - `raw-rgb`: an `rgb()` or `rgba()` colour written in numbers, unless the file's comments carry
 *     a ledger marker (hexLedger.mjs), as the hex scan allows a raw hex;
 *   - `theme-selector`: a `[data-theme` selector in a .scss or .css file. A colour that must differ
 *     in dark comes from a token instead.
 */

import { hasLedgerMarker } from './hexLedger.mjs';
import { splitCodeAndComments } from './ownership.mjs';

const SCOPE = 'src/features/';
const OUT_OF_SCOPE = ['src/features/landing/'];
const EXTENSIONS = /\.(scss|css|ts|tsx)$/;
const STYLESHEET = /\.(scss|css)$/;

export const THEME_RULES = {
  'sass-variable': 'a Sass colour variable from _colors.scss',
  'sass-function': 'a Sass colour function',
  'ramp-step': 'a direct ramp step without a theme-constant: comment',
  'raw-rgb': 'a raw rgb()/rgba() colour in a file without a ledger comment',
  'theme-selector': 'a [data-theme] selector in a feature stylesheet',
};

const SASS_FUNCTION_RE = /(?<![\w$-])(?:rgba?\(\s*\$|darken\(|lighten\(|color\.adjust\(|color\.scale\(|mix\()/g;
const RAMP_STEP_RE = /var\(\s*--gt-(?:gray|green|blue|night|red|amber|purple)-\d+(?![\w-])/g;
const RAW_RGB_RE = /(?<![\w$-])rgba?\((?!\s*\$)/g;
const THEME_SELECTOR_RE = /\[\s*data-theme(?![\w-])/g;
// The comment names why: a word after the colon, not only the comment's end.
const THEME_CONSTANT_RE = /theme-constant:\s*[A-Za-z0-9]/;

/** Whether the theme rule reads a file (`rel` relative to the frontend folder). */
export function inThemeScope(rel) {
  return rel.startsWith(SCOPE) && !OUT_OF_SCOPE.some((prefix) => rel.startsWith(prefix)) && EXTENSIONS.test(rel);
}

/** The names of the variables a Sass colours file defines, without their `$`. */
export function colourVariables(colorsScss) {
  const { code } = splitCodeAndComments(colorsScss);
  return [...code.matchAll(/^[ \t]*\$([\w-]+)[ \t]*:/gm)].map((match) => match[1]);
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The theme rule's findings in one file.
 * @param {string} rel the file's path, relative to the frontend folder
 * @param {string} text
 * @param {{ variables: string[] }} options the colour variables of _colors.scss
 * @returns {{ file: string; line: number; rule: keyof typeof THEME_RULES; match: string }[]}
 */
export function checkThemeRule(rel, text, { variables }) {
  if (!inThemeScope(rel)) return [];
  const { code, comments } = splitCodeAndComments(text, { script: /\.tsx?$/.test(rel) });
  const lineStarts = [0];
  for (let k = text.indexOf('\n'); k !== -1; k = text.indexOf('\n', k + 1)) lineStarts.push(k + 1);
  const lineAt = (index) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  // The comment text on a line: the characters that `code` blanked.
  const commentOn = (line) => {
    const start = lineStarts[line - 1];
    const end = line < lineStarts.length ? lineStarts[line] : text.length;
    let out = '';
    for (let k = start; k < end; k++) if (code[k] !== text[k]) out += text[k];
    return out;
  };

  const findings = [];
  const scan = (re, rule, keep = () => true) => {
    re.lastIndex = 0;
    for (const match of code.matchAll(re)) {
      const line = lineAt(match.index);
      if (keep(line)) findings.push({ file: rel, line, rule, match: match[0] });
    }
  };

  if (variables.length > 0) {
    const names = [...variables].sort((a, b) => b.length - a.length).map(escapeRegExp);
    scan(new RegExp(`\\$(?:${names.join('|')})(?![\\w-])`, 'g'), 'sass-variable');
  }
  scan(SASS_FUNCTION_RE, 'sass-function');
  scan(RAMP_STEP_RE, 'ramp-step', (line) => !THEME_CONSTANT_RE.test(commentOn(line)));
  if (!hasLedgerMarker(comments)) scan(RAW_RGB_RE, 'raw-rgb');
  if (STYLESHEET.test(rel)) scan(THEME_SELECTOR_RE, 'theme-selector');
  return findings.sort((a, b) => a.line - b.line);
}

/**
 * The findings counted by file and by folder. Every folder under the scope that holds a file the
 * rule reads is listed, at zero too, and counts every finding beneath it, so a folder's count is
 * zero only when everything under it is.
 * @param {{ file: string }[]} findings
 * @param {string[]} readFiles every file the rule read, relative to the frontend folder
 * @param {string} prefix the frontend folder's path in the repository, e.g. `frontend/`
 */
export function countThemeFindings(findings, readFiles, prefix = '') {
  const files = {};
  const folders = {};
  const top = SCOPE.replace(/\/$/, '');
  const ancestors = (rel) => {
    const parts = rel.split('/').slice(0, -1);
    const out = [];
    for (let k = top.split('/').length; k <= parts.length; k++) out.push(parts.slice(0, k).join('/'));
    return out;
  };
  for (const rel of readFiles) {
    if (!inThemeScope(rel)) continue;
    for (const folder of ancestors(rel)) folders[`${prefix}${folder}`] ??= 0;
  }
  for (const { file } of findings) {
    files[`${prefix}${file}`] = (files[`${prefix}${file}`] ?? 0) + 1;
    for (const folder of ancestors(file)) folders[`${prefix}${folder}`] = (folders[`${prefix}${folder}`] ?? 0) + 1;
  }
  const sorted = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => a.localeCompare(b)));
  return { files: sorted(files), folders: sorted(folders), total: findings.length };
}
