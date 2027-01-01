#!/usr/bin/env node
/**
 * The size of the first download, run by `npm run size` after `npm run build`: every file of dist/
 * that dist/index.html makes a browser fetch (script src, and link rel modulepreload, stylesheet or
 * preload), each gzipped on its own and counted once. Addresses outside the site are not counted.
 *
 * It fails (exit 1) when the gzipped total is above first-download.json's gzipBytes + toleranceBytes.
 * `--write` puts the measured total in that file instead, for a change that must grow the first
 * download or one that made it smaller.
 *
 * CI builds without a .env, and its total is the one that counts. A build with one also holds the
 * VITE_* values, a few hundred bytes that the tolerance covers.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const DEFAULT_TOLERANCE = 1024;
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
 * Measures the build in `<root>/dist` against `<root>/first-download.json`.
 * Returns whether it passes, and what to print: the table (when there is a build) and the verdict.
 */
export function checkFirstDownload(root, { write = false } = {}) {
  const dist = join(root, 'dist');
  const index = join(dist, 'index.html');
  if (!existsSync(index)) {
    return { ok: false, verdict: 'There is no dist/index.html. Run `npm run build` first.' };
  }
  const files = loadedFiles(readFileSync(index, 'utf8'));
  // Counting nothing would pass any limit, so an unreadable page or a missing file fails.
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

  const limitFile = join(root, 'first-download.json');
  const limit = existsSync(limitFile) ? JSON.parse(readFileSync(limitFile, 'utf8')) : undefined;
  if (write) {
    const next = { gzipBytes: total, toleranceBytes: limit?.toleranceBytes ?? DEFAULT_TOLERANCE };
    writeFileSync(limitFile, `${JSON.stringify(next, null, 2)}\n`);
    return result(true, `Wrote ${count(total)} bytes to first-download.json.`);
  }
  // A number that is not one compares false with everything, which would pass.
  if (!Number.isFinite(limit?.gzipBytes) || !Number.isFinite(limit?.toleranceBytes)) {
    return result(false, 'first-download.json needs the numbers gzipBytes and toleranceBytes. `npm run size -- --write` writes it.');
  }

  const { gzipBytes, toleranceBytes } = limit;
  const size = `The first download is ${count(total)} bytes gzipped`;
  const allowed = `${count(gzipBytes)} in first-download.json, plus a tolerance of ${count(toleranceBytes)}`;
  const over = total - gzipBytes - toleranceBytes;
  if (over > 0) {
    return result(
      false,
      `${size}, ${count(over)} over the limit (${allowed}). Load the new code on demand; if it must be in the ` +
        'first download, run `npm run size -- --write` and say why in the pull request.',
    );
  }
  if (total < gzipBytes - toleranceBytes) {
    return result(
      true,
      `${size}, ${count(gzipBytes - total)} below first-download.json. The number there can come down to ` +
        `${total}: run \`npm run size -- --write\`.`,
    );
  }
  return result(true, `${size}, within the limit (${allowed}).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const { ok, table: sizes, verdict } = checkFirstDownload(root, { write: process.argv.includes('--write') });
  if (sizes) console.log(`${sizes}\n`);
  (ok ? console.log : console.error)(verdict);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const report = ['### First download', verdict, sizes].filter(Boolean).join('\n\n');
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n\n`);
  }
  process.exitCode = ok ? 0 : 1;
}
