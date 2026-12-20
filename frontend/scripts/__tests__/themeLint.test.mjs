// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkThemeRule, colourVariables, countThemeFindings, inThemeScope } from '../themeLint.mjs';

const FRONTEND_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const variables = colourVariables('// Primary\n$primary-color: #018156;\n$primary-hover: #016547;\n$white: #FFFFFF;\n/* $not-a-variable: #000; */\n');
const rulesOf = (rel, text) => checkThemeRule(rel, text, { variables }).map((f) => [f.line, f.rule, f.match]);

describe('colourVariables', () => {
  it('reads the names a colours file defines, not those in its comments', () => {
    expect(variables).toEqual(['primary-color', 'primary-hover', 'white']);
  });
});

describe('inThemeScope', () => {
  it('reads every stylesheet and script under features/, landing aside', () => {
    expect(inThemeScope('src/features/app/pages/Home.scss')).toBe(true);
    expect(inThemeScope('src/features/app/pages/Home.tsx')).toBe(true);
    expect(inThemeScope('src/features/scrum/model.ts')).toBe(true);
    expect(inThemeScope('src/features/auth/x.css')).toBe(true);
    expect(inThemeScope('src/features/landing/LandingPage.scss')).toBe(false);
    expect(inThemeScope('src/components/Button/Button.scss')).toBe(false);
    expect(inThemeScope('src/styles/_mixins.scss')).toBe(false);
    expect(inThemeScope('src/features/app/notes.md')).toBe(false);
  });
});

describe('checkThemeRule', () => {
  it('finds a Sass colour variable from _colors.scss, by its whole name', () => {
    const text = '.a {\n  color: $primary-color;\n  background: m.$white;\n  border-color: $primary-color-ish;\n  margin: $space;\n}\n';
    expect(rulesOf('src/features/a/A.scss', text)).toEqual([
      [2, 'sass-variable', '$primary-color'],
      [3, 'sass-variable', '$white'],
    ]);
  });

  it('finds the Sass colour functions, and lets color-mix() through', () => {
    const text = [
      '.a {',
      '  background: rgba($primary-color, 0.1);',
      '  color: rgb( $white );',
      '  border-color: darken(#ddd, 10%);',
      '  outline-color: lighten(#ddd, 10%);',
      '  fill: color.adjust(#ddd, $lightness: -5%);',
      '  stroke: color.scale(#ddd, $lightness: -5%);',
      '  caret-color: mix(#fff, #000, 50%);',
      '  text-decoration-color: color.mix(#fff, #000);',
      '  column-rule-color: color-mix(in srgb, var(--gt-primary) 10%, transparent);',
      '}',
    ].join('\n');
    expect(rulesOf('src/features/a/A.scss', text).filter(([, rule]) => rule === 'sass-function')).toEqual([
      [2, 'sass-function', 'rgba($'],
      [3, 'sass-function', 'rgb( $'],
      [4, 'sass-function', 'darken('],
      [5, 'sass-function', 'lighten('],
      [6, 'sass-function', 'color.adjust('],
      [7, 'sass-function', 'color.scale('],
      [8, 'sass-function', 'mix('],
      [9, 'sass-function', 'mix('],
    ]);
  });

  it('finds a direct ramp step unless a theme-constant comment on its line says why', () => {
    const text = [
      '.a {',
      '  color: var(--gt-gray-500);',
      '  background: var(--gt-green-50); /* theme-constant: the mint wash of the brand card */',
      '  border-color: var(--gt-night-700); // theme-constant: the edge reads on both canvases',
      '  outline-color: var(--gt-blue-300); /* theme-constant: */',
      '  /* theme-constant: on the line above only */',
      '  fill: var(--gt-purple-600, #7d3c98);',
      '  stroke: var(--gt-red-300);',
      '  caret-color: var(--gt-amber-400);',
      '  text-decoration-color: var(--gt-primary);',
      '  column-rule-color: var(--gt-gold);',
      '  border-top-color: var(--gt-ucsc-blue);',
      '  border-left-color: var(--gt-dark-900);',
      '}',
    ].join('\n');
    expect(rulesOf('src/features/a/A.scss', text)).toEqual([
      [2, 'ramp-step', 'var(--gt-gray-500'],
      [5, 'ramp-step', 'var(--gt-blue-300'],
      [7, 'ramp-step', 'var(--gt-purple-600'],
      [8, 'ramp-step', 'var(--gt-red-300'],
      [9, 'ramp-step', 'var(--gt-amber-400'],
    ]);
  });

  it('finds a ramp step in a script, and none in a comment', () => {
    const text = "// var(--gt-gray-500) was the old colour\nexport const fill = 'var(--gt-green-500)';\nexport const wash = 'var(--gt-gray-100)'; // theme-constant: the chart's paper\n";
    expect(rulesOf('src/features/a/chart.ts', text)).toEqual([[2, 'ramp-step', 'var(--gt-green-500']]);
  });

  it('finds a raw rgb() or rgba() colour unless the file carries a ledger comment', () => {
    const text = '.a {\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);\n  color: rgb(1 2 3);\n  background: color-mix(in srgb, rgba(0, 0, 0, 0.5) 50%, transparent);\n}\n';
    expect(rulesOf('src/features/a/A.scss', text)).toEqual([
      [2, 'raw-rgb', 'rgba('],
      [3, 'raw-rgb', 'rgb('],
      [4, 'raw-rgb', 'rgba('],
    ]);
    expect(rulesOf('src/features/a/A.scss', `// The shadows are left as raw rgba: no shadow token is the same shadow.\n${text}`)).toEqual([]);
    expect(rulesOf('src/features/a/chart.tsx', "const c = 'rgba(1, 2, 3, 0.5)';\n")).toEqual([[1, 'raw-rgb', 'rgba(']]);
  });

  it('finds a [data-theme] selector in a stylesheet, not in a script', () => {
    const scss = '[data-theme="dark"] .a {\n  color: var(--gt-text-primary);\n}\n.b:is([ data-theme=dark ] *) {\n  color: var(--gt-text-primary);\n}\n/* [data-theme="dark"] in a comment */\n';
    expect(rulesOf('src/features/a/A.scss', scss)).toEqual([
      [1, 'theme-selector', '[data-theme'],
      [4, 'theme-selector', '[ data-theme'],
    ]);
    expect(rulesOf('src/features/a/a.css', ':root[data-theme] { --x: 1; }\n')).toEqual([[1, 'theme-selector', '[data-theme']]);
    expect(rulesOf('src/features/a/theme.ts', "document.querySelector('[data-theme]');\n")).toEqual([]);
  });

  it('reads nothing outside its scope', () => {
    expect(rulesOf('src/features/landing/Landing.scss', '.a { color: $white; background: rgba(0,0,0,.1); }\n')).toEqual([]);
    expect(rulesOf('src/components/Tag/Tag.scss', '[data-theme="dark"] .a { color: var(--gt-gray-500); }\n')).toEqual([]);
  });
});

describe('countThemeFindings', () => {
  it('counts by file and by every folder above it, listing a clean folder at zero', () => {
    const findings = [
      { file: 'src/features/app/pages/Home.scss' },
      { file: 'src/features/app/pages/Home.scss' },
      { file: 'src/features/app/components/Roster/Roster.scss' },
    ];
    const read = [
      'src/features/app/pages/Home.scss',
      'src/features/app/components/Roster/Roster.scss',
      'src/features/scrum/scrum.scss',
      'src/features/landing/Landing.scss',
      'src/components/Tag/Tag.scss',
    ];
    expect(countThemeFindings(findings, read, 'frontend/')).toEqual({
      files: { 'frontend/src/features/app/components/Roster/Roster.scss': 1, 'frontend/src/features/app/pages/Home.scss': 2 },
      folders: {
        'frontend/src/features': 3,
        'frontend/src/features/app': 3,
        'frontend/src/features/app/components': 1,
        'frontend/src/features/app/components/Roster': 1,
        'frontend/src/features/app/pages': 2,
        'frontend/src/features/scrum': 0,
      },
      total: 3,
    });
  });
});

describe('npm run lint:design', () => {
  const run = (...args) => spawnSync(process.execPath, ['scripts/design-adherence.mjs', ...args], { cwd: FRONTEND_ROOT, encoding: 'utf8' });

  it('prints only the counts with --report --json, and fails without --report exactly when the rule finds something', () => {
    const report = run('--report', '--json');
    expect(report.status, report.stderr).toBe(0);
    const counts = JSON.parse(report.stdout);
    expect(Object.keys(counts)).toEqual(['files', 'folders', 'total']);
    expect(Object.values(counts.files).reduce((sum, n) => sum + n, 0)).toBe(counts.total);
    expect(counts.folders['frontend/src/features']).toBe(counts.total);
    expect(Object.keys(counts.folders).some((folder) => folder.startsWith('frontend/src/features/landing'))).toBe(false);

    const people = run('--report');
    expect(people.status).toBe(0);
    expect(people.stdout).toMatch(counts.total === 0 ? /the theme rule finds nothing/ : /the theme rule, report only/);

    expect(run().status).toBe(counts.total === 0 ? 0 : 1);
  }, 60000);

  it('refuses an argument it does not take', () => {
    expect(run('--reprot').status).toBe(2);
  }, 60000);
});
