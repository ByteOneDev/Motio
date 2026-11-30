import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type MenuItemConstructorOptions } from 'electron'
import { handleMediaScheme, registerMediaScheme } from '../../../src/main/mediaProtocol'
import type { ExportFormat, GrafioMenuCommand } from '../shared/api'

app.setName('Grafio')
registerMediaScheme()

const FILTER = { name: 'Image Grafio', extensions: ['grafio'] }
const EXPORT_FILTERS: Record<ExportFormat, Electron.FileFilter> = {
  png: { name: 'Image PNG', extensions: ['png'] },
  jpg: { name: 'Image JPEG', extensions: ['jpg', 'jpeg'] },
  webp: { name: 'Image WebP', extensions: ['webp'] },
  svg: { name: 'Image vectorielle SVG', extensions: ['svg'] },
  pdf: { name: 'Document PDF', extensions: ['pdf'] },
}
/** Le renderer n'écrit que là où l'utilisateur l'a choisi (boîtes de dialogue). */
const allowed = new Set<string>()
const sanitize = (name: string) => name.replace(/[/\\?%*:|"<>]/g, '-').trim() || 'Sans titre'
const parent = (e: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender) ?? undefined

async function writeAtomic(path: string, data: string | Buffer): Promise<void> {
  const tmp = `${path}.tmp-${process.pid}`
  await writeFile(tmp, data)
  await rename(tmp, path)
}

function registerHandlers(): void {
  ipcMain.handle('file:open', async (e) => {
    const w = parent(e)
    const r = w ? await dialog.showOpenDialog(w, { filters: [FILTER], properties: ['openFile'] }) : await dialog.showOpenDialog({ filters: [FILTER] })
    const path = r.filePaths[0]
    if (r.canceled || !path) return null
    allowed.add(path)
    app.addRecentDocument(path)
    return { path, data: await readFile(path, 'utf8') }
  })

  ipcMain.handle('file:save', async (e, data: string, path: string | null, name: string) => {
    let target = path && allowed.has(path) ? path : null
    if (!target) {
      const w = parent(e)
      const options = { defaultPath: `${sanitize(name)}.grafio`, filters: [FILTER] }
      const r = w ? await dialog.showSaveDialog(w, options) : await dialog.showSaveDialog(options)
      if (r.canceled || !r.filePath) return null
      target = r.filePath
      allowed.add(target)
    }
    await writeAtomic(target, data)
    app.addRecentDocument(target)
    return target
  })

  ipcMain.handle('file:export', async (e, name: string, format: ExportFormat, data: ArrayBuffer | string) => {
    if (!EXPORT_FILTERS[format]) throw new Error('Format inconnu')
    const w = parent(e)
    const options = { defaultPath: `${sanitize(name)}.${format}`, filters: [EXPORT_FILTERS[format]] }
    const r = w ? await dialog.showSaveDialog(w, options) : await dialog.showSaveDialog(options)
    if (r.canceled || !r.filePath) return null
    await writeFile(r.filePath, typeof data === 'string' ? data : Buffer.from(data))
    allowed.add(r.filePath)
    return r.filePath
  })

  ipcMain.on('reveal', (_e, path: string) => {
    if (allowed.has(path)) shell.showItemInFolder(path)
  })

  ipcMain.on('window:title', (e, title: string, dirty: boolean) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    w?.setTitle(title)
    w?.setDocumentEdited(dirty)
  })
}

function buildMenu(): void {
  const send = (command: GrafioMenuCommand) => () => BrowserWindow.getFocusedWindow()?.webContents.send('menu', command)
  const isMac = process.platform === 'darwin'
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ label: app.name, submenu: [{ role: 'about', label: 'À propos de Grafio' }, { type: 'separator' }, { role: 'quit', label: 'Quitter Grafio' }] } as MenuItemConstructorOptions] : []),
    {
      label: 'Fichier',
      submenu: [
        { label: 'Nouveau…', accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: 'Ouvrir…', accelerator: 'CmdOrCtrl+O', click: send('open') },
        { type: 'separator' },
        { label: 'Enregistrer', accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: 'Enregistrer sous…', accelerator: 'Shift+CmdOrCtrl+S', click: send('saveAs') },
        { type: 'separator' },
        { label: 'Exporter…', accelerator: 'CmdOrCtrl+E', click: send('export') },
      ],
    },
    {
      label: 'Édition',
      submenu: [
        { label: 'Annuler', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: 'Rétablir', accelerator: 'Shift+CmdOrCtrl+Z', click: send('redo') },
        { type: 'separator' },
        { role: 'cut', label: 'Couper' },
        { role: 'copy', label: 'Copier' },
        { role: 'paste', label: 'Coller' },
        { role: 'selectAll', label: 'Tout sélectionner' },
      ],
    },
    { label: 'Présentation', submenu: [...(app.isPackaged ? [] : [{ role: 'reload' } as const, { role: 'toggleDevTools' } as const]), { role: 'togglefullscreen', label: 'Plein écran' }] },
    { role: 'windowMenu', label: 'Fenêtre' },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  const w = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1100,
    minHeight: 680,
    show: false,
    title: 'Grafio',
    backgroundColor: '#0b0c10',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true },
  })
  w.once('ready-to-show', () => w.show())
  w.webContents.on('will-navigate', (e) => e.preventDefault())
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) w.loadURL(process.env.ELECTRON_RENDERER_URL)
  else w.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  handleMediaScheme()
  registerHandlers()
  buildMenu()
  createWindow()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
