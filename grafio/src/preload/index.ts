import { contextBridge, ipcRenderer } from 'electron'
import type { GrafioApi, GrafioMenuCommand } from '../shared/api'

const api: GrafioApi = {
  platform: process.platform,
  openFile: () => ipcRenderer.invoke('file:open'),
  saveFile: (data, path, name) => ipcRenderer.invoke('file:save', data, path, name),
  exportFile: (name, format, data) => ipcRenderer.invoke('file:export', name, format, data),
  revealInFinder: (path) => ipcRenderer.send('reveal', path),
  setTitle: (title, dirty) => ipcRenderer.send('window:title', title, dirty),
  onMenu: (listener) => {
    const handler = (_: unknown, command: GrafioMenuCommand) => listener(command)
    ipcRenderer.on('menu', handler)
    return () => ipcRenderer.removeListener('menu', handler)
  },
}

contextBridge.exposeInMainWorld('grafio', api)
