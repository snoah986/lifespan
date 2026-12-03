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
  toggleFullscreen(): Promise<void>;
  quit(): Promise<void>;
}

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
export const quitGame = (): void => {
  if (window.lifespan) void window.lifespan.quit();
};

/** Save ids are file names: keep them safe. */
export const saveIdFor = (seed: string): string => seed.replace(/[^a-z0-9_-]/gi, '_').slice(0, 80);
