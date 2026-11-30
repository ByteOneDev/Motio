import { create } from 'zustand'

export type PhotoTool = 'hand' | 'brush' | 'eraser' | 'fill' | 'picker' | 'crop'

/** Réglages non destructifs : ils s'appliquent à l'affichage et à l'export, jamais aux pixels. */
export interface Adjust {
  exposure: number
  contrast: number
  saturation: number
  temperature: number
  hue: number
  vignette: number
  blur: number
}

export const NEUTRAL: Adjust = { exposure: 0, contrast: 0, saturation: 0, temperature: 0, hue: 0, vignette: 0, blur: 0 }

export const FILTERS: { id: string; label: string; adjust: Partial<Adjust> }[] = [
  { id: 'none', label: 'Original', adjust: {} },
  { id: 'vivid', label: 'Vif', adjust: { saturation: 0.4, contrast: 0.15 } },
  { id: 'bw', label: 'Noir & blanc', adjust: { saturation: -1, contrast: 0.15 } },
  { id: 'warm', label: 'Chaud', adjust: { temperature: 0.45, saturation: 0.1 } },
  { id: 'cold', label: 'Froid', adjust: { temperature: -0.45 } },
  { id: 'vintage', label: 'Vintage', adjust: { saturation: -0.35, temperature: 0.35, contrast: -0.1, vignette: 0.45 } },
  { id: 'soft', label: 'Doux', adjust: { contrast: -0.2, exposure: 0.08 } },
  { id: 'drama', label: 'Dramatique', adjust: { contrast: 0.4, saturation: -0.2, vignette: 0.6, exposure: -0.08 } },
]

interface Snapshot {
  base: ImageData
  paint: ImageData
  adjust: Adjust
}

interface PhotoState {
  name: string
  /** Image de travail (pixels de la photo, recadrage et rotations appliqués). */
  base: HTMLCanvasElement | null
  /** Calque de retouche peint par-dessus (pinceau, pot de peinture). */
  paint: HTMLCanvasElement | null
  adjust: Adjust
  tool: PhotoTool
  color: string
  size: number
  hardness: number
  opacity: number
  tolerance: number
  version: number
  dirty: boolean
  past: Snapshot[]
  future: Snapshot[]
  set: (p: Partial<Pick<PhotoState, 'tool' | 'color' | 'size' | 'hardness' | 'opacity' | 'tolerance' | 'name'>>) => void
  setAdjust: (a: Partial<Adjust>) => void
  checkpoint: () => void
  touch: () => void
  undo: () => void
  redo: () => void
}

function snapshot(s: Pick<PhotoState, 'base' | 'paint' | 'adjust'>): Snapshot | null {
  if (!s.base || !s.paint) return null
  return {
    base: s.base.getContext('2d')!.getImageData(0, 0, s.base.width, s.base.height),
    paint: s.paint.getContext('2d')!.getImageData(0, 0, s.paint.width, s.paint.height),
    adjust: { ...s.adjust },
  }
}

function restore(snap: Snapshot): Pick<PhotoState, 'base' | 'paint' | 'adjust'> {
  const make = (img: ImageData) => {
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    c.getContext('2d')!.putImageData(img, 0, 0)
    return c
  }
  return { base: make(snap.base), paint: make(snap.paint), adjust: snap.adjust }
}

export const usePhoto = create<PhotoState>()((set, get) => ({
  name: 'Photo',
  base: null,
  paint: null,
  adjust: { ...NEUTRAL },
  tool: 'hand',
  color: '#ff4d8d',
  size: 40,
  hardness: 0.6,
  opacity: 1,
  tolerance: 0.15,
  version: 0,
  dirty: false,
  past: [],
  future: [],
  set: (p) => set(p),
  setAdjust: (a) => set({ adjust: { ...get().adjust, ...a }, version: get().version + 1, dirty: true }),
  checkpoint() {
    const snap = snapshot(get())
    // Une photo de 12 Mpx pèse ~48 Mo par état : l'historique est limité.
    if (snap) set({ past: [...get().past, snap].slice(-15), future: [], dirty: true })
  },
  touch: () => set({ version: get().version + 1 }),
  undo() {
    const { past, future } = get()
    const snap = past.at(-1)
    const now = snapshot(get())
    if (!snap || !now) return
    set({ ...restore(snap), past: past.slice(0, -1), future: [...future, now], version: get().version + 1 })
  },
  redo() {
    const { past, future } = get()
    const snap = future.at(-1)
    const now = snapshot(get())
    if (!snap || !now) return
    set({ ...restore(snap), future: future.slice(0, -1), past: [...past, now], version: get().version + 1 })
  },
}))

const MAX_SIDE = 4096

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/** Ouvre une photo (réduite à 4096 px de côté au plus, pour rester fluide). */
export async function openPhoto(src: string, name: string): Promise<void> {
  const img = new Image()
  img.src = src
  await img.decode()
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const base = canvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k))
  const ctx = base.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, base.width, base.height)
  usePhoto.setState({ name, base, paint: canvas(base.width, base.height), adjust: { ...NEUTRAL }, past: [], future: [], dirty: false, version: usePhoto.getState().version + 1 })
}

/** Toile vierge (pour peindre ou composer). */
export function newPhoto(width: number, height: number, background: string | null, name = 'Sans titre'): void {
  const base = canvas(width, height)
  if (background) {
    const ctx = base.getContext('2d')!
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
  }
  usePhoto.setState({ name, base, paint: canvas(width, height), adjust: { ...NEUTRAL }, past: [], future: [], dirty: false, version: usePhoto.getState().version + 1 })
}

/** Applique une transformation géométrique aux deux calques (rotation, miroir, recadrage). */
function transform(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, src: HTMLCanvasElement) => void): void {
  const s = usePhoto.getState()
  if (!s.base || !s.paint) return
  s.checkpoint()
  const apply = (src: HTMLCanvasElement) => {
    const c = canvas(w, h)
    draw(c.getContext('2d')!, src)
    return c
  }
  usePhoto.setState({ base: apply(s.base), paint: apply(s.paint), version: s.version + 1 })
}

export function rotatePhoto(dir: 1 | -1): void {
  const { base } = usePhoto.getState()
  if (!base) return
  const { width: w, height: h } = base
  transform(h, w, (ctx, src) => {
    ctx.translate(h / 2, w / 2)
    ctx.rotate((dir * Math.PI) / 2)
    ctx.drawImage(src, -w / 2, -h / 2)
  })
}

export function flipPhoto(axis: 'h' | 'v'): void {
  const { base } = usePhoto.getState()
  if (!base) return
  const { width: w, height: h } = base
  transform(w, h, (ctx, src) => {
    ctx.translate(axis === 'h' ? w : 0, axis === 'v' ? h : 0)
    ctx.scale(axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1)
    ctx.drawImage(src, 0, 0)
  })
}

export function cropPhoto(r: { x: number; y: number; w: number; h: number }): void {
  const x = Math.round(r.x)
  const y = Math.round(r.y)
  const w = Math.max(1, Math.round(r.w))
  const h = Math.max(1, Math.round(r.h))
  transform(w, h, (ctx, src) => ctx.drawImage(src, -x, -y))
}

/** Photo + retouches, sans les réglages (pour le pot de peinture et la pipette). */
export function mergedPixels(): ImageData | null {
  const { base, paint } = usePhoto.getState()
  if (!base || !paint) return null
  const c = canvas(base.width, base.height)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(base, 0, 0)
  ctx.drawImage(paint, 0, 0)
  return ctx.getImageData(0, 0, c.width, c.height)
}

/**
 * Dessine la photo réglée dans `ctx`, sur le rectangle (x, y, w, h). Les réglages sont faits par
 * les filtres du canvas (accélérés), la température et le vignetage par des calques de fusion.
 */
export function renderPhoto(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const { base, paint, adjust: a } = usePhoto.getState()
  if (!base || !paint) return
  const k = w / base.width
  const work = canvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
  const wctx = work.getContext('2d')!
  wctx.filter = [
    `brightness(${1 + a.exposure})`,
    `contrast(${1 + a.contrast})`,
    `saturate(${1 + a.saturation})`,
    a.hue ? `hue-rotate(${a.hue}deg)` : '',
    a.blur > 0 ? `blur(${a.blur * k}px)` : '',
  ].join(' ')
  wctx.drawImage(base, 0, 0, work.width, work.height)
  wctx.drawImage(paint, 0, 0, work.width, work.height)
  wctx.filter = 'none'
  const shape = canvas(work.width, work.height)
  shape.getContext('2d')!.drawImage(work, 0, 0)
  if (a.temperature) {
    wctx.globalCompositeOperation = 'soft-light'
    wctx.fillStyle = a.temperature > 0 ? `rgba(255,140,40,${a.temperature * 0.55})` : `rgba(40,120,255,${-a.temperature * 0.55})`
    wctx.fillRect(0, 0, work.width, work.height)
  }
  if (a.vignette > 0) {
    wctx.globalCompositeOperation = 'multiply'
    const r = Math.hypot(work.width, work.height) / 2
    const g = wctx.createRadialGradient(work.width / 2, work.height / 2, r * (1 - a.vignette * 0.6) * 0.6, work.width / 2, work.height / 2, r)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(1, `rgba(0,0,0,${0.85 * a.vignette})`)
    wctx.fillStyle = g
    wctx.fillRect(0, 0, work.width, work.height)
  }
  // Les zones transparentes (gomme) le restent.
  wctx.globalCompositeOperation = 'destination-in'
  wctx.drawImage(shape, 0, 0)
  ctx.drawImage(work, x, y, w, h)
}

/** Image finale en pleine résolution, pour l'export. */
export function exportCanvas(): HTMLCanvasElement | null {
  const { base } = usePhoto.getState()
  if (!base) return null
  const c = canvas(base.width, base.height)
  renderPhoto(c.getContext('2d')!, 0, 0, base.width, base.height)
  return c
}
