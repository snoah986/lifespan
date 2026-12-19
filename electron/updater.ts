/**
 * Auto-updates from GitHub Releases (electron-updater, NSIS installer builds only).
 *
 * - Only runs in a packaged, installed build: never in dev, and never in the portable .exe (it can't replace itself).
 * - Checks once shortly after start and then every few hours; downloads in the background; installs when the player
 *   quits (or straight away if they press "Restart to update"). Nothing interrupts play.
 * - Status is pushed to the renderer on `updates:status` and can be polled with `updates:get`.
 *
 * Headers: GitHub serves release assets through a redirect to a different host; electron-updater's HTTP executor
 * already strips Authorization / token / cookie headers on cross-origin redirects, so the only header set here is a
 * plain User-Agent (no credentials are ever attached: the releases repo is public).
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import electronUpdater, { type ProgressInfo, type UpdateInfo } from 'electron-updater';
import { canUseSourceUpdates, setupSourceUpdates } from './sourceUpdater';

export type UpdateState =
  | { state: 'disabled'; reason: string }
  | { state: 'idle'; lastChecked?: number }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'up-to-date'; version: string; lastChecked: number }
  | { state: 'error'; message: string; lastChecked?: number };

const FIRST_CHECK_MS = 15_000;
const RECHECK_MS = 4 * 60 * 60 * 1000;

let status: UpdateState = { state: 'disabled', reason: 'Updates are only available in the installed game.' };
let pendingVersion = '';

function broadcast(next: UpdateState): void {
  status = next;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('updates:status', status);
  }
}

/** Why updates are off for this build, if they are. */
function disabledReason(): string | undefined {
  if (!app.isPackaged) return 'Updates are only available in the installed game.';
  if (process.env.PORTABLE_EXECUTABLE_DIR) return 'The portable version does not update itself; download the installer to get updates.';
  if (process.platform !== 'win32') return 'Updates are only published for Windows.';
  return undefined;
}

export function setupAutoUpdates(): void {
  // Run from a git checkout (npm start): pull and rebuild from GitHub instead of using installer releases.
  if (canUseSourceUpdates()) {
    setupSourceUpdates();
    return;
  }

  // IPC is registered even when updates are disabled, so the UI can always ask and get a clear answer.
  ipcMain.handle('updates:get', () => status);

  const reason = disabledReason();
  if (reason) {
    status = { state: 'disabled', reason };
    ipcMain.handle('updates:check', () => status);
    ipcMain.handle('updates:install', () => false);
    return;
  }

  const { autoUpdater } = electronUpdater;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.requestHeaders = { 'User-Agent': `LIFESPAN/${app.getVersion()} (electron-updater)` };
  autoUpdater.logger = { info: (m: unknown) => console.log('[updates]', m), warn: (m: unknown) => console.warn('[updates]', m), error: (m: unknown) => console.error('[updates]', m), debug: () => undefined };

  autoUpdater.on('checking-for-update', () => broadcast({ state: 'checking' }));
  autoUpdater.on('update-available', (info: UpdateInfo) => {
    pendingVersion = info.version;
    broadcast({ state: 'available', version: info.version });
  });
  autoUpdater.on('update-not-available', (info: UpdateInfo) => broadcast({ state: 'up-to-date', version: info.version, lastChecked: Date.now() }));
  autoUpdater.on('download-progress', (p: ProgressInfo) => broadcast({ state: 'downloading', version: pendingVersion, percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info: UpdateInfo) => broadcast({ state: 'downloaded', version: info.version }));
  autoUpdater.on('error', (err: Error) => broadcast({ state: 'error', message: err.message.split('\n')[0] ?? 'Update check failed.', lastChecked: Date.now() }));

  const check = async (): Promise<UpdateState> => {
    // Never start a second check while one is running or an update is waiting to install.
    if (status.state === 'checking' || status.state === 'downloading' || status.state === 'downloaded') return status;
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      broadcast({ state: 'error', message: err instanceof Error ? err.message.split('\n')[0]! : 'Update check failed.', lastChecked: Date.now() });
    }
    return status;
  };

  ipcMain.handle('updates:check', () => check());
  ipcMain.handle('updates:install', () => {
    if (status.state !== 'downloaded') return false;
    // Let the renderer finish its last save first; quitAndInstall closes the windows itself.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return true;
  });

  status = { state: 'idle' };
  setTimeout(() => void check(), FIRST_CHECK_MS);
  setInterval(() => void check(), RECHECK_MS).unref();
}
