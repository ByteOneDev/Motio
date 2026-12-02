import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { CutioApi, CutioMenuCommand } from '../shared/api'

const api: CutioApi = {
  platform: process.platform,
  pathForFile: (file) => webUtils.getPathForFile(file),
  openProject: () => ipcRenderer.invoke('project:open'),
  saveProject: (data, path, name) => ipcRenderer.invoke('project:save', data, path, name),
  readAutosave: () => ipcRenderer.invoke('autosave:read'),
  writeAutosave: (data) => ipcRenderer.invoke('autosave:write', data),
  chooseExportPath: (name, ext) => ipcRenderer.invoke('export:choose', name, ext),
  writeExport: (path, data) => ipcRenderer.invoke('export:write', path, data),
  revealInFinder: (path) => ipcRenderer.send('reveal', path),
  saveRecording: (data, ext) => ipcRenderer.invoke('recording:save', data, ext),
  setTitle: (title, dirty) => ipcRenderer.send('window:title', title, dirty),
  onMenu: (listener) => {
    const handler = (_: unknown, command: CutioMenuCommand) => listener(command)
    ipcRenderer.on('menu', handler)
    return () => ipcRenderer.removeListener('menu', handler)
  },
}

contextBridge.exposeInMainWorld('cutio', api)
