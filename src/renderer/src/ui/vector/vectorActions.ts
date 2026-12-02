import { create } from 'zustand'
import type { Box } from '@/engine/svgPath'
import { rad } from '@/engine/geometry'
import type { Layer, MediaLayer } from '@/model/schema'
import { createVectorLayers, defaultBox, type Cascade, type VectorArtwork } from '@/model/vector'
import { useEditor } from '@/store/editor'

/** Ce qu'on vectorise : un SVG (découpé tel quel) ou une image matricielle (tracée). */
export type VectorSource = { kind: 'svg'; name: string; text: string } | { kind: 'raster'; name: string; src: string }

/** Où vont les éléments : nouveaux calques, ou à la place d'un calque image (même place, même durée). */
export type VectorTarget = { kind: 'insert'; at?: { x: number; y: number } } | { kind: 'replace'; layerId: string }

export interface VectorizeRequest {
  source: VectorSource
  target: VectorTarget
}

interface VectorizeStore {
  request: VectorizeRequest | null
  open: (request: VectorizeRequest) => void
  close: () => void
}

/** Fenêtre « Vectoriser » ouverte. */
export const useVectorize = create<VectorizeStore>()((set) => ({
  request: null,
  open: (request) => {
    useEditor.getState().pause()
    set({ request })
  },
  close: () => set({ request: null }),
}))

const baseName = (name: string) => name.replace(/\.[^.]+$/, '')

/** Rectangle où l'image d'un calque média est réellement dessinée (selon son ajustement). */
function drawnImageBox(layer: MediaLayer, aspect: number): Box {
  const t = layer.transform
  let w = t.width * t.scale
  let h = t.height * t.scale
  if (layer.props.fit !== 'fill') {
    const boxAspect = w / h
    const wider = aspect > boxAspect
    // « Entière » : l'image tient dans la boîte ; « Remplir » : elle la couvre (et déborde).
    if (layer.props.fit === 'contain' ? wider : !wider) h = w / aspect
    else w = h * aspect
  }
  return { x: t.x - w / 2, y: t.y - h / 2, width: w, height: h }
}

/**
 * Ajoute les éléments du dessin comme calques séparés et les sélectionne.
 * Renvoie le nombre de calques créés.
 */
export function insertArtwork(art: VectorArtwork, name: string, target: VectorTarget, cascade: Cascade = 'none', fraction = 0.6): number {
  const s = useEditor.getState()
  const project = s.project
  const prefix = baseName(name)

  if (target.kind === 'replace') {
    const source = project.layers.find((l): l is MediaLayer => l.id === target.layerId && l.type === 'media')
    if (source) {
      const box = drawnImageBox(source, art.width / art.height)
      const layers = createVectorLayers(project, art, { box, start: source.start, end: source.end, cascade, prefix })
      // Le calque d'origine était peut-être tourné : on fait tourner l'ensemble autour de son centre.
      const { x: cx, y: cy, rotation, opacity } = source.transform
      if (rotation) {
        const a = rad(rotation)
        for (const l of layers) {
          const dx = l.transform.x - cx
          const dy = l.transform.y - cy
          l.transform.x = cx + dx * Math.cos(a) - dy * Math.sin(a)
          l.transform.y = cy + dx * Math.sin(a) + dy * Math.cos(a)
          l.transform.rotation = rotation
        }
      }
      for (const l of layers) l.transform.opacity = opacity
      if (!layers.length) return 0
      s.update(`Vectoriser ${prefix}`, (draft) => {
        const index = draft.layers.findIndex((l) => l.id === source.id)
        draft.layers.splice(index < 0 ? draft.layers.length : index, index < 0 ? 0 : 1, ...layers)
      })
      s.select(layers.map((l) => l.id))
      return layers.length
    }
  }

  const at = target.kind === 'insert' ? target.at : undefined
  const fit = defaultBox(project, art, fraction)
  const box = at ? { ...fit, x: at.x - fit.width / 2, y: at.y - fit.height / 2 } : fit
  const start = Math.min(s.time, Math.max(0, project.duration - 0.5))
  const layers = createVectorLayers(project, art, { box, start, end: project.duration, cascade, prefix })
  if (!layers.length) return 0
  s.update(`Importer ${prefix}`, (draft) => {
    draft.layers.push(...(layers as Layer[]))
  })
  s.select(layers.map((l) => l.id))
  return layers.length
}
