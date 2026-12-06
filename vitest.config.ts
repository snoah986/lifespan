import { defineConfig } from 'vitest/config';

export default defineConfig({
  // UI tests render panels to static markup; match the app's automatic JSX runtime (tsconfig.ui.json).
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tools/**/*.test.ts'],
  },
});
