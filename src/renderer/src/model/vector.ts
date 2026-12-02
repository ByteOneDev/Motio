import { parsePath, pathBounds, pathLength, unionBoxes, type Box } from '@/engine/svgPath'
import type { VectorizeResult } from '@/engine/vectorize'
import { createInOut, newId, uniqueName } from './factories'
import type { InOutPreset, Project, VectorLayer, VectorPath } from './schema'

/** Tracé d'un dessin, avant d'être placé dans un calque (sa longueur est calculée à ce moment-là). */
export type ArtworkPath = Omit<VectorPath, 'length'>

/** Un élément du dessin : deviendra un calque à part entière. */
export interface ArtworkElement {
  name: string
  paths: ArtworkPath[]
}

/** Dessin vectoriel : SVG importé ou image vectorisée, dans son propre repère (0, 0, width, height). */
export interface VectorArtwork {
  width: number
  height: number
  elements: ArtworkElement[]
}

export type Cascade = 'none' | 'fade' | 'pop' | 'draw'

export interface PlaceOptions {
  /** Où poser le dessin entier dans la composition. Par défaut : centré, 70 % du cadre au plus. */
  box?: Box
  /** Début des calques (secondes). */
  start?: number
  end?: number
  /** Apparition des éléments l'un après l'autre, avec cette animation. */
  cascade?: Cascade
  /** Préfixe du nom des calques : « Logo · Forme 3 ». */
  prefix?: string
}

/** Résultat de la vectorisation → dessin. Une marge de trait de même couleur masque les jointures entre zones. */
export function artworkFromTrace(result: VectorizeResult, seam = 0.6): VectorArtwork {
  return {
    width: result.width,
    height: result.height,
    elements: result.elements.map((e, i) => ({
      name: `Forme ${i + 1}`,
      paths: [{ d: e.d, fill: e.color, stroke: seam > 0 ? e.color : null, strokeWidth: seam, fillRule: 'evenodd' }],
    })),
  }
}

/**
 * Boîte par défaut : dessin centré, à 60 % du cadre. Un vecteur s'agrandit sans perte : une petite
 * icône SVG de 24 px arrive à une taille utile.
 */
export function defaultBox(project: Pick<Project, 'width' | 'height'>, art: Pick<VectorArtwork, 'width' | 'height'>, fraction = 0.6): Box {
  const s = Math.min((project.width * fraction) / art.width, (project.height * fraction) / art.height)
  const width = art.width * s
  const height = art.height * s
  return { x: (project.width - width) / 2, y: (project.height - height) / 2, width, height }
}

const round = (v: number) => Math.round(v * 100) / 100

/**
 * Un calque par élément, chacun dans sa propre boîte : on peut le déplacer, l'animer, le masquer
 * séparément. Tous ensemble, ils recomposent le dessin à l'endroit voulu.
 */
export function createVectorLayers(project: Project, art: VectorArtwork, options: PlaceOptions = {}): VectorLayer[] {
  const box = options.box ?? defaultBox(project, art)
  const sx = box.width / art.width
  const sy = box.height / art.height
  const start = options.start ?? 0
  const end = options.end ?? project.duration
  const layers: VectorLayer[] = []

  for (const element of art.elements) {
    const paths: VectorPath[] = []
    const boxes: Box[] = []
    for (const p of element.paths) {
      let segs
      try {
        segs = parsePath(p.d)
      } catch {
        continue
      }
      const b = pathBounds(segs)
      if (!b) continue
      const pad = p.stroke ? p.strokeWidth / 2 : 0
      boxes.push({ x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 })
      paths.push({ ...p, length: round(pathLength(segs)) })
    }
    const vb = unionBoxes(boxes)
    if (!vb || paths.length === 0) continue
    const viewBox = { x: round(vb.x), y: round(vb.y), width: Math.max(0.5, round(vb.width)), height: Math.max(0.5, round(vb.height)) }
    const name = options.prefix ? `${options.prefix} · ${element.name}` : element.name
    layers.push({
      id: newId(),
      name: uniqueName(name, [...project.layers, ...layers]),
      start,
      end,
      visible: true,
      locked: false,
      transform: {
        x: round(box.x + (viewBox.x + viewBox.width / 2) * sx),
        y: round(box.y + (viewBox.y + viewBox.height / 2) * sy),
        width: Math.max(1, round(viewBox.width * sx)),
        height: Math.max(1, round(viewBox.height * sy)),
        rotation: 0,
        opacity: 1,
        scale: 1,
      },
      animIn: null,
      animOut: null,
      emphasis: null,
      keyframes: {},
      type: 'vector',
      props: { viewBox, paths, tint: null },
    })
  }

  const cascade = options.cascade ?? 'none'
  if (cascade !== 'none' && layers.length) {
    // Toute la cascade tient en ~1,5 s, quel que soit le nombre d'éléments.
    const stagger = Math.min(0.12, 1.5 / layers.length)
    layers.forEach((layer, i) => {
      layer.start = Math.min(end - 0.1, start + i * stagger)
      const preset: InOutPreset = cascade
      layer.animIn = { ...createInOut(preset, layer, project, true), duration: cascade === 'draw' ? 0.9 : 0.45 }
    })
  }
  return layers
}

/** Couleurs distinctes d'un calque vectoriel (remplissages puis contours). */
export function vectorColors(layer: Pick<VectorLayer, 'props'>): string[] {
  const set = new Set<string>()
  for (const p of layer.props.paths) {
    if (p.fill) set.add(p.fill.toLowerCase())
    if (p.stroke) set.add(p.stroke.toLowerCase())
  }
  return [...set]
}
