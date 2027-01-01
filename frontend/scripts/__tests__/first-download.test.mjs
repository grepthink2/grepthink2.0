// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkFirstDownload, loadedFiles } from '../first-download.mjs';

const SCRIPT = fileURLToPath(new URL('../first-download.mjs', import.meta.url));
// Random bytes do not compress, so each file is about its own size gzipped.
const FILES = {
  'assets/index.js': randomBytes(3000),
  'assets/react.js': randomBytes(2000),
  'assets/index.css': randomBytes(1000),
  'assets/font.woff2': randomBytes(500),
  'assets/lazy.js': randomBytes(9000),
};
const gzipped = (...names) => names.reduce((total, name) => total + gzipSync(FILES[name]).length, 0);
const LOADED = ['assets/index.js', 'assets/react.js', 'assets/index.css', 'assets/font.woff2'];
const TOTAL = gzipped(...LOADED);
const PAGE = `<!doctype html><html><head>
  <script type="module" crossorigin src="/assets/index.js"></script>
  <link rel="modulepreload" crossorigin href="/assets/react.js">
  <link rel="stylesheet" crossorigin href="/assets/index.css">
  <link rel="preload" as="font" href="/assets/font.woff2">
</head><body></body></html>`;

let root;
const limitFile = () => join(root, 'first-download.json');
const setPage = (html) => writeFileSync(join(root, 'dist/index.html'), html);
const setLimit = (gzipBytes, toleranceBytes = 100) =>
  writeFileSync(limitFile(), JSON.stringify({ gzipBytes, toleranceBytes }));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'first-download-'));
  for (const [name, content] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, 'dist', name)), { recursive: true });
    writeFileSync(join(root, 'dist', name), content);
  }
  setPage(PAGE);
  setLimit(TOTAL);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the files index.html loads', () => {
  it('are its scripts, modulepreloads, stylesheets and preloads', () => {
    expect(loadedFiles(PAGE)).toEqual(LOADED);
  });

  it('count once when loaded twice', () => {
    setPage(PAGE.replace('</head>', '<link rel="modulepreload" href="/assets/index.js"></head>'));
    expect(checkFirstDownload(root).total).toBe(TOTAL);
  });

  it('leave out addresses outside the site', () => {
    expect(
      loadedFiles(`<link href="https://fonts.googleapis.com/css2?family=Poppins&display=swap" rel="stylesheet">
        <script src="//cdn.example.com/a.js"></script>`),
    ).toEqual([]);
  });

  it('are read whatever the order of the attributes, the quotes and the line breaks', () => {
    expect(
      loadedFiles(`<LINK crossorigin href='/assets/a.css'
        rel='stylesheet' /><script src=/assets/b.js type=module></script><link rel="preload stylesheet" href="./assets/c.css?v=1">`),
    ).toEqual(['assets/a.css', 'assets/b.js', 'assets/c.css']);
  });

  it('leave out icons, lazy attributes, comments and the text of inline scripts', () => {
    expect(
      loadedFiles(`<link rel="icon" href="/icon.svg"><link rel="preconnect" href="/x">
        <!-- <script src="/assets/old.js"></script> -->
        <script data-src="/assets/data.js">const tag = '<link rel="stylesheet" href="/assets/text.css">';</script>`),
    ).toEqual([]);
  });
});

describe('the check', () => {
  it('passes up to the tolerance, and totals JS, CSS and the rest', () => {
    setLimit(TOTAL - 100);
    const result = checkFirstDownload(root);
    expect(result).toMatchObject({ ok: true, total: TOTAL });
    expect(result.verdict).toContain('within the limit');
    const format = (bytes) => bytes.toLocaleString('en-US');
    const row = (name) => result.table.split('\n').find((line) => line.includes(`**${name}**`));
    expect(row('JS')).toContain(format(gzipped('assets/index.js', 'assets/react.js')));
    expect(row('CSS')).toContain(format(gzipped('assets/index.css')));
    expect(row('Other')).toContain(format(gzipped('assets/font.woff2')));
    expect(row('Total')).toContain(format(TOTAL));
  });

  it('fails above the tolerance and says by how much', () => {
    setLimit(TOTAL - 107);
    const { ok, verdict } = checkFirstDownload(root);
    expect(ok).toBe(false);
    expect(verdict).toContain(', 7 over the limit');
  });

  it('passes well below the number and says what it can come down to', () => {
    setLimit(TOTAL + 101);
    const { ok, verdict } = checkFirstDownload(root);
    expect(ok).toBe(true);
    expect(verdict).toContain(`can come down to ${TOTAL}`);
  });

  it('writes the total with --write and keeps the tolerance', () => {
    setLimit(1, 55);
    expect(checkFirstDownload(root, { write: true }).ok).toBe(true);
    expect(JSON.parse(readFileSync(limitFile(), 'utf8'))).toEqual({ gzipBytes: TOTAL, toleranceBytes: 55 });
    expect(checkFirstDownload(root).ok).toBe(true);
  });

  it('writes a first file with a tolerance of 1024', () => {
    rmSync(limitFile());
    checkFirstDownload(root, { write: true });
    expect(JSON.parse(readFileSync(limitFile(), 'utf8'))).toEqual({ gzipBytes: TOTAL, toleranceBytes: 1024 });
  });

  it('fails without a build, and --write leaves the number alone', () => {
    rmSync(join(root, 'dist'), { recursive: true });
    const { ok, verdict } = checkFirstDownload(root, { write: true });
    expect(ok).toBe(false);
    expect(verdict).toContain('npm run build');
    expect(JSON.parse(readFileSync(limitFile(), 'utf8')).gzipBytes).toBe(TOTAL);
  });

  it('fails when it cannot measure or compare', () => {
    writeFileSync(limitFile(), '{}');
    expect(checkFirstDownload(root).ok).toBe(false);
    setLimit(TOTAL);
    setPage('<html></html>');
    expect(checkFirstDownload(root).ok).toBe(false);
    setPage('<script src="/assets/gone.js"></script>');
    expect(checkFirstDownload(root).verdict).toContain('assets/gone.js');
  });
});

describe('the command', () => {
  const run = (env = {}) => {
    const script = join(root, 'scripts/first-download.mjs');
    cpSync(SCRIPT, script);
    return spawnSync(process.execPath, [script], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: '', ...env },
    });
  };

  it('exits 0 within the limit and 1 above it', () => {
    expect(run().status).toBe(0);
    setLimit(1);
    const { status, stderr } = run();
    expect(status).toBe(1);
    expect(stderr).toContain('over the limit');
  });

  it('adds the table and the verdict to the job summary', () => {
    const summary = join(root, 'summary.md');
    writeFileSync(summary, 'before\n');
    run({ GITHUB_STEP_SUMMARY: summary });
    const text = readFileSync(summary, 'utf8');
    expect(text).toMatch(/^before\n### First download\n\nThe first download is /);
    expect(text).toContain('| assets/index.js');
    expect(existsSync(limitFile())).toBe(true);
  });
});
