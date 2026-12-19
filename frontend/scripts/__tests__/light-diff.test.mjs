// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  appliesInTheme,
  approveChanges,
  decodeMappings,
  diffTrees,
  inPaths,
  main,
  normaliseColour,
  normaliseValue,
  parseArgs,
  parseCss,
  resolveVars,
  rootOnly,
  tokenLookup,
  tokenScope,
} from '../light-diff.mjs';

const SCRIPT = fileURLToPath(new URL('../light-diff.mjs', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

describe('normaliseColour', () => {
  it('writes every spelling of one colour the same way', () => {
    for (const spelling of ['#FFF', '#ffffff', '#FFFFFFFF', 'rgb(255, 255, 255)', 'rgb(255 255 255)', 'rgba(255,255,255,1)', 'hsl(0, 0%, 100%)', 'white']) {
      expect(normaliseColour(spelling), spelling).toBe('#ffffff');
    }
    expect(normaliseColour('rgb(1, 129, 86)')).toBe('#018156');
  });

  it('keeps alpha to two decimals, with rgba() for a colour that is not opaque', () => {
    expect(normaliseColour('rgba(0,0,0,.5)')).toBe('rgba(0, 0, 0, 0.5)');
    expect(normaliseColour('rgb(0 0 0 / 50%)')).toBe('rgba(0, 0, 0, 0.5)');
    expect(normaliseColour('#80808080')).toBe('rgba(128, 128, 128, 0.5)');
    expect(normaliseColour('rgba(253, 199, 0, 0.183)')).toBe('rgba(253, 199, 0, 0.18)');
    expect(normaliseColour('transparent')).toBe('rgba(0, 0, 0, 0)');
  });

  it('computes color-mix in srgb as the rgba() it paints', () => {
    expect(normaliseColour('color-mix(in srgb, #018156 14%, transparent)')).toBe('rgba(1, 129, 86, 0.14)');
    expect(normaliseColour('color-mix(in srgb, #018156 10%, transparent)')).toBe(normaliseColour('rgba(1, 129, 86, 0.1)'));
    expect(normaliseColour('color-mix(in srgb, #000000, #ffffff)')).toBe('#808080');
    expect(normaliseColour('color-mix(in srgb, rgba(0, 0, 0, 0.5) 50%, #ffffff)')).toBe('rgba(170, 170, 170, 0.75)');
  });

  it('is null for what is not one colour', () => {
    expect(normaliseColour('1px solid #fff')).toBeNull();
    expect(normaliseColour('var(--gt-primary)')).toBeNull();
  });
});

describe('normaliseValue', () => {
  it('makes colours and spacing one, and leaves strings and urls alone', () => {
    expect(normaliseValue('border', '1px  solid #DADADA')).toBe('1px solid #dadada');
    expect(normaliseValue('content', '"#FFF"')).toBe('"#FFF"');
    expect(normaliseValue('background', 'url(#FFF) #FFF')).toBe('url(#FFF) #ffffff');
    expect(normaliseValue('white-space', 'nowrap')).toBe('nowrap');
    expect(normaliseValue('background', 'linear-gradient(90deg,#EEE 25%,rgb(245 245 245) 37%)')).toBe('linear-gradient(90deg, #eeeeee 25%, #f5f5f5 37%)');
  });

  it('drops a shadow layer of 0 0 0 0 transparent, and reads an empty list as none', () => {
    expect(normaliseValue('box-shadow', '0 1px 2px rgba(0,0,0,.1), 0 0 0 0 transparent')).toBe('0 1px 2px rgba(0, 0, 0, 0.1)');
    expect(normaliseValue('box-shadow', '0 0 0 0 transparent')).toBe('none');
    expect(normaliseValue('box-shadow', '0 0 0 0px rgba(0, 0, 0, 0)')).toBe('none');
    expect(normaliseValue('box-shadow', '0 0 0 1px transparent')).toBe('0 0 0 1px rgba(0, 0, 0, 0)');
    expect(normaliseValue('background', 'transparent')).toBe('rgba(0, 0, 0, 0)');
  });
});

describe('resolveVars and the token scope', () => {
  const tokens = [
    {
      name: 'colors.css',
      css: [
        ':root { --gt-green-500: #018156; --gt-green-400: #1F9E77; --gt-night-850: #161E1A; }',
        ':root, [data-theme="light"] { color-scheme: light; --gt-primary: var(--gt-green-500); --gt-text-link: var(--gt-primary); }',
        "[data-theme='dark'] { --gt-primary: var(--gt-green-400); }",
        ':root, [data-theme] { --gt-ring: 0 0 0 2px var(--gt-text-link); }',
      ].join('\n'),
    },
  ];

  it('resolves aliases of aliases to a fixed point, in the light and the dark scope', () => {
    const light = tokenLookup(tokenScope(tokens, 'light'));
    const dark = tokenLookup(tokenScope(tokens, 'dark'));
    expect(resolveVars('var(--gt-ring)', light)).toBe('0 0 0 2px #018156');
    expect(resolveVars('var(--gt-ring)', dark)).toBe('0 0 0 2px #1F9E77');
  });

  it('resolves dark to the light values where there is no dark block', () => {
    const lightOnly = [{ name: 'colors.css', css: ':root { --gt-green-500: #018156; --gt-primary: var(--gt-green-500); }' }];
    expect(resolveVars('var(--gt-primary)', tokenLookup(tokenScope(lightOnly, 'dark')))).toBe('#018156');
  });

  it('keeps a name no token file declares, with its fallback resolved, and survives a cycle', () => {
    const lookup = tokenLookup(new Map([['--gt-a', 'var(--gt-b)'], ['--gt-b', 'var(--gt-a)'], ['--gt-c', 'red']]));
    expect(resolveVars('var(--local, var(--gt-c))', lookup)).toBe('var(--local, red)');
    expect(resolveVars('var(--gt-missing)', lookup)).toBe('var(--gt-missing)');
    expect(resolveVars('var(--gt-a)', lookup)).toContain('var(--gt-');
  });
});

describe('parseCss and decodeMappings', () => {
  it('reads declarations with the blocks around them and where they start', () => {
    const css = '@charset "UTF-8";\n/* a { b: c } */\n@media (min-width: 1px) {\n  .a:not(.b) {\n    content: "{;}";\n    color: red;\n  }\n}\n';
    expect(parseCss(css)).toEqual([
      { context: ['@media (min-width: 1px)', '.a:not(.b)'], property: 'content', value: '"{;}"', line: 4, col: 4 },
      { context: ['@media (min-width: 1px)', '.a:not(.b)'], property: 'color', value: 'red', line: 5, col: 4 },
    ]);
  });

  it('decodes a source map\'s segments', () => {
    expect(decodeMappings('AAAA;AACA,EAAE;;')).toEqual([[[0, 0, 0, 0]], [[0, 0, 1, 0], [2, 0, 1, 2]], [], []]);
  });
});

describe('rules and themes', () => {
  it('knows a rule that names only the root element', () => {
    expect(rootOnly(':root')).toBe(true);
    expect(rootOnly(':root, [data-theme="light"]')).toBe(true);
    expect(rootOnly('html[data-theme=dark]')).toBe(true);
    expect(rootOnly(':root, body')).toBe(false);
    expect(rootOnly('[data-theme="dark"] .card')).toBe(false);
  });

  it('knows a rule that cannot match in a theme', () => {
    expect(appliesInTheme('[data-theme="dark"] .card', 'light')).toBe(false);
    expect(appliesInTheme('[data-theme="dark"] .card', 'dark')).toBe(true);
    expect(appliesInTheme('.card, [data-theme="dark"] .card', 'light')).toBe(true);
    expect(appliesInTheme('.card:not([data-theme="dark"])', 'light')).toBe(true);
  });
});

describe('diffTrees', () => {
  const tokens = [{ name: 'colors.css', file: 'src/styles/tokens/colors.css', css: ':root { --gt-gray-0: #FFFFFF; --gt-surface: var(--gt-gray-0); --gt-shadow-edge: 0 0 0 0 transparent; }' }];
  const decl = (selector, property, value, file = 'src/a.scss') => ({ via: 'src/a.scss', file, line: 1, selector, rule: selector, atRule: false, property, value });

  it('reports values that moved and declarations one side has, but not a spelling or a shadow that draws nothing', () => {
    const base = {
      tokens,
      declarations: [decl('.a', 'color', '#FFF'), decl('.a', 'border-color', '#DADADA'), decl('.a', 'margin', '0'), decl('.a', 'box-shadow', '0 1px 2px #000')],
    };
    const branch = {
      tokens,
      declarations: [
        decl('.a', 'color', 'var(--gt-surface)'),
        decl('.a', 'border-color', '#BDBDBD'),
        decl('.a', 'box-shadow', '0 1px 2px #000, var(--gt-shadow-edge)'),
        decl('.b', 'box-shadow', 'var(--gt-shadow-edge)'),
        decl('.b', 'padding', '4px'),
        decl('[data-theme="dark"] .a', 'color', 'red'),
      ],
    };
    expect(diffTrees(base, branch)).toEqual([
      { file: 'src/a.scss', line: 1, selector: '.a', property: 'border-color', base: '#dadada', branch: '#bdbdbd' },
      { file: 'src/a.scss', line: 1, selector: '.a', property: 'margin', base: '0', branch: null },
      { file: 'src/a.scss', line: 1, selector: '.b', property: 'padding', base: null, branch: '4px' },
    ]);
  });

  it('compares what the root gets, wherever the declaration is written', () => {
    const base = { tokens, declarations: [decl(':root', 'color-scheme', 'light', 'src/index.css')] };
    const moved = { tokens: [...tokens, { name: 'spacing.css', file: 'src/styles/tokens/spacing.css', css: ':root, [data-theme="light"] { color-scheme: light; }\n[data-theme="dark"] { color-scheme: dark; }' }], declarations: [] };
    expect(diffTrees(base, moved)).toEqual([]);
    expect(diffTrees(base, moved, { theme: 'dark' })).toEqual([
      { file: 'src/styles/tokens/spacing.css', line: 2, selector: '[data-theme=dark]', property: 'color-scheme', base: 'light', branch: 'dark' },
    ]);
  });
});

describe('approveChanges', () => {
  const change = (property, base, branch, file = 'src/a.scss') => ({ file, line: 1, selector: '.a', property, base, branch });

  it('approves a change whose only difference is from colours that became to', () => {
    const allow = [{ file: null, property: null, from: '#212B36', to: '#303030', max: null, note: 'dark text' }];
    const [approved, other, text] = approveChanges(
      [change('border', '1px solid #212b36', '1px solid #303030'), change('color', '#111111', '#303030'), change('border', '1px solid #212b36', '2px solid #303030')],
      allow,
    );
    expect(approved).toMatchObject({ approved: true, note: 'dark text' });
    expect(other.approved).toBe(false);
    expect(text.approved).toBe(false);
  });

  it('matches the entry\'s file and property when set, any colour when from is null, and caps at max', () => {
    const allow = [{ file: 'src/b.scss', property: 'border-color', from: null, to: '#bdbdbd', max: 1 }];
    const result = approveChanges(
      [change('border-color', '#dadada', '#bdbdbd', 'src/b.scss'), change('border-color', '#cccccc', '#bdbdbd', 'src/b.scss'), change('border-color', '#dadada', '#bdbdbd'), change('color', '#dadada', '#bdbdbd', 'src/b.scss')],
      allow,
    );
    expect(result.map((c) => c.approved)).toEqual([true, false, false, false]);
  });

  it('approves nothing without entries, nor a declaration only one side has', () => {
    expect(approveChanges([change('color', '#000000', '#ffffff')], [])[0].approved).toBe(false);
    const allow = [{ file: null, property: null, from: null, to: '#ffffff' }];
    expect(approveChanges([change('color', null, '#ffffff')], allow)[0].approved).toBe(false);
  });

  it('approves a removed declaration by its file, its property and the value it had', () => {
    const entry = { file: 'src/a.scss', property: 'color-scheme', removed: 'light', max: null, note: 'the page sets it' };
    const gone = change('color-scheme', 'light', null);
    const result = approveChanges(
      [
        gone,
        change('color-scheme', 'dark', null),
        change('color-scheme', 'light', 'dark'),
        change('color-scheme', null, 'light'),
        change('color-scheme', 'light', null, 'src/b.scss'),
        change('color', 'light', null),
      ],
      [entry],
    );
    expect(result.map((c) => c.approved)).toEqual([true, false, false, false, false, false]);
    expect(result[0].note).toBe('the page sets it');
    expect(approveChanges([gone, gone], [{ ...entry, max: 1 }]).map((c) => c.approved)).toEqual([true, false]);
  });

  it('approves one declaration by its selector and both its values, one that is new included', () => {
    const at = (selector, property, base, branch, file) => ({ ...change(property, base, branch, file), selector });
    const added = { file: 'src/a.scss', selector: '.tab:focus-visible', property: 'box-shadow', base: null, branch: '0 0 0 2px #2771ff', note: 'the ring shows' };
    const faded = { file: 'src/a.scss', selector: '.unsend', property: 'opacity', base: '0.85', branch: '0.9' };
    const ring = at('.tab:focus-visible', 'box-shadow', null, '0 0 0 2px #2771ff');
    const result = approveChanges(
      [
        ring,
        at('.unsend', 'opacity', '0.85', '0.9'),
        ring,
        at('.tab', 'box-shadow', null, '0 0 0 2px #2771ff'),
        at('.tab:focus-visible', 'box-shadow', 'none', '0 0 0 2px #2771ff'),
        at('.tab:focus-visible', 'box-shadow', null, '0 0 0 4px #2771ff'),
        at('.tab:focus-visible', 'outline', null, '0 0 0 2px #2771ff'),
        at('.tab:focus-visible', 'box-shadow', null, '0 0 0 2px #2771ff', 'src/b.scss'),
      ],
      [added, faded],
    );
    expect(result.map((c) => c.approved)).toEqual([true, true, false, false, false, false, false, false]);
    expect(result[0].note).toBe('the ring shows');
    expect(approveChanges([ring, ring], [{ ...added, max: 2 }]).map((c) => c.approved)).toEqual([true, true]);
  });
});

describe('parseArgs and inPaths', () => {
  it('requires --base and reads the rest', () => {
    expect(() => parseArgs([])).toThrow(/--base/);
    expect(() => parseArgs(['--base'])).toThrow(/needs a value/);
    expect(() => parseArgs(['--base', 'x', '--theme', 'blue'])).toThrow(/light or dark/);
    expect(() => parseArgs(['--base', 'x', '--what'])).toThrow(/unknown/);
    expect(parseArgs(['--base=abc', '--paths', 'frontend/src/a/, ./frontend/src/b.scss', '--theme', 'dark', '--json'])).toMatchObject({
      base: 'abc',
      paths: ['frontend/src/a', 'frontend/src/b.scss'],
      theme: 'dark',
      json: true,
    });
  });

  it('keeps a file that is one of the paths or under one', () => {
    expect(inPaths('frontend/src/a/x.scss', ['frontend/src/a'])).toBe(true);
    expect(inPaths('frontend/src/ab/x.scss', ['frontend/src/a'])).toBe(false);
    expect(inPaths('frontend/src/b.scss', ['frontend/src/b.scss'])).toBe(true);
    expect(inPaths('anything', [])).toBe(true);
  });
});

// A repository with a frontend/ folder: a commit, then a working tree that changes it.
const BASE_FILES = {
  'frontend/package.json': '{ "name": "fixture", "private": true }\n',
  'frontend/src/styles/tokens/colors.css': ':root {\n  --gt-green-400: #1F9E77;\n  --gt-green-500: #018156;\n  --gt-gray-0: #FFFFFF;\n  --gt-primary: var(--gt-green-500);\n  --gt-surface: var(--gt-gray-0);\n}\n',
  'frontend/src/styles/tokens/spacing.css': ':root {\n  --gt-space-2: 8px;\n  --gt-space-3: 12px;\n}\n',
  'frontend/src/index.css': ':root {\n  color-scheme: light;\n  background-color: var(--gt-surface);\n}\n',
  'frontend/src/styles/_mixins.scss': '@mixin card {\n  padding: var(--gt-space-2);\n  background: var(--gt-surface);\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);\n}\n',
  'frontend/src/components/Card/Card.scss':
    "@use '@styles/mixins' as m;\n\n.card {\n  @include m.card;\n  color: #018156;\n}\n\n.card__title {\n  color: #212B36;\n}\n\n.card__tint {\n  background: rgba(1, 129, 86, 0.1);\n}\n",
  'frontend/src/features/home/Home.scss': "@use '../../styles/mixins' as m;\n\n.home {\n  @include m.card;\n  border-color: #DADADA;\n  outline-color: #fff;\n}\n",
};
const BRANCH_FILES = {
  'frontend/src/styles/tokens/colors.css':
    ':root {\n  --gt-green-400: #1F9E77;\n  --gt-green-500: #018156;\n  --gt-gray-0: #FFFFFF;\n}\n\n' +
    ':root, [data-theme="light"] {\n  color-scheme: light;\n  --gt-primary: var(--gt-green-500);\n  --gt-surface: var(--gt-gray-0);\n}\n\n' +
    '[data-theme="dark"] {\n  color-scheme: dark;\n  --gt-primary: var(--gt-green-400);\n  --gt-surface: #161E1A;\n}\n',
  'frontend/src/styles/tokens/spacing.css':
    ':root {\n  --gt-space-2: 8px;\n  --gt-space-3: 12px;\n}\n\n:root, [data-theme="light"] {\n  --gt-shadow-edge: 0 0 0 0 transparent;\n}\n\n[data-theme="dark"] {\n  --gt-shadow-edge: 0 0 0 1px #2F3834;\n}\n',
  'frontend/src/index.css': ':root {\n  background-color: var(--gt-surface);\n}\n',
  'frontend/src/styles/_mixins.scss': '@mixin card {\n  padding: var(--gt-space-3);\n  background: var(--gt-surface);\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1), var(--gt-shadow-edge);\n}\n',
  'frontend/src/components/Card/Card.scss':
    "@use '@styles/mixins' as m;\n\n.card {\n  @include m.card;\n  color: var(--gt-primary);\n}\n\n.card__title {\n  color: #303030;\n}\n\n" +
    '.card__tint {\n  background: color-mix(in srgb, var(--gt-primary) 10%, transparent);\n}\n\n.card__edge {\n  box-shadow: var(--gt-shadow-edge);\n}\n\n[data-theme="dark"] .card {\n  outline-color: #FFFFFF;\n}\n',
  'frontend/src/features/home/Home.scss': "@use '../../styles/mixins' as m;\n\n.home {\n  @include m.card;\n  border-color: #BDBDBD;\n  outline-color: rgb(255 255 255);\n}\n",
};

describe('the command', () => {
  let repo;
  let frontendRoot;
  let sha;

  const write = (files) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), text);
    }
  };
  const run = async (argv) => {
    let stdout = '';
    let stderr = '';
    const code = await main(argv, {
      cwd: frontendRoot,
      frontendRoot,
      stdout: { write: (s) => (stdout += s) },
      stderr: { write: (s) => (stderr += s) },
    });
    return { code, stdout, stderr };
  };
  const json = async (argv) => {
    const result = await run([...argv, '--json']);
    return { ...result, changes: JSON.parse(result.stdout).changes };
  };

  beforeAll(() => {
    repo = realpathSync(mkdtempSync(join(tmpdir(), 'light-diff-')));
    frontendRoot = join(repo, 'frontend');
    write(BASE_FILES);
    const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args]);
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '--no-verify', '-m', 'base');
    sha = git('rev-parse', 'HEAD').toString().trim();
    write(BRANCH_FILES);
  });

  afterAll(() => {
    if (repo) rmSync(repo, { recursive: true, force: true });
  });

  it('prints the light changes, each against the file it is written in', async () => {
    const { code, changes } = await json(['--base', sha]);
    expect(code).toBe(1);
    expect(changes).toEqual([
      { file: 'frontend/src/components/Card/Card.scss', selector: '.card__title', property: 'color', base: '#212b36', branch: '#303030', approved: false },
      { file: 'frontend/src/features/home/Home.scss', selector: '.home', property: 'border-color', base: '#dadada', branch: '#bdbdbd', approved: false },
      { file: 'frontend/src/styles/_mixins.scss', selector: '.card', property: 'padding', base: '8px', branch: '12px', approved: false },
      { file: 'frontend/src/styles/_mixins.scss', selector: '.home', property: 'padding', base: '8px', branch: '12px', approved: false },
    ]);
  }, 30000);

  it('selects by source file with --paths, inside a stylesheet that loads another folder\'s partial', async () => {
    const components = await json(['--base', sha, '--paths', 'frontend/src/components']);
    expect(components.changes.map((c) => [c.file, c.selector, c.property])).toEqual([['frontend/src/components/Card/Card.scss', '.card__title', 'color']]);
    const mixins = await json(['--base', sha, '--paths', 'frontend/src/styles/_mixins.scss']);
    expect(mixins.changes.map((c) => c.selector)).toEqual(['.card', '.home']);
    const tokens = await run(['--base', sha, '--paths', 'frontend/src/styles/tokens,frontend/src/index.css']);
    expect(tokens.code).toBe(0);
    expect(tokens.stdout).toMatch(/no declaration/);
  }, 30000);

  it('approves the changes an --allow file lists, and fails on the rest', async () => {
    const allow = join(repo, 'allow.json');
    writeFileSync(
      allow,
      JSON.stringify({
        changes: [
          { file: 'frontend/src/features/home/Home.scss', property: 'border-color', from: null, to: '#BDBDBD', max: 1, note: 'borders' },
          { file: null, property: 'color', from: '#212B36', to: '#303030', max: null, note: 'dark text' },
        ],
      }),
    );
    const listed = await json(['--base', sha, '--allow', allow, '--paths', 'frontend/src/components,frontend/src/features/']);
    expect(listed.code).toBe(0);
    expect(listed.changes.map((c) => c.approved)).toEqual([true, true]);
    const all = await run(['--base', sha, '--allow', allow]);
    expect(all.code).toBe(1);
    expect(all.stdout).toMatch(/2 approved, 2 not approved/);
    expect(all.stdout).toMatch(/NOT APPROVED {2}frontend\/src\/styles\/_mixins\.scss:2 {2}\.card \{ padding \}/);
  }, 30000);

  it('resolves the tokens to their dark values with --theme dark', async () => {
    const { code, changes } = await json(['--base', sha, '--theme', 'dark']);
    expect(code).toBe(1);
    const find = (file, selector, property) => changes.find((c) => c.file === file && c.selector === selector && c.property === property);
    expect(find('frontend/src/styles/_mixins.scss', '.card', 'background')).toMatchObject({ base: '#ffffff', branch: '#161e1a' });
    expect(find('frontend/src/styles/_mixins.scss', '.home', 'box-shadow')).toMatchObject({
      base: '0 1px 2px rgba(0, 0, 0, 0.1)',
      branch: '0 1px 2px rgba(0, 0, 0, 0.1), 0 0 0 1px #2f3834',
    });
    expect(find('frontend/src/components/Card/Card.scss', '.card__tint', 'background')).toMatchObject({ base: 'rgba(1, 129, 86, 0.1)', branch: 'rgba(31, 158, 119, 0.1)' });
    expect(find('frontend/src/components/Card/Card.scss', '[data-theme=dark] .card', 'outline-color')).toMatchObject({ base: null, branch: '#ffffff' });
    expect(find('frontend/src/styles/tokens/colors.css', '[data-theme=dark]', 'color-scheme')).toMatchObject({ base: 'light', branch: 'dark' });
    expect(find('frontend/src/index.css', ':root', 'background-color')).toMatchObject({ base: '#ffffff', branch: '#161e1a' });
  }, 30000);

  it('prints only the changes with --json, and caches the base build whole', async () => {
    const { stdout, changes } = await json(['--base', sha]);
    expect(Object.keys(JSON.parse(stdout))).toEqual(['changes']);
    for (const change of changes) expect(Object.keys(change).sort()).toEqual(['approved', 'base', 'branch', 'file', 'property', 'selector']);
    const cache = readdirSync(join(frontendRoot, 'node_modules', '.cache', 'light-diff'));
    expect(cache.filter((name) => name.startsWith(`base-${sha}-`) && name.endsWith('.json'))).toHaveLength(1);
    expect(cache.filter((name) => !name.endsWith('.json'))).toEqual([]);
  }, 30000);

  it('exits 2 on an error', async () => {
    expect((await run([])).code).toBe(2);
    expect((await run(['--base', 'no-such-commit'])).code).toBe(2);
    const missing = await run(['--base', sha, '--allow', join(repo, 'missing.json')]);
    expect(missing.code).toBe(2);
    expect(missing.stderr).toMatch(/approved changes/);
    const bad = join(repo, 'bad.json');
    writeFileSync(bad, JSON.stringify({ changes: [{ file: null, property: null, from: null, to: 'blue-ish' }] }));
    expect((await run(['--base', sha, '--allow', bad])).code).toBe(2);
    for (const entry of [
      { property: 'color-scheme', removed: 'light' },
      { file: 'frontend/src/index.css', removed: 'light' },
      { file: 'frontend/src/index.css', property: 'color-scheme', removed: 1 },
      { file: 'frontend/src/index.css', property: 'color-scheme', removed: 'light', to: '#ffffff' },
    ]) {
      writeFileSync(bad, JSON.stringify({ changes: [entry] }));
      const refused = await run(['--base', sha, '--allow', bad]);
      expect(refused.code).toBe(2);
      expect(refused.stderr).toMatch(/entry 0 approves a removed declaration/);
    }
    const exact = { file: 'frontend/src/index.css', selector: 'a:hover', property: 'color', base: null, branch: '#ffffff' };
    for (const entry of [
      { ...exact, file: null },
      { ...exact, property: undefined },
      { ...exact, base: undefined },
      { ...exact, branch: undefined },
      { ...exact, branch: null },
      { ...exact, branch: 1 },
      { ...exact, to: '#ffffff' },
      { ...exact, from: '#000000' },
      { ...exact, removed: '#000000' },
    ]) {
      writeFileSync(bad, JSON.stringify({ changes: [entry] }));
      const refused = await run(['--base', sha, '--allow', bad]);
      expect(refused.code).toBe(2);
      expect(refused.stderr).toMatch(/entry 0 names a selector/);
    }
  }, 30000);

  it('exits 2 on a path the repository never had, and reads one that only the base has', async () => {
    const wrong = await run(['--base', sha, '--paths', 'frontend/src/components,src/features/home']);
    expect(wrong.code).toBe(2);
    expect(wrong.stderr).toMatch(/names nothing in the repository: src\/features\/home /);
    const home = join(repo, 'frontend/src/features/home/Home.scss');
    const text = readFileSync(home, 'utf8');
    rmSync(dirname(home), { recursive: true });
    try {
      const gone = await json(['--base', sha, '--paths', 'frontend/src/features/home']);
      expect(gone.code).toBe(1);
      expect(gone.changes.map((c) => [c.property, c.branch])).toEqual([['border-color', null], ['outline-color', null]]);
    } finally {
      mkdirSync(dirname(home), { recursive: true });
      writeFileSync(home, text);
    }
  }, 30000);
});

describe('the script', () => {
  it('runs from the repository root as node frontend/scripts/light-diff.mjs', () => {
    const help = spawnSync(process.execPath, ['frontend/scripts/light-diff.mjs', '--help'], { cwd: REPO_ROOT, encoding: 'utf8' });
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/--base <commit>/);
    const unknown = spawnSync(process.execPath, [SCRIPT, '--base', 'no-such-commit'], { cwd: REPO_ROOT, encoding: 'utf8' });
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toMatch(/not in this repository/);
  }, 30000);
});
