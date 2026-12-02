import { createHash, randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { app, ipcMain, shell } from 'electron'
import type { LibraryEntry, LibraryTouch, OpenedFile } from '../shared/api'
import { allowedProjectPaths } from './access'
import { sanitizeName, writeAtomic } from './files'

/**
 * Bibliothèque de projets : la liste des projets ouverts dans Motio, affichée sur l'écran
 * « Projets ». Les projets restent des fichiers .motio ordinaires ; la bibliothèque ne garde que
 * leur chemin, quelques informations et une planche de miniatures.
 */

interface StoredEntry {
  path: string
  name: string
  width: number
  height: number
  duration: number
  usedAt: number
}

const MAX_ENTRIES = 200
/** Planche de miniatures : quelques dizaines de Ko en pratique. */
const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024
const THUMBNAIL_PREFIX = 'data:image/jpeg;base64,'

const libraryPath = () => join(app.getPath('userData'), 'library.json')
const thumbnailsDir = () => join(app.getPath('userData'), 'thumbnails')
const thumbnailPath = (path: string) => join(thumbnailsDir(), `${createHash('sha1').update(path).digest('hex')}.jpg`)

/** Dossier des nouveaux projets. */
export const projectsDir = () => join(app.getPath('documents'), 'Motio')

let entries: StoredEntry[] | null = null

function isStoredEntry(value: unknown): value is StoredEntry {
  const e = value as StoredEntry
  return (
    !!e &&
    typeof e.path === 'string' &&
    typeof e.name === 'string' &&
    typeof e.width === 'number' &&
    typeof e.height === 'number' &&
    typeof e.duration === 'number' &&
    typeof e.usedAt === 'number'
  )
}

async function load(): Promise<StoredEntry[]> {
  if (entries) return entries
  try {
    const raw = JSON.parse(await readFile(libraryPath(), 'utf8')) as unknown
    entries = Array.isArray(raw) ? raw.filter(isStoredEntry) : []
  } catch {
    entries = []
  }
  // Les projets de la bibliothèque ont été choisis par l'utilisateur : ils restent accessibles.
  for (const e of entries) allowedProjectPaths.add(e.path)
  return entries
}

/** Les écritures sont mises en file : deux mises à jour rapprochées ne se marchent pas dessus. */
let writing: Promise<void> = Promise.resolve()
function persist(): Promise<void> {
  const data = JSON.stringify(entries ?? [], null, 1)
  writing = writing
    .catch(() => {})
    .then(async () => {
      await mkdir(app.getPath('userData'), { recursive: true })
      await writeAtomic(libraryPath(), data)
    })
  return writing
}

async function find(path: string): Promise<StoredEntry> {
  const entry = (await load()).find((e) => e.path === path)
  if (!entry) throw new Error('Ce projet ne fait pas partie de la bibliothèque.')
  return entry
}

async function readThumbnail(path: string): Promise<string | null> {
  try {
    return THUMBNAIL_PREFIX + (await readFile(thumbnailPath(path))).toString('base64')
  } catch {
    return null
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

/** Écrit `data` dans un fichier qui n'existe pas encore : « Nom.motio », « Nom 2.motio »… */
async function writeUnique(dir: string, base: string, data: string): Promise<string> {
  await mkdir(dir, { recursive: true })
  for (let i = 1; i < 1000; i++) {
    const path = join(dir, `${i === 1 ? base : `${base} ${i}`}.motio`)
    try {
      await writeFile(path, data, { flag: 'wx' })
      return path
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
  throw new Error('Impossible de trouver un nom de fichier libre.')
}

async function removeEntry(path: string): Promise<void> {
  const list = await load()
  entries = list.filter((e) => e.path !== path)
  await rm(thumbnailPath(path), { force: true }).catch(() => {})
  await persist()
}

export function registerLibraryHandlers(): void {
  ipcMain.handle('library:list', async (): Promise<LibraryEntry[]> => {
    const list = [...(await load())].sort((a, b) => b.usedAt - a.usedAt)
    return Promise.all(
      list.map(async (e) => ({ ...e, exists: await exists(e.path), thumbnail: await readThumbnail(e.path) })),
    )
  })

  ipcMain.handle('library:open', async (_e, path: string): Promise<OpenedFile> => {
    await find(path)
    let data: string
    try {
      data = await readFile(path, 'utf8')
    } catch {
      throw new Error('Le fichier du projet est introuvable. A-t-il été déplacé ou supprimé ?')
    }
    allowedProjectPaths.add(path)
    app.addRecentDocument(path)
    return { path, data }
  })

  ipcMain.handle('library:create', async (_e, data: string, name: string): Promise<string> => {
    const path = await writeUnique(projectsDir(), sanitizeName(name), data)
    allowedProjectPaths.add(path)
    app.addRecentDocument(path)
    return path
  })

  ipcMain.handle('library:touch', async (_e, touch: LibraryTouch) => {
    if (!allowedProjectPaths.has(touch.path)) return
    const list = await load()
    const entry: StoredEntry = {
      path: touch.path,
      name: String(touch.name),
      width: Number(touch.width) || 0,
      height: Number(touch.height) || 0,
      duration: Number(touch.duration) || 0,
      usedAt: Date.now(),
    }
    entries = [entry, ...list.filter((e) => e.path !== touch.path)].slice(0, MAX_ENTRIES)
    const thumb = touch.thumbnail
    if (typeof thumb === 'string' && thumb.startsWith(THUMBNAIL_PREFIX) && thumb.length < MAX_THUMBNAIL_BYTES * 1.4) {
      await mkdir(thumbnailsDir(), { recursive: true })
      await writeFile(thumbnailPath(touch.path), Buffer.from(thumb.slice(THUMBNAIL_PREFIX.length), 'base64'))
    }
    // Les projets sortis de la liste perdent leur miniature.
    for (const old of list.slice(MAX_ENTRIES - 1)) {
      if (!entries.some((e) => e.path === old.path)) await rm(thumbnailPath(old.path), { force: true }).catch(() => {})
    }
    await persist()
  })

  ipcMain.handle('library:remove', async (_e, path: string) => {
    await removeEntry(path)
  })

  ipcMain.handle('library:trash', async (_e, path: string) => {
    await find(path)
    if (await exists(path)) await shell.trashItem(path)
    allowedProjectPaths.delete(path)
    await removeEntry(path)
  })

  ipcMain.handle('library:duplicate', async (_e, path: string): Promise<string> => {
    const entry = await find(path)
    const raw = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>
    const name = `${typeof raw.name === 'string' ? raw.name : entry.name} (copie)`
    const copy = JSON.stringify({ ...raw, id: randomUUID(), name }, null, 2)
    const target = await writeUnique(dirname(path), `${basename(path, extname(path))} copie`, copy)
    allowedProjectPaths.add(target)
    entries = [{ ...entry, path: target, name, usedAt: Date.now() }, ...(await load())].slice(0, MAX_ENTRIES)
    await mkdir(thumbnailsDir(), { recursive: true })
    await copyFile(thumbnailPath(path), thumbnailPath(target)).catch(() => {})
    await persist()
    return target
  })
}
