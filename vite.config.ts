import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The renderer (React UI + the whole simulation, which is pure TS). Content packs are bundled at build time via
// import.meta.glob in src/ui/content.ts. `base: './'` so the built index.html works from file:// inside Electron.
export default defineConfig({
  root: 'src/ui',
  base: './',
  plugins: [react()],
  server: { port: 5173, fs: { allow: ['../..'] } },
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    target: 'chrome130',
  },
});
