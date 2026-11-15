import { create } from 'zustand'
import { canvasMeasure } from '@/engine/measure'
import { renderFrame, type MediaResolver } from '@/engine/render'
import type { Project } from '@/model/schema'
import { useEditor } from '@/store/editor'
import { THUMB_FRAMES, type LibraryEntry } from '../../../../shared/api'
import { browserMedia } from '../media'

/** Taille d'une image de la planche de miniatures (16:9). */
const CELL_W = 256
const CELL_H = 144

/** Les miniatures n'utilisent que les images déjà décodées : pas question de déplacer les vidéos de l'aperçu. */
const imagesOnly: MediaResolver = (asset, time) => (asset.kind === 'image' ? browserMedia(asset, time) : null)

/**
 * Planche de miniatures d'un projet : THUMB_FRAMES images prises à intervalles réguliers,
 * côte à côte. La composition est centrée dans chaque case, quel que soit son format.
 */
export function projectThumbnail(project: Project): string {
  const canvas = document.createElement('canvas')
  canvas.width = CELL_W * THUMB_FRAMES
  canvas.height = CELL_H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#0b0c10'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const s = Math.min(CELL_W / project.width, CELL_H / project.height)
  const w = project.width * s
  const h = project.height * s
  for (let i = 0; i < THUMB_FRAMES; i++) {
    const time = (project.duration * (i + 0.5)) / THUMB_FRAMES
    ctx.save()
    ctx.translate(i * CELL_W + (CELL_W - w) / 2, (CELL_H - h) / 2)
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    ctx.scale(s, s)
    try {
      renderFrame(ctx, project, time, canvasMeasure, { pixelScale: s, media: imagesOnly })
    } catch {
      // Une image ratée ne doit pas empêcher d'enregistrer.
    }
    ctx.restore()
  }
  return canvas.toDataURL('image/jpeg', 0.82)
}

/**
 * Met à jour la fiche du projet courant dans la bibliothèque (nom, format, durée) et,
 * si demandé, sa planche de miniatures.
 */
export function touchCurrentProject(withThumbnail: boolean): void {
  const motio = window.motio
  const { project, filePath } = useEditor.getState()
  if (!motio || !filePath) return
  let thumbnail: string | undefined
  if (withThumbnail) {
    try {
      thumbnail = projectThumbnail(project)
    } catch {
      thumbnail = undefined
    }
  }
  motio
    .touchProject({ path: filePath, name: project.name, width: project.width, height: project.height, duration: project.duration, thumbnail })
    .then(() => useLibrary.getState().refresh())
    .catch(() => {})
}

let thumbTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Après une ouverture, les images ne sont pas encore décodées : on attend un peu avant de
 * redessiner la miniature, si le même projet est toujours ouvert.
 */
export function refreshThumbnailSoon(): void {
  clearTimeout(thumbTimer)
  const { project, filePath } = useEditor.getState()
  thumbTimer = setTimeout(() => {
    const s = useEditor.getState()
    if (s.filePath === filePath && s.project.id === project.id) touchCurrentProject(true)
  }, 2500)
}

interface LibraryState {
  entries: LibraryEntry[]
  loaded: boolean
  refresh: () => Promise<void>
}

export const useLibrary = create<LibraryState>()((set) => ({
  entries: [],
  loaded: false,
  async refresh() {
    const motio = window.motio
    if (!motio) {
      set({ loaded: true })
      return
    }
    try {
      set({ entries: await motio.listProjects(), loaded: true })
    } catch {
      set({ loaded: true })
    }
  },
}))
