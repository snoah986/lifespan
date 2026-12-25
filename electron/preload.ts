/** The only bridge between the game UI and the machine: saves, window controls and update status. */
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('lifespan', {
  platform: 'electron',
  saves: {
    list: (): Promise<{ id: string; modified: number }[]> => ipcRenderer.invoke('saves:list'),
    read: (id: string): Promise<string> => ipcRenderer.invoke('saves:read', id),
    write: (id: string, json: string): Promise<void> => ipcRenderer.invoke('saves:write', id, json),
    remove: (id: string): Promise<void> => ipcRenderer.invoke('saves:remove', id),
  },
  toggleFullscreen: (on?: boolean): Promise<void> => ipcRenderer.invoke('app:toggleFullscreen', on),
  quit: (): Promise<void> => ipcRenderer.invoke('app:quit'),
  updates: {
    get: (): Promise<unknown> => ipcRenderer.invoke('updates:get'),
    check: (): Promise<unknown> => ipcRenderer.invoke('updates:check'),
    install: (): Promise<boolean> => ipcRenderer.invoke('updates:install'),
    /** Subscribe to status pushes; returns an unsubscribe function. */
    onStatus: (listener: (status: unknown) => void): (() => void) => {
      const handler = (_e: unknown, status: unknown) => listener(status);
      ipcRenderer.on('updates:status', handler);
      return () => ipcRenderer.removeListener('updates:status', handler);
    },
  },
});
