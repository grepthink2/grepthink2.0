#!/usr/bin/env node
/**
 * The light-diff: which CSS declarations a change moved in the light theme (or, with --theme dark,
 * what the dark theme shows where the base showed light), compared with a base commit.
 *
 *   node scripts/light-diff.mjs --base <commit> [--paths <path>,<path>] [--allow <file>] [--theme dark] [--json]
 *
 * Runs from frontend/ or, as node frontend/scripts/light-diff.mjs, from the repository root.
 *
 * 1. Every stylesheet under src/ (each .scss and .css whose name does not start with `_`, the token
 *    files of styles/tokens/ aside) is compiled on its own with Sass, at the base commit and in the
 *    working tree. Each declaration of the compiled CSS is attributed, through Sass's source map, to
 *    the file it is written in: a rule from a partial or a mixin that another folder's stylesheet
 *    loads belongs to the partial, not to the stylesheet that loads it. A declaration is keyed by
 *    that file, the at-rules and selector around it, its property, and its place among the same key
 *    in the stylesheet compiled.
 * 2. Every var(--gt-*) is replaced with the token's value in the theme asked for (light by default),
 *    resolved from styles/tokens/*.css at the same revision, aliases of aliases included, to a fixed
 *    point. The theme's scope is the cascade on <html data-theme="<theme>">: the blocks for :root,
 *    [data-theme] and [data-theme="<theme>"], in file order (colors, typography, spacing, then the
 *    rest), a later one winning. At a commit with no dark block, dark resolves to the light values.
 *    A var() of a name no token file declares keeps its name, with its fallback resolved.
 * 3. Colour spellings are made one: hex of any case and length, rgb() and rgba(), hsl() and hsla(),
 *    the common named colours, and color-mix(in srgb, …) as the colour it computes, each written as
 *    #rrggbb, or rgba(r, g, b, a) when it is not opaque, rounded to the nearest 8-bit channel and to
 *    two decimals of alpha. In box-shadow and text-shadow, a layer that resolves to 0 0 0 0
 *    transparent is no layer, so adding --gt-shadow-edge to a list moves nothing in light, and a
 *    shadow declaration added with only such layers is no change.
 * 4. Every declaration whose value differs, or that only one side has, is a change. A rule each of
 *    whose selectors asks for another theme ([data-theme="dark"] … in light) is left out. What the
 *    root element gets from rules that name only it (:root, html, [data-theme…]), the token files'
 *    plain properties such as color-scheme included, is compared by property, the last declaration
 *    winning: a root declaration that moves to another file is no change while the root gets the
 *    same value. A change is reported against the file the declaration is written in. --paths
 *    (repository-relative folders or files) keeps the changes whose source file is one of them or
 *    under one. --allow takes the approved changes:
 *      {"changes":[{"file": <path>|null, "property": <name>|null, "from": <colour>|null,
 *                   "to": <colour>, "max": <n>|null, "note": <text>}]}
 *    A change is approved by the first entry that matches it and has approved fewer than `max`
 *    declarations: the entry's file (when set) is the declaration's source file, its property (when
 *    set) the declaration's property, and the base and branch values are the same but for colours
 *    equal to `from` (any colour when null) that became `to`. An entry
 *      {"file": <path>, "property": <name>, "removed": <value>, "max": <n>|null, "note": <text>}
 *    approves a declaration the branch no longer has, by its file, its property and the value it had.
 *    And an entry that names a selector is exact, with the fields --json prints:
 *      {"file": <path>, "selector": <selector>, "property": <name>, "base": <value>|null,
 *       "branch": <value>|null, "max": <n>, "note": <text>}
 *    It approves that one declaration (`max` is 1 unless given), whatever its kind of value: new
 *    when base is null, gone when branch is.
 *
 * Prints each change (with --json, only {"changes":[{"file","selector","property","base","branch",
 * "approved"}]}); exits 0 when every change is approved, 1 when one is not, 2 on an error. The base
 * commit's compiled declarations are cached under node_modules/.cache/light-diff/, written to a
 * temporary file and renamed, so checks running at once never read a half-written cache.
 *
 * It cannot see colours set from TypeScript (charts, inline styles). The file loads only Node's own
 * modules and the frontend's sass, so a copy of it kept elsewhere runs the same.
 */

import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const STYLE_EXTS = new Set(['.scss', '.css']);
const TOKENS_DIR = 'styles/tokens';
const TOKEN_FILE_ORDER = ['colors.css', 'typography.css', 'spacing.css'];
// The path aliases of vite.config.ts, as Sass needs them.
const ALIASES = [
  ['@styles', 'styles'],
  ['@features', 'features'],
  ['@components', 'components'],
  ['@assets', 'assets'],
  ['@', ''],
];
const SHADOW_PROPERTIES = new Set(['box-shadow', 'text-shadow']);

const USAGE = `Usage: node scripts/light-diff.mjs --base <commit> [--paths <path>,<path>] [--allow <file>] [--theme light|dark] [--json]
  --base <commit>   the commit to compare with (required)
  --paths <list>    repository-relative folders or files: keep the changes whose source file is one of them
  --allow <file>    the approved changes, {"changes":[{"file","property","from","to","max","note"}]},
                    with "removed" in place of "from" and "to" for a declaration that is gone, or with
                    "selector", "base" and "branch", as --json prints them, for exactly that one
  --theme dark      resolve the tokens to their dark values (light by default)
  --json            print only {"changes":[{"file","selector","property","base","branch","approved"}]}
Exit status: 0 when every change is approved, 1 when one is not, 2 on an error.
`;

export class UsageError extends Error {}

const normalisePath = (path) => path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');

/** The command line, as options. Throws UsageError. */
export function parseArgs(argv) {
  const options = { base: null, paths: [], allow: null, theme: 'light', json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    let inline;
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    if (eq !== -1) {
      inline = arg.slice(eq + 1);
      arg = arg.slice(0, eq);
    }
    const value = () => {
      if (inline !== undefined) return inline;
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new UsageError(`${arg} needs a value`);
      i++;
      return next;
    };
    switch (arg) {
      case '--base':
        options.base = value();
        break;
      case '--paths':
        options.paths = value().split(',').map((p) => normalisePath(p.trim())).filter(Boolean);
        break;
      case '--allow':
        options.allow = value();
        break;
      case '--theme':
        options.theme = value();
        if (options.theme !== 'light' && options.theme !== 'dark') throw new UsageError('--theme is light or dark');
        break;
      case '--json':
        options.json = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new UsageError(`unknown argument ${argv[i]}`);
    }
  }
  if (!options.help && !options.base) throw new UsageError('--base <commit> is required');
  return options;
}

// ── Colours ─────────────────────────────────────────────────────────────────

const NAMED_COLOURS = {
  transparent: [0, 0, 0, 0],
  black: [0, 0, 0, 1],
  white: [255, 255, 255, 1],
  red: [255, 0, 0, 1],
  green: [0, 128, 0, 1],
  blue: [0, 0, 255, 1],
  yellow: [255, 255, 0, 1],
  orange: [255, 165, 0, 1],
  purple: [128, 0, 128, 1],
  gray: [128, 128, 128, 1],
  grey: [128, 128, 128, 1],
  silver: [192, 192, 192, 1],
  lightgray: [211, 211, 211, 1],
  lightgrey: [211, 211, 211, 1],
  darkgray: [169, 169, 169, 1],
  darkgrey: [169, 169, 169, 1],
  gainsboro: [220, 220, 220, 1],
  whitesmoke: [245, 245, 245, 1],
  navy: [0, 0, 128, 1],
  teal: [0, 128, 128, 1],
  maroon: [128, 0, 0, 1],
  olive: [128, 128, 0, 1],
  lime: [0, 255, 0, 1],
  aqua: [0, 255, 255, 1],
  cyan: [0, 255, 255, 1],
  fuchsia: [255, 0, 255, 1],
  magenta: [255, 0, 255, 1],
  gold: [255, 215, 0, 1],
  pink: [255, 192, 203, 1],
};
const NAMED_RE = new RegExp(`(?<![\\w#-])(${Object.keys(NAMED_COLOURS).join('|')})(?![\\w-])`, 'gi');
const HEX_RE = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-z_-])/gi;
const COLOUR_FUNCTION_RE = /(?<![\w-])(rgba?|hsla?|color-mix)\(([^()]*)\)/gi;
// A colour as formatColour writes it.
const CANONICAL_RE = /(#[0-9a-f]{6}|rgba\(\d+, \d+, \d+, [\d.]+\))/;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** A colour as #rrggbb, or rgba(r, g, b, a) when it is not opaque. */
export function formatColour([r, g, b, a]) {
  const channel = (n) => clamp(Math.round(n), 0, 255);
  const alpha = clamp(Math.round(a * 100) / 100, 0, 1);
  if (alpha === 1) return `#${[r, g, b].map((n) => channel(n).toString(16).padStart(2, '0')).join('')}`;
  return `rgba(${channel(r)}, ${channel(g)}, ${channel(b)}, ${alpha})`;
}

function parseHex(hex) {
  let h = hex.replace(/^#/, '').toLowerCase();
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
  if (h.length !== 6 && h.length !== 8) return null;
  const n = (k) => parseInt(h.slice(k, k + 2), 16);
  return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
}

const number = (text) => (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text) ? Number(text) : NaN);

function parseAlpha(text) {
  if (text === undefined) return 1;
  const pct = /%$/.test(text);
  const n = number(pct ? text.slice(0, -1) : text);
  return Number.isNaN(n) ? NaN : clamp(pct ? n / 100 : n, 0, 1);
}

// The arguments of rgb()/hsl() in either syntax: commas, or spaces with a `/ alpha`.
function functionArgs(text) {
  const [channels, alpha] = text.split('/');
  const parts = channels.split(/[\s,]+/).filter(Boolean);
  if (alpha !== undefined) parts.push(alpha.trim());
  return parts;
}

function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

function parseColourFunction(name, args, colours) {
  const fn = name.toLowerCase();
  if (fn === 'rgb' || fn === 'rgba') {
    const parts = functionArgs(args);
    if (parts.length < 3 || parts.length > 4) return null;
    const channel = (t) => (/%$/.test(t) ? number(t.slice(0, -1)) * 2.55 : number(t));
    const rgb = parts.slice(0, 3).map(channel);
    const a = parseAlpha(parts[3]);
    return rgb.some(Number.isNaN) || Number.isNaN(a) ? null : [...rgb, a];
  }
  if (fn === 'hsl' || fn === 'hsla') {
    const parts = functionArgs(args);
    if (parts.length < 3 || parts.length > 4) return null;
    const hue = number(parts[0].replace(/deg$/i, ''));
    const s = number(parts[1].replace(/%$/, '')) / 100;
    const l = number(parts[2].replace(/%$/, '')) / 100;
    const a = parseAlpha(parts[3]);
    if ([hue, s, l, a].some(Number.isNaN)) return null;
    return [...hslToRgb(((hue % 360) + 360) % 360, clamp(s, 0, 1), clamp(l, 0, 1)), a];
  }
  // color-mix(in srgb, A [p%], B [q%]), with premultiplied alpha as CSS Color 5 mixes.
  const parts = args.split(',').map((p) => p.trim());
  if (parts.length !== 3 || !/^in\s+srgb$/i.test(parts[0])) return null;
  const sides = parts.slice(1).map((part) => {
    const tokens = part.split(/\s+/);
    const pctToken = tokens.find((t) => /%$/.test(t));
    const colourToken = tokens.filter((t) => t !== pctToken).join(' ');
    return { colour: parseColourToken(colourToken, colours), pct: pctToken === undefined ? null : number(pctToken.slice(0, -1)) };
  });
  if (sides.some((side) => !side.colour || Number.isNaN(side.pct))) return null;
  let [p1, p2] = sides.map((side) => side.pct);
  if (p1 === null && p2 === null) p1 = p2 = 50;
  else if (p1 === null) p1 = 100 - p2;
  else if (p2 === null) p2 = 100 - p1;
  const sum = p1 + p2;
  if (sum <= 0) return null;
  const multiplier = sum < 100 ? sum / 100 : 1;
  const [w1, w2] = [p1 / sum, p2 / sum];
  const [c1, c2] = sides.map((side) => side.colour);
  const alpha = c1[3] * w1 + c2[3] * w2;
  if (alpha === 0) return [0, 0, 0, 0];
  const mix = (k) => (c1[k] * c1[3] * w1 + c2[k] * c2[3] * w2) / alpha;
  return [mix(0), mix(1), mix(2), alpha * multiplier];
}

/** One colour token: a placeholder of a colour already parsed, a hex or a named colour. */
function parseColourToken(text, colours) {
  const t = text.trim();
  const held = /^\u0001C(\d+)\u0001$/.exec(t);
  if (held) return colours[Number(held[1])].value;
  if (t.startsWith('#')) return parseHex(t);
  return NAMED_COLOURS[t.toLowerCase()] ?? null;
}

/** A colour written any way, as formatColour writes it; null when it is not one colour. */
export function normaliseColour(text) {
  const value = normaliseValue('color', text);
  return CANONICAL_RE.test(value) && value.replace(CANONICAL_RE, '') === '' ? value : null;
}

// ── Values ──────────────────────────────────────────────────────────────────

// The index just past the string that opens at `i`.
function endOfString(text, i) {
  const quote = text[i];
  let j = i + 1;
  while (j < text.length && text[j] !== quote) j += text[j] === '\\' ? 2 : 1;
  return Math.min(j + 1, text.length);
}

// The index of the `)` that closes the `(` at `open`, skipping strings.
function closingParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") i = endOfString(text, i) - 1;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

// The index of the first `,` outside parentheses and strings, or -1.
function topLevelComma(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") i = endOfString(text, i) - 1;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) return i;
  }
  return -1;
}

function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") i = endOfString(text, i) - 1;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from));
  return parts;
}

/**
 * `value` with every var() of a name `lookup` knows replaced by its value; any other var() keeps its
 * name, with its fallback resolved.
 * @param {string} value
 * @param {(name: string) => string | undefined} lookup
 */
export function resolveVars(value, lookup) {
  let out = '';
  let i = 0;
  for (;;) {
    const found = value.slice(i).search(/(?<![\w-])var\(/);
    if (found === -1) return out + value.slice(i);
    const at = i + found;
    const open = at + 3;
    const close = closingParen(value, open);
    if (close === -1) return out + value.slice(i);
    const inner = value.slice(open + 1, close);
    const comma = topLevelComma(inner);
    const name = (comma === -1 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma === -1 ? undefined : inner.slice(comma + 1).trim();
    const known = lookup(name);
    let replacement;
    if (known !== undefined) replacement = known;
    else if (fallback !== undefined) replacement = `var(${name}, ${resolveVars(fallback, lookup)})`;
    else replacement = `var(${name})`;
    out += value.slice(i, at) + replacement;
    i = close + 1;
  }
}

/**
 * A declaration's value, its colours written one way (formatColour) and its spacing made one; in
 * a shadow, layers that are 0 0 0 0 transparent dropped (`none` when none is left).
 * @param {string} property
 * @param {string} value
 */
export function normaliseValue(property, value) {
  const held = [];
  const hold = (text) => {
    held.push(text);
    return `\u0001S${held.length - 1}\u0001`;
  };
  // Strings and url() are kept as they are.
  let text = '';
  for (let i = 0; i < value.length; ) {
    const c = value[i];
    if (c === '"' || c === "'") {
      const end = endOfString(value, i);
      text += hold(value.slice(i, end));
      i = end;
    } else if (/^url\(/i.test(value.slice(i, i + 4)) && !/[\w-]/.test(value[i - 1] ?? '')) {
      const close = closingParen(value, i + 3);
      const end = close === -1 ? value.length : close + 1;
      text += hold(value.slice(i, end));
      i = end;
    } else {
      text += c;
      i++;
    }
  }
  text = text.replace(/\s+/g, ' ').trim();

  const colours = [];
  const placeholder = (rgba) => {
    colours.push({ value: rgba, text: formatColour(rgba) });
    return `\u0001C${colours.length - 1}\u0001`;
  };
  // Colour functions, innermost first.
  for (let guard = 0; guard < 1000; guard++) {
    let replaced = false;
    text = text.replace(COLOUR_FUNCTION_RE, (match, name, args) => {
      const rgba = parseColourFunction(name, args.trim(), colours);
      replaced = true;
      if (rgba) return placeholder(rgba);
      // Not a colour this script computes: kept, with its spacing made one.
      return hold(`${name.toLowerCase()}(${args.trim().replace(/\s*,\s*/g, ', ')})`);
    });
    if (!replaced) break;
  }
  text = text.replace(HEX_RE, (match) => {
    const rgba = parseHex(match);
    return rgba ? placeholder(rgba) : match;
  });
  text = text.replace(NAMED_RE, (match) => placeholder(NAMED_COLOURS[match.toLowerCase()]));

  text = text
    .replace(/\s*,\s*/g, ', ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*!\s*important$/i, ' !important');

  if (SHADOW_PROPERTIES.has(property)) {
    const layers = splitTopLevel(text, ',').map((layer) => layer.trim());
    const kept = layers.filter((layer) => !isEmptyShadowLayer(layer, colours));
    if (kept.length !== layers.length) text = kept.length ? kept.join(', ') : 'none';
  }

  // A kept text can hold another's placeholder, so the kept texts go back first, to the last one.
  while (/\u0001S\d+\u0001/.test(text)) text = text.replace(/\u0001S(\d+)\u0001/g, (_, k) => held[Number(k)]);
  return text.replace(/\u0001C(\d+)\u0001/g, (_, k) => colours[Number(k)].text);
}

// A shadow layer that draws nothing: every length zero, and a colour with no alpha.
function isEmptyShadowLayer(layer, colours) {
  const tokens = layer.split(' ').filter((t) => t && t.toLowerCase() !== 'inset');
  const colourTokens = tokens.filter((t) => /^\u0001C\d+\u0001$/.test(t));
  if (colourTokens.length !== 1) return false;
  const [, , , alpha] = colours[Number(colourTokens[0].slice(2, -1))].value;
  if (alpha !== 0) return false;
  const lengths = tokens.filter((t) => t !== colourTokens[0]);
  return lengths.length >= 2 && lengths.every((t) => /^[-+]?0*\.?0+([a-z]+)?$/i.test(t));
}

// ── CSS ─────────────────────────────────────────────────────────────────────

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ');
// Spaces made one, and an attribute's quotes dropped around a name, as Sass writes it.
const normaliseSelector = (text) =>
  stripComments(text)
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\[([\w-]+)([~|^$*]?=)(["'])(-?[A-Za-z_][\w-]*)\3\]/g, '[$1$2$4]')
    .trim();

/**
 * The declarations of a stylesheet, each with the preludes of the blocks around it (outermost
 * first) and the 0-based line and column it starts at. Declarations outside any block (@charset,
 * @import) and statements that start with `@` are left out.
 * @param {string} css
 * @returns {{ context: string[]; property: string; value: string; line: number; col: number }[]}
 */
export function parseCss(css) {
  const lineStarts = [0];
  for (let k = 0; k < css.length; k++) if (css[k] === '\n') lineStarts.push(k + 1);
  const position = (offset) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo, col: offset - lineStarts[lo] };
  };
  const declarations = [];
  const stack = [];
  let start = 0;
  let depth = 0;
  const flush = (end) => {
    let s = start;
    for (;;) {
      while (s < end && /\s/.test(css[s])) s++;
      if (css.startsWith('/*', s)) {
        const close = css.indexOf('*/', s + 2);
        s = close === -1 ? end : close + 2;
        continue;
      }
      break;
    }
    if (s >= end || stack.length === 0) return;
    const text = stripComments(css.slice(s, end)).trim();
    if (text.startsWith('@')) return;
    let colon = -1;
    for (let k = 0, d = 0; k < text.length; k++) {
      if (text[k] === '(') d++;
      else if (text[k] === ')') d--;
      else if (text[k] === ':' && d === 0) {
        colon = k;
        break;
      }
    }
    if (colon <= 0) return;
    const raw = text.slice(0, colon).trim();
    const property = raw.startsWith('--') ? raw : raw.toLowerCase();
    declarations.push({ context: [...stack], property, value: text.slice(colon + 1).trim(), ...position(s) });
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      i = (close === -1 ? css.length : close + 2) - 1;
    } else if (c === '"' || c === "'") {
      i = endOfString(css, i) - 1;
    } else if (c === '(') {
      depth++;
    } else if (c === ')') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && c === '{') {
      stack.push(normaliseSelector(css.slice(start, i)));
      start = i + 1;
    } else if (depth === 0 && c === ';') {
      flush(i);
      start = i + 1;
    } else if (depth === 0 && c === '}') {
      flush(i);
      stack.pop();
      start = i + 1;
    }
  }
  return declarations;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeVlq(segment) {
  const values = [];
  let value = 0;
  let shift = 0;
  for (const ch of segment) {
    const digit = B64.indexOf(ch);
    if (digit === -1) throw new Error(`a source map holds "${ch}", which is not base64`);
    value += (digit & 31) * 2 ** shift;
    if (digit & 32) {
      shift += 5;
    } else {
      values.push(value % 2 ? -Math.floor(value / 2) : value / 2);
      value = 0;
      shift = 0;
    }
  }
  return values;
}

/**
 * A source map's `mappings`, one array per generated line of [column, source, line, column]
 * segments (0-based), in the order written.
 * @param {string} mappings
 */
export function decodeMappings(mappings) {
  const lines = [];
  let source = 0;
  let sourceLine = 0;
  let sourceCol = 0;
  for (const lineText of mappings.split(';')) {
    const segments = [];
    let col = 0;
    for (const segment of lineText ? lineText.split(',') : []) {
      const v = decodeVlq(segment);
      col += v[0];
      if (v.length >= 4) {
        source += v[1];
        sourceLine += v[2];
        sourceCol += v[3];
        segments.push([col, source, sourceLine, sourceCol]);
      }
    }
    lines.push(segments);
  }
  return lines;
}

// ── Compiling a tree ────────────────────────────────────────────────────────

function walk(dir, out = []) {
  for (const entry of readdirSync(dir).sort()) {
    if (entry.startsWith('.') || entry === 'node_modules') continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const toPosix = (path) => path.split(sep).join('/');
const realpath = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

/** The token files of a src/ folder, in the order the cascade reads them. */
function readTokenFiles(srcDir, lead) {
  const dir = join(srcDir, TOKENS_DIR);
  if (!existsSync(dir)) return [];
  const rank = (name) => (TOKEN_FILE_ORDER.includes(name) ? TOKEN_FILE_ORDER.indexOf(name) : TOKEN_FILE_ORDER.length);
  return readdirSync(dir)
    .filter((name) => name.endsWith('.css'))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((name) => ({ name, file: `${lead}src/${TOKENS_DIR}/${name}`, css: readFileSync(join(dir, name), 'utf8') }));
}

/**
 * The declarations of every stylesheet under `srcDir`, each attributed to the file it is written
 * in, and the token files' text.
 * @param {string} srcDir
 * @param {{ sass: any; prefix: string; frontendRoot: string }} options `prefix` is the frontend
 *   folder's path in the repository ('' at its root)
 */
export function compileTree(srcDir, { sass, prefix, frontendRoot }) {
  const srcRoots = [...new Set([srcDir, realpath(srcDir)])];
  const frontendRoots = [...new Set([frontendRoot, realpath(frontendRoot)])];
  const lead = prefix ? `${prefix}/` : '';
  const repoPath = (abs) => {
    for (const root of srcRoots) {
      const rel = relative(root, abs);
      if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return `${lead}src/${toPosix(rel)}`;
    }
    for (const root of frontendRoots) {
      const rel = relative(root, abs);
      if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return `${lead}${toPosix(rel)}`;
    }
    return null;
  };
  const srcUrl = pathToFileURL(join(srcDir, '/'));
  const importer = {
    findFileUrl(url) {
      for (const [alias, folder] of ALIASES) {
        if (url !== alias && !url.startsWith(`${alias}/`)) continue;
        const target = [folder, url.slice(alias.length + 1)].filter(Boolean).join('/');
        return target ? new URL(target, srcUrl) : null;
      }
      return null;
    },
  };

  const declarations = [];
  const stylesheets = walk(srcDir).filter((abs) => {
    const rel = toPosix(relative(srcDir, abs));
    return STYLE_EXTS.has(extname(abs)) && !basename(abs).startsWith('_') && !rel.startsWith(`${TOKENS_DIR}/`);
  });
  for (const abs of stylesheets) {
    const via = repoPath(abs) ?? toPosix(abs);
    let result;
    try {
      result = sass.compile(abs, {
        style: 'expanded',
        sourceMap: true,
        importers: [importer],
        loadPaths: [join(frontendRoot, 'node_modules')],
        logger: sass.Logger.silent,
      });
    } catch (error) {
      throw new Error(`${via} does not compile: ${String(error?.message ?? error).split('\n')[0]}`);
    }
    const sources = result.sourceMap.sources.map((source) => {
      if (!source.startsWith('file:')) return null;
      return repoPath(fileURLToPath(source));
    });
    const lines = decodeMappings(result.sourceMap.mappings);
    for (const d of parseCss(result.css)) {
      const segments = lines[d.line] ?? [];
      let hit = null;
      for (const segment of segments) {
        if (segment[0] <= d.col) hit = segment;
        else break;
      }
      const file = (hit && sources[hit[1]]) || via;
      declarations.push({
        via,
        file,
        line: hit && sources[hit[1]] ? hit[2] + 1 : null,
        selector: formatSelector(d.context),
        rule: d.context.at(-1),
        atRule: d.context.length > 1,
        property: d.property,
        value: d.value,
      });
    }
  }
  return { tokens: readTokenFiles(srcDir, lead), declarations };
}

// The blocks around a declaration as one line: `@media (…) { .a .b }`.
const formatSelector = (context) =>
  context.length > 1 ? `${context.slice(0, -1).join(' { ')} { ${context.at(-1)}${' }'.repeat(context.length - 1)}` : context[0];

// ── Tokens ──────────────────────────────────────────────────────────────────

const THEME_SELECTOR = /^\[data-theme(?:=(["']?)([\w-]+)\1)?\]$/;

function blockApplies(prelude, theme) {
  return prelude.split(',').some((part) => {
    const selector = part.trim().replace(/^(?::root|html)(?=\[)/, '');
    if (selector === ':root' || selector === 'html') return true;
    const match = THEME_SELECTOR.exec(selector);
    return Boolean(match) && (match[2] === undefined || match[2] === theme);
  });
}

/**
 * The custom properties <html data-theme="<theme>"> gets from the token files: each top-level
 * block whose selector matches it, in order, a later declaration winning.
 * @param {{ name: string; css: string }[]} tokenFiles
 * @param {'light' | 'dark'} theme
 * @returns {Map<string, string>}
 */
export function tokenScope(tokenFiles, theme) {
  const scope = new Map();
  for (const { css } of tokenFiles) {
    for (const d of parseCss(css)) {
      if (d.context.length !== 1 || !d.property.startsWith('--')) continue;
      if (blockApplies(d.context[0], theme)) scope.set(d.property, d.value);
    }
  }
  return scope;
}

/** A lookup of `scope`'s tokens, each resolved to a fixed point (a cycle leaves its var()). */
export function tokenLookup(scope) {
  const resolved = new Map();
  const active = new Set();
  const lookup = (name) => {
    if (resolved.has(name)) return resolved.get(name);
    if (!name.startsWith('--gt-') || !scope.has(name) || active.has(name)) return undefined;
    active.add(name);
    const value = resolveVars(scope.get(name), lookup);
    active.delete(name);
    resolved.set(name, value);
    return value;
  };
  return lookup;
}

// ── Diff ────────────────────────────────────────────────────────────────────

const ROOT_PART = /^(?::root|html)?(?:\[data-theme(?:=(["']?)[\w-]+\1)?\])?$/;
const THEME_ATTRIBUTE = /(?<!:not\()\[data-theme=(["']?)([\w-]+)\1\]/g;

/** Whether every selector of a rule names only the root element: :root, html, [data-theme…]. */
export function rootOnly(prelude) {
  return splitTopLevel(prelude, ',').every((part) => {
    const selector = part.trim();
    return selector !== '' && ROOT_PART.test(selector);
  });
}

/** Whether a rule can match on a page whose <html> has data-theme="<theme>". */
export function appliesInTheme(prelude, theme) {
  return splitTopLevel(prelude, ',').some((part) =>
    [...part.matchAll(THEME_ATTRIBUTE)].every((match) => match[2] === theme),
  );
}

/**
 * The declarations whose value in `theme` differs between two compiled trees, one per source file,
 * line, selector, property and pair of values, sorted.
 *
 * A rule that cannot match in `theme` (each of its selectors asks for another data-theme) is left
 * out. What the root element gets from rules that name only it (:root, html, [data-theme…]), the
 * token files' plain properties such as color-scheme included, is compared by property, the last
 * declaration winning, so a root declaration that moves between files is no change while the root
 * gets the same value.
 */
export function diffTrees(base, branch, { theme = 'light' } = {}) {
  const index = (tree) => {
    const lookup = tokenLookup(tokenScope(tree.tokens, theme));
    const resolved = (d) => ({ ...d, resolved: normaliseValue(d.property, resolveVars(d.value, lookup)) });
    const byKey = new Map();
    const seen = new Map();
    const root = new Map();
    const onRoot = (d) => !d.atRule && !d.property.startsWith('--') && rootOnly(d.rule);
    for (const { file, css } of tree.tokens) {
      for (const d of parseCss(css)) {
        const rule = d.context.at(-1);
        const declaration = { file, line: d.line + 1, selector: formatSelector(d.context), rule, atRule: d.context.length > 1, property: d.property, value: d.value };
        if (onRoot(declaration) && appliesInTheme(rule, theme)) root.set(d.property, declaration);
      }
    }
    for (const d of tree.declarations) {
      if (!appliesInTheme(d.rule, theme)) continue;
      if (onRoot(d)) {
        root.set(d.property, d);
        continue;
      }
      const key = [d.via, d.file, d.selector, d.property].join('\u0002');
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      byKey.set(`${key}\u0002${n}`, resolved(d));
    }
    for (const [property, d] of root) byKey.set(`\u0003root\u0002${property}`, resolved(d));
    return byKey;
  };
  const before = index(base);
  const after = index(branch);
  const changes = new Map();
  // A declaration of a partial that several stylesheets load is one change.
  const add = (d, baseValue, branchValue) => {
    const key = [d.file, d.line, d.selector, d.property, baseValue, branchValue].join('\u0002');
    if (!changes.has(key)) changes.set(key, { file: d.file, line: d.line, selector: d.selector, property: d.property, base: baseValue, branch: branchValue });
  };
  // A shadow whose every layer is 0 0 0 0 transparent draws nothing, as an absent one.
  const drawsNothing = (d) => SHADOW_PROPERTIES.has(d.property) && d.resolved === 'none' && !/^none\b/i.test(d.value.trim());
  for (const [key, d] of after) {
    const was = before.get(key);
    if (!was) {
      if (!drawsNothing(d)) add(d, null, d.resolved);
    } else if (was.resolved !== d.resolved) {
      add(d, was.resolved, d.resolved);
    }
  }
  for (const [key, d] of before) {
    if (!after.has(key) && !drawsNothing(d)) add(d, d.resolved, null);
  }
  return [...changes.values()].sort(
    (a, b) => a.file.localeCompare(b.file) || a.selector.localeCompare(b.selector) || a.property.localeCompare(b.property),
  );
}

/** Whether `file` is one of `paths` or under one. */
export function inPaths(file, paths) {
  return paths.length === 0 || paths.some((path) => path === '' || path === '.' || file === path || file.startsWith(`${path}/`));
}

const splitColours = (value) => value.split(CANONICAL_RE);

function entryMatches(entry, change) {
  if (entry.file && entry.file !== change.file) return false;
  if (entry.property && entry.property !== change.property) return false;
  if (entry.removed != null) return change.branch == null && change.base === entry.removed;
  if (entry.selector != null) return change.selector === entry.selector && change.base === entry.base && change.branch === entry.branch;
  if (change.base == null || change.branch == null) return false;
  const from = entry.from == null ? null : normaliseColour(entry.from);
  const to = normaliseColour(entry.to);
  const before = splitColours(change.base);
  const after = splitColours(change.branch);
  if (before.length !== after.length) return false;
  let moved = false;
  for (let k = 0; k < before.length; k++) {
    if (before[k] === after[k]) continue;
    if (k % 2 === 0) return false;
    if ((from === null || before[k] === from) && after[k] === to) moved = true;
    else return false;
  }
  return moved;
}

/** How many declarations an entry may approve: an exact one a single declaration, unless it says more. */
const limitOf = (entry) => entry.max ?? (entry.selector != null ? 1 : Infinity);

/**
 * Each change with `approved` (and the approving entry's note), by the first entry of `allow`
 * that matches it and has approved fewer than its `max`.
 */
export function approveChanges(changes, allow) {
  const used = allow.map(() => 0);
  return changes.map((change) => {
    const k = allow.findIndex((entry, i) => used[i] < limitOf(entry) && entryMatches(entry, change));
    if (k === -1) return { ...change, approved: false };
    used[k]++;
    return { ...change, approved: true, note: allow[k].note ?? '' };
  });
}

/** An approved-changes file, checked. */
export function readAllow(path) {
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`cannot read the approved changes ${path}: ${error.message}`);
  }
  if (!data || !Array.isArray(data.changes)) throw new Error(`${path} has no "changes" list`);
  const isValue = (value) => value === null || typeof value === 'string';
  data.changes.forEach((entry, i) => {
    if (entry?.selector != null) {
      const { file, selector, property, base, branch } = entry;
      const complete = file && typeof selector === 'string' && property && isValue(base) && isValue(branch) && base !== branch;
      if (!complete || entry.from != null || entry.to != null || entry.removed != null) {
        throw new Error(`${path}: entry ${i} names a selector, so it also names its file, its property, and the values "base" and "branch" (null on the side without the declaration), and no "from", "to" or "removed"`);
      }
    } else if (entry?.removed != null) {
      if (!entry.file || !entry.property || typeof entry.removed !== 'string' || entry.to != null) {
        throw new Error(`${path}: entry ${i} approves a removed declaration, so it names its file, its property and the value it had, and no "to"`);
      }
    } else if (!entry || typeof entry.to !== 'string' || !normaliseColour(entry.to)) throw new Error(`${path}: entry ${i} has no colour "to"`);
    if (entry.from != null && !normaliseColour(entry.from)) throw new Error(`${path}: entry ${i}'s "from" is not a colour`);
    if (entry.max != null && !(Number.isInteger(entry.max) && entry.max >= 0)) throw new Error(`${path}: entry ${i}'s "max" is not a count`);
  });
  return data.changes;
}

// ── Running it ──────────────────────────────────────────────────────────────

const git = (cwd, args, options = {}) => execFileSync('git', ['-C', cwd, ...args], { maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'], ...options });

/** Whether the repository has `path` now, or had it at `sha`. */
function knownPath(repoRoot, sha, path) {
  if (existsSync(join(repoRoot, path))) return true;
  try {
    git(repoRoot, ['cat-file', '-e', `${sha}:${path}`]);
    return true;
  } catch {
    return false;
  }
}

const isFrontend = (dir) => existsSync(join(dir, 'package.json')) && existsSync(join(dir, 'src', TOKENS_DIR));

/** The frontend folder: this script's parent, else the working directory or its frontend/. */
export function findFrontendRoot(cwd) {
  for (const dir of [join(dirname(SCRIPT_PATH), '..'), cwd, join(cwd, 'frontend')]) {
    if (isFrontend(dir)) return resolve(dir);
  }
  throw new Error('cannot find the frontend folder (one holding package.json and src/styles/tokens/)');
}

function loadSass(frontendRoot) {
  for (const from of [join(frontendRoot, 'package.json'), SCRIPT_PATH]) {
    try {
      return createRequire(from)('sass');
    } catch {
      // the next place
    }
  }
  throw new Error('cannot load sass: run npm ci in frontend/');
}

// Writes the stylesheets of `<prefix>/src` at `sha` under `dir`/src, read with one git cat-file.
function extractStylesheets(repoRoot, sha, prefix, dir) {
  const srcPath = prefix ? `${prefix}/src` : 'src';
  const listing = git(repoRoot, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', sha, '--', srcPath]).toString('utf8');
  const paths = listing.split('\0').filter((path) => path && STYLE_EXTS.has(extname(path)));
  if (paths.length === 0) throw new Error(`${sha.slice(0, 12)} has no stylesheets under ${srcPath}`);
  const out = git(repoRoot, ['cat-file', '--batch'], { input: paths.map((path) => `${sha}:${path}\n`).join('') });
  let at = 0;
  for (const path of paths) {
    const headerEnd = out.indexOf(0x0a, at);
    const header = out.subarray(at, headerEnd).toString('utf8');
    const size = Number(header.split(' ')[2]);
    if (!/ blob \d+$/.test(header)) throw new Error(`git cat-file could not read ${path} at ${sha.slice(0, 12)}`);
    const target = join(dir, path.slice(prefix ? prefix.length + 1 : 0));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, out.subarray(headerEnd + 1, headerEnd + 1 + size));
    at = headerEnd + 1 + size + 1;
  }
}

/** The base commit's compiled tree, from the cache when this script and sass are the same. */
function baseTree({ frontendRoot, repoRoot, prefix, sha, sass }) {
  const cacheDir = join(frontendRoot, 'node_modules', '.cache', 'light-diff');
  const key = createHash('sha256').update(readFileSync(SCRIPT_PATH)).update(String(sass.info ?? '')).digest('hex').slice(0, 12);
  const file = join(cacheDir, `base-${sha}-${key}.json`);
  if (existsSync(file)) {
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      // a cache that does not parse is built again
    }
  }
  mkdirSync(cacheDir, { recursive: true });
  const tree = mkdtempSync(join(cacheDir, `tree-${sha.slice(0, 8)}-`));
  try {
    extractStylesheets(repoRoot, sha, prefix, tree);
    const compiled = compileTree(join(tree, 'src'), { sass, prefix, frontendRoot });
    const part = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    writeFileSync(part, JSON.stringify(compiled));
    renameSync(part, file);
    return compiled;
  } finally {
    rmSync(tree, { recursive: true, force: true });
  }
}

function report(changes, { theme, sha, paths }) {
  const lines = [];
  const unapproved = changes.filter((c) => !c.approved).length;
  const scope = paths.length ? ` in ${paths.join(', ')}` : '';
  const show = (value) => (value === null ? '(none)' : value);
  if (changes.length === 0) {
    lines.push(`light-diff: no declaration${scope} moved in ${theme} against ${sha.slice(0, 12)}.`);
  } else {
    lines.push(
      `light-diff: ${changes.length} declaration(s)${scope} moved in ${theme} against ${sha.slice(0, 12)}: ` +
        `${changes.length - unapproved} approved, ${unapproved} not approved.`,
    );
    for (const c of changes) {
      const where = c.line ? `${c.file}:${c.line}` : c.file;
      lines.push(`  ${c.approved ? 'approved    ' : 'NOT APPROVED'}  ${where}  ${c.selector} { ${c.property} }`);
      lines.push(`      ${show(c.base)}  →  ${show(c.branch)}${c.approved && c.note ? `   (${c.note})` : ''}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Runs the light-diff; resolves to the exit status.
 * @param {string[]} argv
 * @param {{ cwd?: string; frontendRoot?: string; stdout?: { write(s: string): void }; stderr?: { write(s: string): void } }} [io]
 */
export async function main(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const cwd = io.cwd ?? process.cwd();
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    stderr.write(`light-diff: ${error.message}\n${USAGE}`);
    return 2;
  }
  if (options.help) {
    stdout.write(USAGE);
    return 0;
  }
  try {
    const frontendRoot = io.frontendRoot ?? findFrontendRoot(cwd);
    let repoRoot;
    try {
      repoRoot = git(frontendRoot, ['rev-parse', '--show-toplevel']).toString('utf8').trim();
    } catch {
      throw new Error(`${frontendRoot} is not in a git repository`);
    }
    const prefix = toPosix(relative(realpath(repoRoot), realpath(frontendRoot)));
    let sha;
    try {
      sha = git(repoRoot, ['rev-parse', '--verify', '--quiet', `${options.base}^{commit}`]).toString('utf8').trim();
    } catch {
      throw new Error(`the base commit ${options.base} is not in this repository`);
    }
    const unknown = options.paths.filter((path) => !knownPath(repoRoot, sha, path));
    if (unknown.length) throw new Error(`--paths names nothing in the repository: ${unknown.join(', ')} (write each from the repository root)`);
    const allow = options.allow ? readAllow(resolve(cwd, options.allow)) : [];
    const sass = loadSass(frontendRoot);
    const base = baseTree({ frontendRoot, repoRoot, prefix, sha, sass });
    const branch = compileTree(join(frontendRoot, 'src'), { sass, prefix, frontendRoot });
    const changes = approveChanges(
      diffTrees(base, branch, { theme: options.theme }).filter((change) => inPaths(change.file, options.paths)),
      allow,
    );
    if (options.json) {
      const rows = changes.map(({ file, selector, property, base: before, branch: after, approved }) => ({ file, selector, property, base: before, branch: after, approved }));
      stdout.write(`${JSON.stringify({ changes: rows })}\n`);
    } else {
      stdout.write(report(changes, { theme: options.theme, sha, paths: options.paths }));
    }
    return changes.every((change) => change.approved) ? 0 : 1;
  } catch (error) {
    stderr.write(`light-diff: ${error?.message ?? error}\n`);
    return 2;
  }
}

if (process.argv[1] && realpath(resolve(process.argv[1])) === realpath(SCRIPT_PATH)) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
