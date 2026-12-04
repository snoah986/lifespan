/** Bundle the Electron main process and preload script into dist-electron/ (CommonJS; electron and electron-updater external). */
import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node' as const,
  format: 'cjs' as const,
  target: 'node22',
  // electron-updater ships in node_modules as a production dependency (electron-builder packs it).
  external: ['electron', 'electron-updater'],
  sourcemap: true,
  logLevel: 'info' as const,
};

await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.cjs' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.cjs' });
