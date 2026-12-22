import { defineConfig } from 'vitest/config';

export default defineConfig({
  // UI tests render panels to static markup; match the app's automatic JSX runtime (tsconfig.ui.json).
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tools/**/*.test.ts'],
    setupFiles: ['src/testing/yieldBetweenTests.ts'],
    // Windows is roughly 3× slower than the machines these budgets were first written on, and a whole-life test plays
    // a complete life (or several) in one go. These are ceilings for a slow machine, not expected runtimes: an
    // individual test that needs more states its own budget in the test body.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Most suites load the whole content folder (68 packs), and the whole-life suites play full lives. Run that in more
    // than four workers on Windows and the workers starve each other: a content load goes from ~1 s to ~35 s and the
    // suite from ~90 s to ~300 s. Four keeps the load down and the wall clock under the Windows budget.
    maxWorkers: 4,
  },
});
