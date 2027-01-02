/** scripts/react-compiler.ts: the files the React Compiler leaves as they are written, and its own code in the others. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseSync } from 'vite';
import { firstDownload, isCompilerMemory } from '../react-compiler';

let root;
const write = (file, text) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
};
/** The files main.tsx reaches, relative to the root and in order of name. */
const reached = () =>
  [...firstDownload(path.join(root, 'main.tsx'), { '@': root, '@kit': path.join(root, 'kit') })]
    .map((file) => path.relative(root, file).split(path.sep).join('/'))
    .sort();

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'first-download-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('firstDownload', () => {
  it('follows static imports through every file, and a circle of them once', () => {
    write('main.tsx', "import App from './App';\nimport './side';\nimport 'react';\nimport './main.css';\n");
    write('main.css', '');
    write('side.ts', 'export {};\n');
    write('App.tsx', "import { b } from './b';\nexport default b;\n");
    write('b.ts', "import App from './App';\nexport const b = App;\n");
    expect(reached()).toEqual(['App.tsx', 'b.ts', 'main.tsx', 'side.ts']);
  });

  it('stops at a lazy import, and at a type import', () => {
    write('main.tsx', "const Page = import('./Page');\nimport type { A } from './a';\nexport type { C } from './c';\nexport { Page };\nexport type D = A;\n");
    for (const file of ['Page.tsx', 'a.ts', 'c.ts']) write(file, 'export {};\n');
    expect(reached()).toEqual(['main.tsx']);
  });

  it('follows an import whose every name is a type: the build keeps it', () => {
    write('main.tsx', "import { type B } from './b';\nexport type D = B;\n");
    write('b.ts', 'export type B = string;\n');
    expect(reached()).toEqual(['b.ts', 'main.tsx']);
  });

  it('follows a file that passes on what another exports', () => {
    write('main.tsx', "export { x } from './x';\nexport * from './y';\n");
    write('x.ts', 'export const x = 1;\n');
    write('y.ts', 'export const y = 1;\n');
    expect(reached()).toEqual(['main.tsx', 'x.ts', 'y.ts']);
  });

  it('reads the aliases, the index of a folder, and a name that only starts like an alias', () => {
    write('main.tsx', "import '@/lib/one';\nimport '@kit/Button';\nimport '@kitchen/sink';\n");
    write('lib/one.ts', 'export {};\n');
    write('kit/Button/index.tsx', 'export {};\n');
    write('kitchen/sink.ts', 'export {};\n');
    expect(reached()).toEqual(['kit/Button/index.tsx', 'lib/one.ts', 'main.tsx']);
  });
});

describe('isCompilerMemory', () => {
  const statement = (code) => parseSync('code.js', code).program.body[0];

  it.each([
    'if ($[0] !== size) { t0 = make(size); } else { t0 = $[1]; }',
    'if ($[0] !== a || $[1] !== b || $[2] !== c) { t0 = a; }',
    "if ($[4] === Symbol.for('react.memo_cache_sentinel')) { t0 = []; }",
    '$[0] = size;',
    't0 = $[1];',
  ])('knows the compiler wrote %s', (code) => {
    expect(isCompilerMemory(statement(code))).toBe(true);
  });

  it('knows the check inside an if, where coverage counts each side of it', () => {
    expect(isCompilerMemory(statement('if ($[0] !== a || $[1] !== b) {}').test)).toBe(true);
  });

  it.each([
    'if (size === small) { t0 = 1; } else { t0 = 2; }',
    'if ($[0] !== a || open) { t0 = a; }',
    'if (rows[0] !== a) { t0 = a; }',
    't0 = make(size);',
    'rows[0] = size;',
    'make(size);',
    'open || make(size);',
  ])('counts %s', (code) => {
    const node = statement(code);
    expect(isCompilerMemory(node)).toBe(false);
    if (node.expression) expect(isCompilerMemory(node.expression)).toBe(false);
  });
});
