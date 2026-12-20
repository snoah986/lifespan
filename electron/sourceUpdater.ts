/**
 * Updates for a game run from a git checkout (`npm start`), not an installed build.
 *
 * Every few minutes (and when the player presses the button) it fetches the checked-out branch from GitHub. When there
 * are new commits it fast-forwards, reinstalls packages if package-lock.json changed, and rebuilds the UI into a
 * side folder (dist/renderer-next) so the running game is never disturbed. "Reload with update" then swaps the new
 * build in and reloads the window, or restarts the app when the Electron side (electron/, packages) changed.
 *
 * It never discards work: it refuses to update when tracked files have local changes, and only ever fast-forwards.
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export type SourcePhase = 'checking' | 'up-to-date' | 'pulling' | 'installing' | 'building' | 'ready' | 'blocked' | 'error';

export interface SourceStatus {
  state: 'source';
  phase: SourcePhase;
  message: string;
  branch: string;
  commit: string;
}

const FIRST_CHECK_MS = 15_000;
const RECHECK_MS = 5 * 60 * 1000;

let root = '';
let status: SourceStatus = { state: 'source', phase: 'checking', message: 'Checking for updates…', branch: '', commit: '' };
let busy = false;
let needsRestart = false;

function broadcast(next: Partial<SourceStatus>): SourceStatus {
  status = { ...status, ...next };
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('updates:status', status);
  }
  return status;
}

/** Run a command in the checkout; resolves stdout, rejects with the last line of stderr. */
function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    // npm / npx are .cmd scripts on Windows and need a shell there.
    const child = spawn(cmd, args, { cwd: root, shell: process.platform === 'win32', windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', (e) => reject(e));
    child.on('close', (code) => {
      if (code === 0) resolve(out.trim());
      else {
        const lines = (err || out).trim().split('\n').filter(Boolean);
        reject(new Error(`${cmd} ${args[0] ?? ''} failed: ${lines[lines.length - 1] ?? `exit ${code}`}`));
      }
    });
  });
}

const git = (...args: string[]) => run('git', args);

/** True when the game is running from a git checkout this updater can manage. */
export function canUseSourceUpdates(): boolean {
  if (app.isPackaged) return false;
  root = app.getAppPath();
  return existsSync(join(root, '.git'));
}

async function check(): Promise<SourceStatus> {
  if (busy || status.phase === 'ready') return status;
  busy = true;
  try {
    broadcast({ phase: 'checking', message: 'Checking GitHub for new changes…' });
    const branch = await git('rev-parse', '--abbrev-ref', 'HEAD');
    const before = await git('rev-parse', '--short', 'HEAD');
    broadcast({ branch, commit: before });
    if (branch === 'HEAD') return broadcast({ phase: 'blocked', message: 'The game folder is not on a branch, so it cannot update itself.' });

    await git('fetch', '--quiet', 'origin', branch);
    const ahead = Number(await git('rev-list', '--count', `HEAD..origin/${branch}`));
    if (!ahead) return broadcast({ phase: 'up-to-date', message: `Up to date (${branch} @ ${before}).` });

    const dirty = await git('status', '--porcelain', '--untracked-files=no');
    if (dirty) {
      return broadcast({
        phase: 'blocked',
        message: `${ahead} new change${ahead === 1 ? '' : 's'} on ${branch}, but files in the game folder were edited here. Commit or undo them first.`,
      });
    }

    broadcast({ phase: 'pulling', message: `Getting ${ahead} new change${ahead === 1 ? '' : 's'}…` });
    const oldHead = await git('rev-parse', 'HEAD');
    await git('merge', '--ff-only', '--quiet', `origin/${branch}`);
    const changed = (await git('diff', '--name-only', oldHead, 'HEAD')).split('\n');
    const after = await git('rev-parse', '--short', 'HEAD');

    // Reinstall when packages changed, or when node_modules is gone or was touched by a commit (it must never be tracked).
    const packagesBroken = !existsSync(join(root, 'node_modules', '.package-lock.json')) || changed.includes('node_modules');
    if (packagesBroken || changed.some((f) => f === 'package-lock.json' || f === 'package.json')) {
      broadcast({ phase: 'installing', message: 'Installing new packages…' });
      await run('npm', ['install', '--no-audit', '--no-fund']);
    }
    needsRestart ||= changed.some((f) => f.startsWith('electron/') || f === 'package.json' || f === 'package-lock.json');

    broadcast({ phase: 'building', message: 'Building the new version…' });
    const next = join(root, 'dist', 'renderer-next');
    await run('npx', ['vite', 'build', '--outDir', next, '--emptyOutDir', '--logLevel', 'error']);
    if (needsRestart) await run('npx', ['tsx', 'tools/build-electron.ts']);

    return broadcast({
      phase: 'ready',
      commit: after,
      message: `New version ready (${branch} @ ${after}). ${needsRestart ? 'The game will restart' : 'The game will reload'}; your life is saved first.`,
    });
  } catch (err) {
    return broadcast({ phase: 'error', message: `Couldn't update: ${err instanceof Error ? err.message : String(err)}` });
  } finally {
    busy = false;
  }
}

/** Swap the side build in, then reload every window (or restart the app if the Electron side changed). */
function apply(): boolean {
  if (status.phase !== 'ready') return false;
  const live = join(root, 'dist', 'renderer');
  const next = join(root, 'dist', 'renderer-next');
  const old = join(root, 'dist', 'renderer-old');
  rmSync(old, { recursive: true, force: true });
  if (existsSync(live)) renameSync(live, old);
  renameSync(next, live);
  rmSync(old, { recursive: true, force: true });
  if (needsRestart) {
    app.relaunch();
    app.exit(0);
    return true;
  }
  broadcast({ phase: 'up-to-date', message: `Up to date (${status.branch} @ ${status.commit}).` });
  for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.reloadIgnoringCache();
  return true;
}

export function setupSourceUpdates(): void {
  ipcMain.handle('updates:get', () => status);
  ipcMain.handle('updates:check', () => check());
  // Give the renderer a moment to finish the save it starts just before asking.
  ipcMain.handle('updates:install', () => new Promise<boolean>((resolve) => setTimeout(() => resolve(apply()), 300)));
  setTimeout(() => void check(), FIRST_CHECK_MS);
  setInterval(() => void check(), RECHECK_MS).unref();
}
