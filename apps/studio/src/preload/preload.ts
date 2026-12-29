/** The only bridge between the interface and the system. */
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { Bridge } from '../shared/contract';

const EVENTS = new Set([
  'term.data',
  'term.changed',
  'sessions.changed',
  'files.changed',
  'usage.progress',
  'clone.progress',
  'menu.run',
  'open.session',
  'app.problem',
  'update.state',
]);
const bridge: Bridge = {
  invoke: (command, input) => ipcRenderer.invoke('studio', command, input),
  on: (event, listener) => {
    if (!EVENTS.has(event)) return () => {};
    const handler = (_: unknown, payload: Parameters<typeof listener>[0]) => listener(payload);
    ipcRenderer.on(event, handler);
    return () => ipcRenderer.removeListener(event, handler);
  },
  pathOf: (file) => webUtils.getPathForFile(file),
};
contextBridge.exposeInMainWorld('studio', bridge);
