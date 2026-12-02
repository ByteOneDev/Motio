import { create } from 'zustand'
import { createMedia } from '@/model/factories'
import type { Asset } from '@/model/schema'
import type { VectorArtwork } from '@/model/vector'
import { useEditor } from '@/store/editor'
import type { UserAssetInfo, UserAssetInput } from '../../../../shared/api'
import { notify } from '../toast'
import { isSvgFile, parseSvgArtwork } from '../vector/svgImport'
import { insertArtwork, useVectorize, type VectorTarget } from '../vector/vectorActions'

/**
 * « Mes assets » côté interface. Dans l'application de bureau, les assets sont rangés par le
 * processus principal ; dans le navigateur (npm run dev:web), dans le stockage local.
 */

const LOCAL_KEY = 'motio:user-assets'
type LocalEntry = { info: UserAssetInfo; data: string }

function readLocal(): LocalEntry[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as LocalEntry[]
  } catch {
    return []
  }
}

function writeLocal(entries: LocalEntry[]): void {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(entries))
}

const backend = {
  list: async (): Promise<UserAssetInfo[]> => window.motio?.listUserAssets() ?? readLocal().map((e) => e.info),
  read: async (id: string): Promise<string> => {
    if (window.motio) return window.motio.readUserAsset(id)
    const e = readLocal().find((x) => x.info.id === id)
    if (!e) throw new Error('Asset introuvable.')
    return e.data
  },
  add: async (input: UserAssetInput): Promise<UserAssetInfo> => {
    if (window.motio) return window.motio.addUserAsset(input)
    const { data, ...rest } = input
    const info: UserAssetInfo = { ...rest, id: crypto.randomUUID(), createdAt: Date.now() }
    try {
      writeLocal([{ info, data }, ...readLocal()])
    } catch {
      throw new Error('Stockage du navigateur plein : utilisez l’application de bureau pour les gros fichiers.')
    }
    return info
  },
  remove: async (id: string) => {
    if (window.motio) return window.motio.removeUserAsset(id)
    writeLocal(readLocal().filter((e) => e.info.id !== id))
  },
  rename: async (id: string, name: string) => {
    if (window.motio) return window.motio.renameUserAsset(id, name)
    writeLocal(readLocal().map((e) => (e.info.id === id ? { ...e, info: { ...e.info, name } } : e)))
  },
}

interface UserAssetsState {
  items: UserAssetInfo[]
  loaded: boolean
  busy: boolean
  refresh: () => Promise<void>
}

export const useUserAssets = create<UserAssetsState>()((set) => ({
  items: [],
  loaded: false,
  busy: false,
  async refresh() {
    try {
      set({ items: await backend.list(), loaded: true })
    } catch {
      set({ loaded: true })
    }
  },
}))

const errorText = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

// --- Aperçus -----------------------------------------------------------------

const THUMB_W = 192
const THUMB_H = 144

function thumbCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = THUMB_W
  canvas.height = THUMB_H
  return [canvas, canvas.getContext('2d')!]
}

async function imageThumbnail(src: string): Promise<{ thumbnail: string; width: number; height: number }> {
  const img = new Image()
  img.src = src
  await img.decode()
  const width = img.naturalWidth || 512
  const height = img.naturalHeight || 512
  const [canvas, ctx] = thumbCanvas()
  const s = Math.min(THUMB_W / width, THUMB_H / height)
  ctx.drawImage(img, (THUMB_W - width * s) / 2, (THUMB_H - height * s) / 2, width * s, height * s)
  return { thumbnail: canvas.toDataURL('image/png'), width, height }
}

/** Aperçu d'un dessin vectoriel (fond transparent). */
export function artworkThumbnail(art: VectorArtwork): string {
  const [canvas, ctx] = thumbCanvas()
  const s = Math.min(THUMB_W / art.width, THUMB_H / art.height)
  ctx.translate((THUMB_W - art.width * s) / 2, (THUMB_H - art.height * s) / 2)
  ctx.scale(s, s)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const el of art.elements) {
    for (const p of el.paths) {
      const path = new Path2D(p.d)
      if (p.fill) {
        ctx.fillStyle = p.fill
        ctx.fill(path, p.fillRule)
      }
      if (p.stroke && p.strokeWidth > 0) {
        ctx.strokeStyle = p.stroke
        ctx.lineWidth = p.strokeWidth
        ctx.stroke(path)
      }
    }
  }
  return canvas.toDataURL('image/png')
}

function readFile(file: File, as: 'text' | 'dataUrl'): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    if (as === 'text') reader.readAsText(file)
    else reader.readAsDataURL(file)
  })
}

// --- Actions -----------------------------------------------------------------

export const USER_ASSET_MIME = 'application/x-motio-user-asset'
export const ACCEPTED_ASSETS = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,.svg'

/** Ajoute des fichiers (images, SVG) à « Mes assets ». */
export async function addUserAssetFiles(files: File[]): Promise<void> {
  useUserAssets.setState({ busy: true })
  let added = 0
  try {
    for (const file of files) {
      try {
        const name = file.name.replace(/\.[^.]+$/, '')
        if (isSvgFile(file)) {
          const text = await readFile(file, 'text')
          const { artwork } = parseSvgArtwork(text)
          await backend.add({ name, kind: 'svg', width: artwork.width, height: artwork.height, thumbnail: artworkThumbnail(artwork), data: text })
        } else if (file.type.startsWith('image/')) {
          const data = await readFile(file, 'dataUrl')
          const { thumbnail, width, height } = await imageThumbnail(data)
          await backend.add({ name, kind: 'image', width, height, thumbnail, data })
        } else {
          notify(`« ${file.name} » n’est pas une image.`, 'error')
          continue
        }
        added++
      } catch (e) {
        notify(`Impossible d’ajouter « ${file.name} » : ${errorText(e)}`, 'error')
      }
    }
  } finally {
    useUserAssets.setState({ busy: false })
    await useUserAssets.getState().refresh()
  }
  if (added) notify(added > 1 ? `${added} assets ajoutés` : 'Asset ajouté')
}

/** Enregistre un dessin découpé (SVG importé ou image vectorisée) dans « Mes assets ». */
export async function saveArtworkAsset(name: string, art: VectorArtwork): Promise<void> {
  try {
    await backend.add({ name, kind: 'vector', width: art.width, height: art.height, thumbnail: artworkThumbnail(art), data: JSON.stringify(art) })
    await useUserAssets.getState().refresh()
  } catch (e) {
    notify(`Impossible d’enregistrer dans Mes assets : ${errorText(e)}`, 'error')
  }
}

export async function removeUserAsset(item: UserAssetInfo): Promise<void> {
  if (!window.confirm(`Retirer « ${item.name} » de Mes assets ?\n\nLes projets qui l’utilisent déjà le gardent.`)) return
  await backend.remove(item.id).catch((e) => notify(errorText(e), 'error'))
  await useUserAssets.getState().refresh()
}

export async function renameUserAsset(item: UserAssetInfo, name: string): Promise<void> {
  const clean = name.trim()
  if (!clean || clean === item.name) return
  await backend.rename(item.id, clean).catch((e) => notify(errorText(e), 'error'))
  await useUserAssets.getState().refresh()
}

/** Une image (ou un SVG) de Mes assets devient un média du projet, ajouté une seule fois. */
function ensureImageAsset(item: UserAssetInfo, src: string): Asset {
  const id = `user-${item.id}`
  const existing = useEditor.getState().project.assets.find((a) => a.id === id)
  if (existing) return existing
  const asset: Asset = { id, kind: 'image', name: item.name, src, path: null, width: item.width, height: item.height, duration: 0, generated: null }
  useEditor.getState().update(`Importer ${item.name}`, (draft) => void draft.assets.push(asset))
  return asset
}

function svgDataUrl(text: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`
}

/**
 * Insère un asset dans le projet. Un SVG ou un dessin vectorisé arrive découpé : un calque par
 * élément, prêt à être animé. `asImage` : un SVG en un seul calque image.
 */
export async function insertUserAsset(item: UserAssetInfo, at?: { x: number; y: number }, asImage = false): Promise<void> {
  try {
    const data = await backend.read(item.id)
    const target: VectorTarget = { kind: 'insert', at }
    if (item.kind === 'vector') {
      insertArtwork(JSON.parse(data) as VectorArtwork, item.name, target)
      return
    }
    if (item.kind === 'svg' && !asImage) {
      const { artwork } = parseSvgArtwork(data)
      insertArtwork(artwork, item.name, target)
      return
    }
    const asset = ensureImageAsset(item, item.kind === 'svg' ? svgDataUrl(data) : data)
    const s = useEditor.getState()
    const layer = createMedia(s.project, asset, at)
    layer.start = Math.min(s.time, Math.max(0, s.project.duration - 0.5))
    s.addLayer(layer)
  } catch (e) {
    notify(`Impossible d’insérer « ${item.name} » : ${errorText(e)}`, 'error')
  }
}

/** Ouvre la fenêtre de vectorisation pour un asset (image tracée, ou SVG à découper autrement). */
export async function vectorizeUserAsset(item: UserAssetInfo): Promise<void> {
  try {
    const data = await backend.read(item.id)
    if (item.kind === 'vector') return insertUserAsset(item)
    useVectorize.getState().open({
      source: item.kind === 'svg' ? { kind: 'svg', name: item.name, text: data } : { kind: 'raster', name: item.name, src: data },
      target: { kind: 'insert' },
    })
  } catch (e) {
    notify(errorText(e), 'error')
  }
}
