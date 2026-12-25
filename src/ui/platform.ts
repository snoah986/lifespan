/**
 * Saves and window controls. In Electron these go through the preload bridge to real files; in a plain browser
 * (`npm run dev`) they fall back to localStorage so the UI can be developed and tested without Electron.
 */
export interface SaveInfo {
  id: string;
  modified: number;
}

interface Bridge {
  platform: 'electron';
  saves: {
    list(): Promise<SaveInfo[]>;
    read(id: string): Promise<string>;
    write(id: string, json: string): Promise<void>;
    remove(id: string): Promise<void>;
  };
  /** With no argument, the opposite of what it is now. */
  toggleFullscreen(on?: boolean): Promise<void>;
  quit(): Promise<void>;
  /** Absent in older builds and in the browser. */
  updates?: {
    get(): Promise<UpdateState>;
    check(): Promise<UpdateState>;
    install(): Promise<boolean>;
    onStatus(listener: (status: UpdateState) => void): () => void;
  };
}

/** Mirrors `UpdateState` in electron/updater.ts (the renderer can't import from the main process). */
export type UpdateState =
  | { state: 'disabled'; reason: string }
  | { state: 'idle'; lastChecked?: number }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'up-to-date'; version: string; lastChecked: number }
  | { state: 'error'; message: string; lastChecked?: number }
  /** Running from a git checkout: updates are pulled from GitHub and rebuilt (electron/sourceUpdater.ts). */
  | {
      state: 'source';
      phase: 'checking' | 'up-to-date' | 'pulling' | 'installing' | 'building' | 'ready' | 'blocked' | 'error';
      message: string;
      branch: string;
      commit: string;
    };

declare global {
  interface Window {
    lifespan?: Bridge;
  }
}

const PREFIX = 'lifespan-save:';

const browserSaves: Bridge['saves'] = {
  async list() {
    const out: SaveInfo[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(PREFIX)) continue;
        const meta = localStorage.getItem(`${key}:modified`);
        if (key.endsWith(':modified')) continue;
        out.push({ id: key.slice(PREFIX.length), modified: Number(meta ?? 0) });
      }
    } catch {
      // storage unavailable — no saves
    }
    return out.sort((a, b) => b.modified - a.modified);
  },
  async read(id) {
    const v = localStorage.getItem(PREFIX + id);
    if (v === null) throw new Error(`no save "${id}"`);
    return v;
  },
  async write(id, json) {
    try {
      localStorage.setItem(PREFIX + id, json);
      localStorage.setItem(`${PREFIX}${id}:modified`, String(Date.now()));
    } catch {
      // storage full or blocked — the game carries on unsaved
    }
  },
  async remove(id) {
    try {
      localStorage.removeItem(PREFIX + id);
      localStorage.removeItem(`${PREFIX}${id}:modified`);
    } catch {
      // ignore
    }
  },
};

export const saves: Bridge['saves'] = window.lifespan?.saves ?? browserSaves;
export const isElectron = window.lifespan?.platform === 'electron';
export const toggleFullscreen = (): void => {
  if (window.lifespan) void window.lifespan.toggleFullscreen();
  else if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => undefined);
};
/** Ask for one or the other, rather than whichever it is not. */
export const setFullScreen = (on: boolean): void => {
  if (window.lifespan) void window.lifespan.toggleFullscreen(on);
  else if (on !== Boolean(document.fullscreenElement)) toggleFullscreen();
};
export const quitGame = (): void => {
  if (window.lifespan) void window.lifespan.quit();
};

/** Save ids are file names: keep them safe. */
export const saveIdFor = (seed: string): string => seed.replace(/[^a-z0-9_-]/gi, '_').slice(0, 80);

const NO_UPDATES: UpdateState = { state: 'disabled', reason: 'Updates are only available in the installed Windows game.' };

/** Update status and controls; safe to call in the browser (always "disabled"). */
export const updates = {
  get: (): Promise<UpdateState> => window.lifespan?.updates?.get() ?? Promise.resolve(NO_UPDATES),
  check: (): Promise<UpdateState> => window.lifespan?.updates?.check() ?? Promise.resolve(NO_UPDATES),
  install: (): Promise<boolean> => window.lifespan?.updates?.install() ?? Promise.resolve(false),
  onStatus: (listener: (status: UpdateState) => void): (() => void) => window.lifespan?.updates?.onStatus(listener) ?? (() => undefined),
};
