/**
 * The React Compiler, as vite.config.ts gives it to the dev server, the tests and the build alike.
 *
 * It makes a file larger (one and a half times, for some), so the files of the first download stay
 * as they are written: every file under `src/` that `src/main.tsx` reaches through imports that are
 * not lazy. What a page loads later is compiled. A page taken out of the first download is compiled
 * from then on, and one put into it no longer is, with no list to keep.
 *
 * The compiler leaves out a component it cannot handle, and says nothing.
 * `REACT_COMPILER_LOG=1 npx vite build` prints each one, with the reason.
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { reactCompilerPreset } from '@vitejs/plugin-react';
import { normalizePath, parseSync, type ESTree } from 'vite';

const isFile = (file: string) => statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;

/**
 * The specifiers a module loads as soon as it loads: no `import()`, and no `import type`.
 * `import { type B } from './b'` does load './b' (`verbatimModuleSyntax`).
 */
function staticImports(file: string): string[] {
  return parseSync(file, readFileSync(file, 'utf8')).program.body.flatMap((node) => {
    if (node.type === 'ImportDeclaration') return node.importKind === 'type' ? [] : [node.source.value];
    if (node.type !== 'ExportNamedDeclaration' && node.type !== 'ExportAllDeclaration') return [];
    return node.source && node.exportKind !== 'type' ? [node.source.value] : [];
  });
}

/** Every TypeScript file that `entry` reaches through static imports, itself included. Packages are left out. */
export function firstDownload(entry: string, alias: Record<string, string>): Set<string> {
  const resolve = (specifier: string, importer: string): string | undefined => {
    const name = Object.keys(alias).find((key) => specifier === key || specifier.startsWith(`${key}/`));
    if (!name && !specifier.startsWith('.')) return undefined;
    const target = name
      ? path.join(alias[name], specifier.slice(name.length))
      : path.resolve(path.dirname(importer), specifier);
    return ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((end) => target + end).find(isFile);
  };
  const files = new Set<string>([entry]);
  // A Set's iterator also visits what is added on the way.
  for (const file of files) {
    for (const specifier of staticImports(file)) {
      const found = resolve(specifier, file);
      if (found && /\.tsx?$/.test(found)) files.add(found);
    }
  }
  return files;
}

interface CompilerEvent {
  kind: string;
  fnLoc?: { start: { line: number } } | null;
  /** Why, when the compiler knows that it cannot handle the code (`CompileError`). */
  detail?: { reason?: string };
  /** Why, when the compiler itself failed (`PipelineError`). */
  data?: unknown;
}

/** The compiler as a preset for `@rolldown/plugin-babel`, for every file but the first download's. */
export function compilerPreset(root: string, alias: Record<string, string>) {
  const logger = {
    logEvent(file: string | null, { kind, fnLoc, detail, data }: CompilerEvent) {
      if (kind !== 'CompileError' && kind !== 'PipelineError') return;
      console.log(`not compiled: ${path.relative(root, file ?? '')}:${fnLoc?.start.line ?? '?'} ${detail?.reason ?? String(data)}`);
    },
  };
  const preset = reactCompilerPreset(process.env.REACT_COMPILER_LOG ? { logger } : {});
  const files = [...firstDownload(path.join(root, 'src/main.tsx'), alias)]
    .map((file) => normalizePath(file).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  preset.rolldown.filter = {
    ...preset.rolldown.filter,
    id: { exclude: new RegExp(`^(?:${files.join('|')})(?:\\?|$)`) },
  };
  return preset;
}

/** `$[3]`, a slot of a compiled component's memory. */
function isSlot(node: ESTree.Node): boolean {
  return node.type === 'MemberExpression' && node.computed
    && node.object.type === 'Identifier' && node.object.name === '$';
}

/** `$[3] !== size`, or several of them: has a value changed since the last render? */
function isSlotCheck(node: ESTree.Node): boolean {
  if (node.type === 'LogicalExpression') return isSlotCheck(node.left) && isSlotCheck(node.right);
  return node.type === 'BinaryExpression' && isSlot(node.left);
}

/**
 * Whether the compiler added this piece of code to read or fill a component's memory, for
 * `coverage.ignoreNode`. Nobody wrote those branches, so no test is asked to take them; what is
 * inside them is the component's own code, and still counts.
 */
export function isCompilerMemory(node: ESTree.Node): boolean {
  if (node.type === 'IfStatement') return isSlotCheck(node.test);
  if (node.type === 'LogicalExpression') return isSlotCheck(node);
  if (node.type !== 'ExpressionStatement' || node.expression.type !== 'AssignmentExpression') return false;
  return isSlot(node.expression.left) || isSlot(node.expression.right);
}
