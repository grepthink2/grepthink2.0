import { configDefaults, defineConfig } from 'vitest/config'
import babel from '@rolldown/plugin-babel'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'fs'
import path from 'path'
import { compilerPreset, isCompilerMemory } from './scripts/react-compiler.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const apiTarget =
    mode === 'prod'
      ? 'https://api.grepthink.com'
      : 'http://localhost:5001';
  const { version } = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as { version: string };
  const alias = {
    '@': path.resolve(__dirname, './src'),
    '@assets': path.resolve(__dirname, './src/assets'),
    '@components': path.resolve(__dirname, './src/components'),
    '@features': path.resolve(__dirname, './src/features'),
    '@styles': path.resolve(__dirname, './src/styles'),
  };

  return {
    // The React Compiler, for the files that load after the first download (scripts/react-compiler.ts).
    plugins: [react(), babel({ presets: [compilerPreset(__dirname, alias)] })],
    envDir: '..', // Point to the root directory for .env file
    // Only VITE_* reaches the browser bundle. The root .env also holds the
    // backend's SUPABASE_SERVICE_ROLE_KEY and SUPABASE_JWT_SECRET; adding a
    // 'SUPABASE_' prefix here would inline them into the client JS.
    envPrefix: ['VITE_'],
    // The release this build is, from package.json; the app reads it as APP_VERSION
    // (src/features/releases/version.ts). Vitest uses this config, so tests see the same value.
    define: {
      __APP_VERSION__: JSON.stringify(version),
    },
    resolve: {
      alias,
    },
    build: {
      rolldownOptions: {
        output: {
          // Vendor code changes far less often than app code; separate chunks
          // stay cached in browsers across deploys.
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/,
              },
              { name: 'supabase', test: /[\\/]node_modules[\\/]@supabase[\\/]/ },
            ],
          },
        },
      },
    },
    server: {
      host: true, // Listen on all addresses (LAN) so other devices can connect over wifi
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
    test: {
      // Component tests need a browser-like DOM; jsdom is enough for Testing Library.
      environment: 'jsdom',
      // The design-system runtime's tests run on React 18, under `npm run design:test`.
      exclude: [...configDefaults.exclude, 'design-system/**'],
      // One jsdom per worker and a fresh window per file, instead of a process per file: the
      // suite runs about three times faster (39 s → 13 s here; 48 s → 27 s with coverage).
      // The sandbox has two consequences: objects made by Node APIs or jsdom internals live in
      // another realm, so toStrictEqual and instanceof can disagree where toEqual passes; and
      // memory is reclaimed by recycling a worker past the limit below, not by GC. `isolate`
      // has no effect in this pool.
      pool: 'vmThreads',
      vmMemoryLimit: '2GB',
      // Expose describe/it/expect/vi globally (Jest-like, no per-file imports).
      globals: true,
      // jest-dom matchers + shared mocks; runs before every test file.
      setupFiles: ['./src/test/setup.ts'],
      // The app uses SCSS; let Vitest process style imports so components render.
      css: true,
      coverage: {
        provider: 'v8',
        // Every source file counts, not only the ones a test happens to import.
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          'src/**/*.test.{ts,tsx}',
          'src/**/__tests__/**',
          'src/test/**',
          'src/**/*.d.ts',
          'src/main.tsx',
          // The kit's design-system previews and their contract: published pages, never imported by the app.
          'src/**/*.preview.tsx',
          'src/components/previewMeta.ts',
        ],
        // The React Compiler's own code, in the components it compiled.
        ignoreNode: isCompilerMemory,
        // text-summary for the terminal, html to browse locally, lcov for Codecov,
        // json-summary for the CI job summary.
        reporter: ['text-summary', 'html', 'lcov', 'json-summary'],
        // 91.4% lines, 86.2% branches on 2026-12-27. Raise these as coverage grows; never
        // lower them to get a build through.
        thresholds: {
          lines: 89,
          statements: 88,
          branches: 84,
          functions: 84,
          // The shared components (all of src/components/ together) keep their own floor, which
          // only goes up too.
          'src/components/**': { lines: 97, statements: 97, branches: 96, functions: 97 },
        },
      },
    },
  };
})
