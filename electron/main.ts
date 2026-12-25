/**
 * Electron main process: one window, and save files on disk (JSON, one file per life, in the user's app-data
 * folder). The simulation itself runs in the renderer; it is pure TypeScript and needs nothing from here.
 *
 * Milestone 1 stores saves as JSON files. SQLite (better-sqlite3) arrives when saves outgrow that — see DESIGN.md.
 */
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setupAutoUpdates } from './updater';

const SAVE_ID = /^[a-z0-9_-]{1,80}$/i;

function savesDir(): string {
  const dir = join(app.getPath('userData'), 'saves');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function savePath(id: string): string {
  if (!SAVE_ID.test(id)) throw new Error(`invalid save id "${id}"`);
  return join(savesDir(), `${id}.json`);
}

ipcMain.handle('saves:list', () =>
  readdirSync(savesDir())
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ id: f.slice(0, -5), modified: statSync(join(savesDir(), f)).mtimeMs }))
    .sort((a, b) => b.modified - a.modified),
);

ipcMain.handle('saves:read', (_e, id: string) => readFileSync(savePath(id), 'utf8'));

ipcMain.handle('saves:write', (_e, id: string, json: string) => {
  // Write-then-rename so a crash mid-save never corrupts an Ironman life.
  const target = savePath(id);
  writeFileSync(`${target}.tmp`, json, 'utf8');
  renameSync(`${target}.tmp`, target);
});

ipcMain.handle('saves:remove', (_e, id: string) => rmSync(savePath(id), { force: true }));

ipcMain.handle('app:toggleFullscreen', (e, on?: boolean) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.setFullScreen(on ?? !win.isFullScreen());
});

ipcMain.handle('app:quit', () => app.quit());

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1920,
    height: 1080,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: '#14161a',
    title: 'LIFESPAN',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });
  // External links open in the system browser, never inside the game.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  const devUrl = process.env.LIFESPAN_DEV_URL;
  if (devUrl) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, '..', 'dist', 'renderer', 'index.html'));
}

void app.whenReady().then(() => {
  setupAutoUpdates();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());
