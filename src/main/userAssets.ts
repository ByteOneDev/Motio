import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { app, ipcMain } from 'electron'
import type { UserAssetInfo, UserAssetInput, UserAssetKind } from '../shared/api'
import { writeAtomic } from './files'

/**
 * « Mes assets » : les images, SVG et dessins vectorisés de l'utilisateur, partagés par tous
 * les projets. Un index (assets/index.json) et un fichier par asset (assets/<id>.data).
 */

const KINDS: UserAssetKind[] = ['image', 'svg', 'vector']
const MAX_BYTES = 80 * 1024 * 1024
const MAX_THUMBNAIL = 512 * 1024
const ID = /^[0-9a-f-]{36}$/

const dir = () => join(app.getPath('userData'), 'assets')
const indexPath = () => join(dir(), 'index.json')
/** L'identifiant est vérifié : le renderer ne peut pas viser un autre fichier. */
const dataPath = (id: string) => {
  if (!ID.test(id)) throw new Error('Asset inconnu.')
  return join(dir(), `${id}.data`)
}

let index: UserAssetInfo[] | null = null

async function load(): Promise<UserAssetInfo[]> {
  if (index) return index
  try {
    const raw = JSON.parse(await readFile(indexPath(), 'utf8')) as unknown
    index = Array.isArray(raw) ? (raw as UserAssetInfo[]).filter((a) => a && typeof a.id === 'string' && ID.test(a.id) && KINDS.includes(a.kind)) : []
  } catch {
    index = []
  }
  return index
}

let writing: Promise<void> = Promise.resolve()
function persist(): Promise<void> {
  const data = JSON.stringify(index ?? [])
  writing = writing.catch(() => {}).then(async () => {
    await mkdir(dir(), { recursive: true })
    await writeAtomic(indexPath(), data)
  })
  return writing
}

export function registerUserAssetHandlers(): void {
  ipcMain.handle('assets:list', async () => [...(await load())].sort((a, b) => b.createdAt - a.createdAt))

  ipcMain.handle('assets:read', async (_e, id: string) => {
    if (!(await load()).some((a) => a.id === id)) throw new Error('Asset inconnu.')
    return readFile(dataPath(id), 'utf8')
  })

  ipcMain.handle('assets:add', async (_e, input: UserAssetInput): Promise<UserAssetInfo> => {
    if (!KINDS.includes(input.kind)) throw new Error('Type d’asset inconnu.')
    if (typeof input.data !== 'string' || input.data.length > MAX_BYTES) throw new Error('Fichier trop volumineux (80 Mo au plus).')
    const info: UserAssetInfo = {
      id: randomUUID(),
      name: String(input.name).slice(0, 200) || 'Sans titre',
      kind: input.kind,
      width: Number(input.width) || 1,
      height: Number(input.height) || 1,
      createdAt: Date.now(),
      thumbnail: typeof input.thumbnail === 'string' && input.thumbnail.startsWith('data:image/') && input.thumbnail.length < MAX_THUMBNAIL ? input.thumbnail : null,
    }
    await mkdir(dir(), { recursive: true })
    await writeAtomic(dataPath(info.id), input.data)
    index = [info, ...(await load())]
    await persist()
    return info
  })

  ipcMain.handle('assets:remove', async (_e, id: string) => {
    index = (await load()).filter((a) => a.id !== id)
    await rm(dataPath(id), { force: true })
    await persist()
  })

  ipcMain.handle('assets:rename', async (_e, id: string, name: string) => {
    const asset = (await load()).find((a) => a.id === id)
    if (!asset) return
    asset.name = String(name).slice(0, 200) || asset.name
    await persist()
  })
}
