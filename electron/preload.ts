/** The only bridge between the game UI and the machine: saves and a couple of window controls. */
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('lifespan', {
  platform: 'electron',
  saves: {
    list: (): Promise<{ id: string; modified: number }[]> => ipcRenderer.invoke('saves:list'),
    read: (id: string): Promise<string> => ipcRenderer.invoke('saves:read', id),
    write: (id: string, json: string): Promise<void> => ipcRenderer.invoke('saves:write', id, json),
    remove: (id: string): Promise<void> => ipcRenderer.invoke('saves:remove', id),
  },
  toggleFullscreen: (): Promise<void> => ipcRenderer.invoke('app:toggleFullscreen'),
  quit: (): Promise<void> => ipcRenderer.invoke('app:quit'),
});
