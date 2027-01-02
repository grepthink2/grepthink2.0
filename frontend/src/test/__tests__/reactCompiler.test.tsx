/**
 * The tests run what ships: vite.config.ts compiles components here as it does in the build
 * (scripts/react-compiler.ts). Compiled code keeps its memory in numbered slots, `$[0]`.
 */
import { AuthProvider } from '@/lib/auth';

// A default in the props is what the compiler skips, in every component and without a word, when
// @babel/core is version 8 (babel-plugin-react-compiler 1.0.0 reads Babel 7's syntax tree).
function Greeting({ name = 'you' }: { name?: string }) {
  return <p>Hello {name}</p>;
}

it('compiles a component that is not in the first download', () => {
  expect(String(Greeting)).toContain('$[0]');
});

it('leaves the first download as it is written', () => {
  expect(String(AuthProvider)).not.toContain('$[0]');
});
