#!/usr/bin/env node
/**
 * The size of the first download, run by `npm run size` after `npm run build`: every file of dist/
 * that dist/index.html makes a browser fetch (script src, and link rel modulepreload, stylesheet or
 * preload), each gzipped on its own and counted once. Addresses outside the site are not counted.
 *
 * It fails (exit 1) when the gzipped total is above the budget, budgetBytes in first-download.json.
 * The budget is the maintainer's to raise. A build with a .env is a few hundred bytes larger than
 * CI's, which has none, because it holds the VITE_* values.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const LOADING_RELS = ['modulepreload', 'stylesheet', 'preload'];
// A base that no address in index.html names, so an address that keeps this origin is the site's own.
const SITE = 'http://site.invalid/';

const ATTRIBUTES = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;
// Comments and inline scripts are matched whole, so a tag written inside one is not read as a tag.
const TAG = new RegExp(
  String.raw`<!--[\s\S]*?-->|<script\b(?<script>${ATTRIBUTES})>[\s\S]*?</script\s*>|<link\b(?<link>${ATTRIBUTES})>`,
  'gi',
);
const ATTRIBUTE = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

const attributesOf = (text) =>
  Object.fromEntries(
    [...text.matchAll(ATTRIBUTE)].map(([, name, double, single, bare]) => [
      name.toLowerCase(),
      double ?? single ?? bare ?? '',
    ]),
  );

/** The site's own files that a page loads at once, as paths from the site's root, each one once. */
export function loadedFiles(html) {
  const files = new Set();
  for (const { groups } of html.matchAll(TAG)) {
    let address;
    if (groups.script !== undefined) {
      address = attributesOf(groups.script).src;
    } else if (groups.link !== undefined) {
      const { rel = '', href } = attributesOf(groups.link);
      if (rel.toLowerCase().split(/\s+/).some((word) => LOADING_RELS.includes(word))) address = href;
    }
    if (!address) continue;
    const url = new URL(address, SITE);
    if (url.origin === new URL(SITE).origin) files.add(decodeURIComponent(url.pathname).slice(1));
  }
  return [...files];
}

const kindOf = (file) => ({ '.js': 'JS', '.mjs': 'JS', '.css': 'CSS' })[extname(file)] ?? 'Other';
const count = (bytes) => bytes.toLocaleString('en-US');
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

/** A Markdown table, padded so that it also reads well in a terminal. */
function table(rows) {
  const totals = ['JS', 'CSS', 'Other'].map((kind) => [kind, rows.filter((row) => kindOf(row.file) === kind)]);
  const lines = [
    ['File', 'Bytes', 'Gzipped'],
    ...rows.map((row) => [row.file, count(row.bytes), count(row.gzip)]),
    ...[...totals, ['Total', rows]].map(([name, of]) => [
      `**${name}**`,
      count(sum(of, 'bytes')),
      count(sum(of, 'gzip')),
    ]),
  ];
  const widths = [0, 1, 2].map((column) => Math.max(...lines.map((line) => line[column].length)));
  const print = ([file, bytes, gzip]) =>
    `| ${file.padEnd(widths[0])} | ${bytes.padStart(widths[1])} | ${gzip.padStart(widths[2])} |`;
  const rule = `| ${'-'.repeat(widths[0])} | ${'-'.repeat(widths[1] - 1)}: | ${'-'.repeat(widths[2] - 1)}: |`;
  return [print(lines[0]), rule, ...lines.slice(1).map(print)].join('\n');
}

/**
 * Measures the build in `<root>/dist` against the budget in `<root>/first-download.json`.
 * Returns whether it passes, and what to print: the table (when there is a build) and the verdict.
 */
export function checkFirstDownload(root) {
  const dist = join(root, 'dist');
  const index = join(dist, 'index.html');
  if (!existsSync(index)) {
    return { ok: false, verdict: 'There is no dist/index.html. Run `npm run build` first.' };
  }
  const files = loadedFiles(readFileSync(index, 'utf8'));
  // Counting nothing would pass any budget, so an unreadable page or a missing file fails.
  if (files.length === 0) return { ok: false, verdict: 'dist/index.html loads no file of its own: nothing to measure.' };
  const missing = files.filter((file) => !existsSync(join(dist, file)));
  if (missing.length > 0) {
    return { ok: false, verdict: `dist/index.html loads files that are not in dist: ${missing.join(', ')}.` };
  }

  const rows = files
    .map((file) => {
      const content = readFileSync(join(dist, file));
      return { file, bytes: content.length, gzip: gzipSync(content).length };
    })
    .sort((a, b) => b.gzip - a.gzip);
  const total = sum(rows, 'gzip');
  const result = (ok, verdict) => ({ ok, total, table: table(rows), verdict });

  const budgetFile = join(root, 'first-download.json');
  const budget = existsSync(budgetFile) ? JSON.parse(readFileSync(budgetFile, 'utf8')).budgetBytes : undefined;
  // A budget that is not a number compares false with everything, which would pass.
  if (!Number.isFinite(budget)) return result(false, 'first-download.json needs the number budgetBytes.');

  const size = `The first download is ${count(total)} bytes gzipped`;
  if (total > budget) {
    return result(
      false,
      `${size}, ${count(total - budget)} over the budget of ${count(budget)} (first-download.json). ` +
        'Load the new code on demand, or ask the maintainer to raise the budget.',
    );
  }
  return result(true, `${size}, ${count(budget - total)} below the budget of ${count(budget)}.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const { ok, table: sizes, verdict } = checkFirstDownload(root);
  if (sizes) console.log(`${sizes}\n`);
  (ok ? console.log : console.error)(verdict);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const report = ['### First download', verdict, sizes].filter(Boolean).join('\n\n');
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n\n`);
  }
  process.exitCode = ok ? 0 : 1;
}
