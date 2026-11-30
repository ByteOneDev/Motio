import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type MenuItemConstructorOptions } from 'electron'
import { handleMediaScheme, registerMediaScheme } from '../../../src/main/mediaProtocol'
import type { CutioMenuCommand } from '../shared/api'

app.setName('Cutio')
registerMediaScheme()

const FILTER = { name: 'Montage Cutio', extensions: ['cutio'] }
/** Le renderer n'écrit que là où l'utilisateur l'a choisi (boîtes de dialogue). */
const allowedProjects = new Set<string>()
const allowedExports = new Set<string>()
const autosavePath = () => join(app.getPath('userData'), 'autosave.cutio')

async function writeAtomic(path: string, data: string | Buffer): Promise<void> {
  const tmp = `${path}.tmp-${process.pid}`
  await writeFile(tmp, data)
  await rename(tmp, path)
}

const sanitize = (name: string) => name.replace(/[/\\?%*:|"<>]/g, '-').trim() || 'Sans titre'
const win = (e: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender) ?? undefined

function registerHandlers(): void {
  ipcMain.handle('project:open', async (e) => {
    const w = win(e)
    const r = w ? await dialog.showOpenDialog(w, { filters: [FILTER], properties: ['openFile'] }) : await dialog.showOpenDialog({ filters: [FILTER] })
    const path = r.filePaths[0]
    if (r.canceled || !path) return null
    allowedProjects.add(path)
    app.addRecentDocument(path)
    return { path, data: await readFile(path, 'utf8') }
  })

  ipcMain.handle('project:save', async (e, data: string, path: string | null, name: string) => {
    let target = path && allowedProjects.has(path) ? path : null
    if (!target) {
      const w = win(e)
      const options = { defaultPath: `${sanitize(name)}.cutio`, filters: [FILTER] }
      const r = w ? await dialog.showSaveDialog(w, options) : await dialog.showSaveDialog(options)
      if (r.canceled || !r.filePath) return null
      target = r.filePath
      allowedProjects.add(target)
    }
    await writeAtomic(target, data)
    app.addRecentDocument(target)
    return target
  })

  ipcMain.handle('autosave:read', () => readFile(autosavePath(), 'utf8').catch(() => null))
  ipcMain.handle('autosave:write', async (_e, data: string) => {
    await mkdir(app.getPath('userData'), { recursive: true })
    await writeAtomic(autosavePath(), data)
  })

  ipcMain.handle('export:choose', async (e, name: string, ext: 'mp4' | 'webm') => {
    const w = win(e)
    const options = { defaultPath: `${sanitize(name)}.${ext}`, filters: [{ name: ext === 'mp4' ? 'Vidéo MP4' : 'Vidéo WebM', extensions: [ext] }] }
    const r = w ? await dialog.showSaveDialog(w, options) : await dialog.showSaveDialog(options)
    if (r.canceled || !r.filePath) return null
    allowedExports.add(r.filePath)
    return r.filePath
  })

  ipcMain.handle('export:write', async (_e, path: string, data: ArrayBuffer) => {
    if (!allowedExports.has(path)) throw new Error('Emplacement d’export non autorisé')
    await writeFile(path, Buffer.from(data))
  })

  ipcMain.handle('recording:save', async (_e, data: ArrayBuffer, ext: 'webm' | 'mp4') => {
    const dir = join(app.getPath('videos'), 'Cutio')
    await mkdir(dir, { recursive: true })
    const d = new Date()
    const p = (n: number) => String(n).padStart(2, '0')
    const path = join(dir, `Voix off ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} à ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.${ext}`)
    await writeFile(path, Buffer.from(data))
    allowedExports.add(path)
    return path
  })

  ipcMain.on('reveal', (_e, path: string) => {
    if (allowedExports.has(path) || allowedProjects.has(path)) shell.showItemInFolder(path)
  })

  ipcMain.on('window:title', (e, title: string, dirty: boolean) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    w?.setTitle(title)
    w?.setDocumentEdited(dirty)
  })
}

function buildMenu(): void {
  const send = (command: CutioMenuCommand) => () => BrowserWindow.getFocusedWindow()?.webContents.send('menu', command)
  const isMac = process.platform === 'darwin'
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ label: app.name, submenu: [{ role: 'about', label: 'À propos de Cutio' }, { type: 'separator' }, { role: 'quit', label: 'Quitter Cutio' }] } as MenuItemConstructorOptions] : []),
    {
      label: 'Fichier',
      submenu: [
        { label: 'Nouveau montage', accelerator: 'CmdOrCtrl+N', click: send('new') },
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
        // Annuler / rétablir visent le montage (et non un champ de texte) : c'est l'interface qui décide.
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
    title: 'Cutio',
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
