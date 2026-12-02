import { create } from 'zustand'
import { composite, hexToRgba, type Pixels } from '../raster'

export type PixelTool = 'pencil' | 'eraser' | 'fill' | 'picker' | 'line' | 'rect' | 'ellipse' | 'move'

export interface PixelLayer {
  id: string
  name: string
  visible: boolean
  opacity: number
  data: Uint8ClampedArray
}

/** Palettes de départ (couleurs libres de droits, choisies pour le pixel art). */
export const PALETTES: { id: string; label: string; colors: string[] }[] = [
  {
    id: 'vivid16',
    label: 'Vive 16',
    colors: ['#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8', '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa'],
  },
  { id: 'console4', label: 'Console verte', colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'] },
  { id: 'mono', label: 'Noir & blanc', colors: ['#000000', '#555555', '#aaaaaa', '#ffffff'] },
  { id: 'motio', label: 'Motio', colors: ['#7c5cff', '#ff4d8d', '#ffd60a', '#2ec4b6', '#ffffff', '#101218', '#38bdf8', '#f97316'] },
  { id: 'pastel', label: 'Pastel', colors: ['#fbf8cc', '#fde4cf', '#ffcfd2', '#f1c0e8', '#cfbaf0', '#a3c4f3', '#90dbf4', '#8eecf5', '#98f5e1', '#b9fbc0'] },
  { id: 'earth', label: 'Terre', colors: ['#2b1d14', '#4e342e', '#795548', '#a1887f', '#d7ccc8', '#33691e', '#689f38', '#aed581', '#f9a825', '#fff8e1'] },
  { id: 'ocean', label: 'Océan', colors: ['#03045e', '#023e8a', '#0077b6', '#0096c7', '#00b4d8', '#48cae4', '#90e0ef', '#caf0f8', '#ffffff', '#f4a261'] },
  { id: 'neon', label: 'Néon', colors: ['#0d0221', '#261447', '#ff00a0', '#ff6ad5', '#c774e8', '#ad8cff', '#8795e8', '#94d0ff', '#00f5d4', '#fee440'] },
  { id: 'sepia', label: 'Sépia', colors: ['#1b0e04', '#3d2414', '#6b4226', '#8c5a3c', '#b08968', '#ddb892', '#ede0d4', '#fffaf0'] },
  { id: 'skin', label: 'Personnages', colors: ['#2b1b17', '#5d3a2b', '#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#1a1c2c', '#ff004d', '#29adff', '#00e436', '#ffec27'] },
]

interface Snapshot {
  layers: PixelLayer[]
  width: number
  height: number
}

interface PixelState {
  name: string
  width: number
  height: number
  layers: PixelLayer[]
  current: string
  tool: PixelTool
  color: string
  secondary: string
  palette: string[]
  size: number
  filled: boolean
  /** Pot de peinture : remplir toute l'image (et pas seulement la zone reliée). */
  global: boolean
  mirrorX: boolean
  mirrorY: boolean
  grid: boolean
  past: Snapshot[]
  future: Snapshot[]
  /** Incrémenté à chaque modification des pixels (redessin). */
  version: number
  /** Le document a changé depuis l'ouverture / l'enregistrement. */
  dirty: boolean
  set: (p: Partial<Pick<PixelState, 'tool' | 'color' | 'secondary' | 'size' | 'filled' | 'global' | 'mirrorX' | 'mirrorY' | 'grid' | 'palette' | 'current' | 'name'>>) => void
  /** À appeler avant une modification : enregistre l'état pour « Annuler ». */
  checkpoint: () => void
  touch: () => void
  undo: () => void
  redo: () => void
  reset: (width: number, height: number, name?: string, layers?: PixelLayer[]) => void
}

const newId = () => crypto.randomUUID()
const clone = (layers: PixelLayer[]) => layers.map((l) => ({ ...l, data: l.data.slice() }))

export function blankLayer(width: number, height: number, name: string): PixelLayer {
  return { id: newId(), name, visible: true, opacity: 1, data: new Uint8ClampedArray(width * height * 4) }
}

export const usePixel = create<PixelState>()((set, get) => {
  const first = blankLayer(32, 32, 'Calque 1')
  return {
    name: 'Pixel art',
    width: 32,
    height: 32,
    layers: [first],
    current: first.id,
    tool: 'pencil',
    color: '#ff004d',
    secondary: '#00000000',
    palette: PALETTES[0].colors,
    size: 1,
    filled: false,
    global: false,
    mirrorX: false,
    mirrorY: false,
    grid: true,
    past: [],
    future: [],
    version: 0,
    dirty: false,
    set: (p) => set(p),
    checkpoint() {
      const { layers, width, height, past } = get()
      set({ past: [...past, { layers: clone(layers), width, height }].slice(-60), future: [], dirty: true })
    },
    touch: () => set({ version: get().version + 1 }),
    undo() {
      const { past, future, layers, width, height } = get()
      const s = past.at(-1)
      if (!s) return
      set({ ...s, current: s.layers.some((l) => l.id === get().current) ? get().current : s.layers[0].id, past: past.slice(0, -1), future: [...future, { layers: clone(layers), width, height }], version: get().version + 1 })
    },
    redo() {
      const { past, future, layers, width, height } = get()
      const s = future.at(-1)
      if (!s) return
      set({ ...s, current: s.layers.some((l) => l.id === get().current) ? get().current : s.layers[0].id, future: future.slice(0, -1), past: [...past, { layers: clone(layers), width, height }], version: get().version + 1 })
    },
    reset(width, height, name = 'Pixel art', layers) {
      const ls = layers ?? [blankLayer(width, height, 'Calque 1')]
      set({ width, height, name, layers: ls, current: ls[ls.length - 1].id, past: [], future: [], version: get().version + 1, dirty: false })
    },
  }
})

export function currentLayer(): PixelLayer | undefined {
  const s = usePixel.getState()
  return s.layers.find((l) => l.id === s.current)
}

export function layerPixels(layer: PixelLayer): Pixels {
  const s = usePixel.getState()
  return { width: s.width, height: s.height, data: layer.data }
}

/** Image finale (calques visibles fusionnés). */
export function flatten(): Pixels {
  const s = usePixel.getState()
  return { width: s.width, height: s.height, data: composite(s.width, s.height, s.layers.filter((l) => l.visible)) }
}

/** Change la taille du dessin (le contenu reste ancré en haut à gauche, ou centré). */
export function resizeCanvas(width: number, height: number, center = true): void {
  const s = usePixel.getState()
  s.checkpoint()
  const dx = center ? Math.floor((width - s.width) / 2) : 0
  const dy = center ? Math.floor((height - s.height) / 2) : 0
  const layers = s.layers.map((l) => {
    const data = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        data.set(l.data.subarray((y * s.width + x) * 4, (y * s.width + x) * 4 + 4), (ny * width + nx) * 4)
      }
    }
    return { ...l, data }
  })
  usePixel.setState({ width, height, layers, version: s.version + 1 })
}

export function addLayer(): void {
  const s = usePixel.getState()
  s.checkpoint()
  const layer = blankLayer(s.width, s.height, `Calque ${s.layers.length + 1}`)
  const index = s.layers.findIndex((l) => l.id === s.current)
  const layers = [...s.layers]
  layers.splice(index + 1, 0, layer)
  usePixel.setState({ layers, current: layer.id, version: s.version + 1 })
}

export function removeLayer(id: string): void {
  const s = usePixel.getState()
  if (s.layers.length <= 1) return
  s.checkpoint()
  const layers = s.layers.filter((l) => l.id !== id)
  usePixel.setState({ layers, current: s.current === id ? layers[layers.length - 1].id : s.current, version: s.version + 1 })
}

export function moveLayer(id: string, dir: 1 | -1): void {
  const s = usePixel.getState()
  const i = s.layers.findIndex((l) => l.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= s.layers.length) return
  s.checkpoint()
  const layers = [...s.layers]
  ;[layers[i], layers[j]] = [layers[j], layers[i]]
  usePixel.setState({ layers, version: s.version + 1 })
}

export function updateLayer(id: string, patch: Partial<Pick<PixelLayer, 'name' | 'visible' | 'opacity'>>): void {
  const s = usePixel.getState()
  usePixel.setState({ layers: s.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)), version: s.version + 1, dirty: true })
}

/** Fusionne le calque courant avec celui du dessous. */
export function mergeDown(): void {
  const s = usePixel.getState()
  const i = s.layers.findIndex((l) => l.id === s.current)
  if (i <= 0) return
  s.checkpoint()
  const below = s.layers[i - 1]
  const merged = { ...below, data: composite(s.width, s.height, [below, s.layers[i]].filter((l) => l.visible)) }
  const layers = s.layers.filter((_, k) => k !== i).map((l) => (l.id === below.id ? merged : l))
  usePixel.setState({ layers, current: below.id, version: s.version + 1 })
}

// --- Fichier -------------------------------------------------------------------

function toBase64(bytes: Uint8ClampedArray): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

function fromBase64(text: string): Uint8ClampedArray {
  const bin = atob(text)
  const out = new Uint8ClampedArray(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export interface PixelFile {
  width: number
  height: number
  palette: string[]
  layers: { name: string; visible: boolean; opacity: number; rgba: string }[]
}

export function serializePixel(): PixelFile {
  const s = usePixel.getState()
  return { width: s.width, height: s.height, palette: s.palette, layers: s.layers.map((l) => ({ name: l.name, visible: l.visible, opacity: l.opacity, rgba: toBase64(l.data) })) }
}

export function loadPixel(file: PixelFile, name: string): void {
  if (!(file.width >= 1 && file.width <= 1024 && file.height >= 1 && file.height <= 1024)) throw new Error('Taille d’image invalide.')
  const layers = file.layers.map((l) => {
    const data = fromBase64(l.rgba)
    if (data.length !== file.width * file.height * 4) throw new Error('Calque corrompu.')
    return { id: newId(), name: l.name, visible: l.visible, opacity: l.opacity, data }
  })
  usePixel.getState().reset(file.width, file.height, name, layers.length ? layers : undefined)
  if (file.palette?.length) usePixel.setState({ palette: file.palette })
}

/** Image importée → pixels de la taille du dessin, éventuellement ramenée à la palette. */
export async function importImageToLayer(src: string, fitPalette: boolean): Promise<void> {
  const s = usePixel.getState()
  const img = new Image()
  img.src = src
  await img.decode()
  const c = document.createElement('canvas')
  c.width = s.width
  c.height = s.height
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const k = Math.min(s.width / img.naturalWidth, s.height / img.naturalHeight)
  const w = img.naturalWidth * k
  const h = img.naturalHeight * k
  ctx.drawImage(img, (s.width - w) / 2, (s.height - h) / 2, w, h)
  const data = ctx.getImageData(0, 0, s.width, s.height).data
  const { nearest } = await import('../raster')
  const palette = s.palette.map(hexToRgba)
  for (let i = 0; i < data.length; i += 4) {
    // Les pixels à moitié transparents deviennent nets : opaques ou vides.
    data[i + 3] = data[i + 3] >= 128 ? 255 : 0
    if (fitPalette && data[i + 3]) data.set(nearest(palette, [data[i], data[i + 1], data[i + 2], 255]), i)
  }
  s.checkpoint()
  const layer = { ...blankLayer(s.width, s.height, 'Image importée'), data: new Uint8ClampedArray(data) }
  usePixel.setState({ layers: [...s.layers, layer], current: layer.id, version: s.version + 1 })
}
