import { findSound } from '@/audio/library'
import { mediaUrl } from '../../../../src/shared/api'
import { newId, type MediaItem } from './model'
import { useCutio } from './store'

export const ACCEPTED = 'video/mp4,video/webm,video/quicktime,.mov,.m4v,image/png,image/jpeg,image/gif,image/webp,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/flac'

const api = () => window.cutio

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

function waitFor(el: EventTarget, ok: string, timeout = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('délai dépassé')), timeout)
    el.addEventListener(ok, () => (clearTimeout(t), resolve()), { once: true })
    el.addEventListener('error', () => (clearTimeout(t), reject(new Error('fichier illisible'))), { once: true })
  })
}

/** Image de la vidéo à 10 % de sa durée, en petite miniature. */
async function videoThumb(v: HTMLVideoElement): Promise<string | null> {
  try {
    v.currentTime = Math.min(v.duration * 0.1, 3)
    await waitFor(v, 'seeked', 4000)
    const c = document.createElement('canvas')
    c.height = 90
    c.width = Math.round((90 * v.videoWidth) / v.videoHeight) || 160
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.7)
  } catch {
    return null
  }
}

async function probe(file: File): Promise<MediaItem | null> {
  const path = api()?.pathForFile(file) || null
  const base = { id: newId(), name: file.name.replace(/\.[^.]+$/, ''), path, generated: null }
  const type = file.type || (/\.(mov|m4v)$/i.test(file.name) ? 'video/quicktime' : '')
  if (type.startsWith('image/')) {
    // Les images voyagent dans le fichier du montage.
    const src = await readDataUrl(file)
    const img = new Image()
    img.src = src
    await img.decode()
    const c = document.createElement('canvas')
    c.height = 90
    c.width = Math.round((90 * img.naturalWidth) / img.naturalHeight) || 160
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return { ...base, kind: 'image', src, width: img.naturalWidth || 512, height: img.naturalHeight || 512, duration: 0, thumb: c.toDataURL('image/jpeg', 0.7) }
  }
  // Vidéos et sons : lus depuis le disque (application de bureau) ou par une URL blob (navigateur).
  const src = path ? mediaUrl(path) : URL.createObjectURL(file)
  if (type.startsWith('video/')) {
    const v = document.createElement('video')
    v.crossOrigin = 'anonymous'
    v.muted = true
    v.preload = 'auto'
    v.src = src
    await waitFor(v, 'loadeddata')
    const item: MediaItem = { ...base, kind: 'video', src, width: v.videoWidth || 1280, height: v.videoHeight || 720, duration: v.duration || 0, thumb: await videoThumb(v) }
    v.removeAttribute('src')
    v.load()
    return item
  }
  if (type.startsWith('audio/')) {
    const a = new Audio()
    a.preload = 'metadata'
    a.src = src
    await waitFor(a, 'loadedmetadata')
    return { ...base, kind: 'audio', src, width: 1, height: 1, duration: a.duration || 0, thumb: null }
  }
  return null
}

/** Importe des fichiers dans la médiathèque du montage. Renvoie les médias ajoutés. */
export async function importMedia(files: File[]): Promise<MediaItem[]> {
  const results = await Promise.allSettled(files.map(probe))
  const items = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))
  const failed = results.filter((r) => r.status === 'rejected').length
  if (items.length) useCutio.getState().apply(items.length > 1 ? `Importer ${items.length} médias` : `Importer ${items[0].name}`, (e) => ({ ...e, media: [...e.media, ...items] }))
  if (failed) console.warn(`${failed} fichier(s) illisible(s)`)
  return items
}

/** Son de la bibliothèque de Motio (musique ou bruitage généré), ajouté une seule fois. */
export function soundMedia(soundId: string): MediaItem | null {
  const def = findSound(soundId)
  if (!def) return null
  const existing = useCutio.getState().edit.media.find((m) => m.generated === soundId)
  if (existing) return existing
  const item: MediaItem = { id: newId(), kind: 'audio', name: def.label, src: '', path: null, width: 1, height: 1, duration: def.duration, generated: soundId, thumb: null }
  useCutio.getState().apply(`Ajouter ${def.label}`, (e) => ({ ...e, media: [...e.media, item] }))
  return item
}

/** Médias à réimporter : URL blob perdue à la réouverture (navigateur) ou fichier sans chemin. */
export function missingMedia(media: MediaItem[]): MediaItem[] {
  return media.filter((m) => !m.generated && !m.src)
}

/** Relie les médias enregistrés à leur fichier (lecture depuis le disque). */
export function relinkMedia(media: MediaItem[]): MediaItem[] {
  return media.map((m) => (m.path && !m.src.startsWith('data:') && !m.generated ? { ...m, src: mediaUrl(m.path) } : m))
}

export function formatTimecode(t: number, fps = 30): string {
  const total = Math.max(0, t)
  const m = Math.floor(total / 60)
  const s = Math.floor(total % 60)
  const f = Math.floor((total * fps) % fps)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`
}
