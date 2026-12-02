/**
 * Vectorisation d'une image matricielle (PNG, JPEG…) en formes séparées.
 *
 *  1. Les couleurs sont réduites à une petite palette (k-moyennes).
 *  2. L'image est découpée en zones d'un seul tenant de même couleur ; les miettes sont
 *     absorbées par leur voisine.
 *  3. Le contour de chaque zone (et de ses trous) est suivi le long des bords des pixels,
 *     simplifié, puis lissé en courbes là où il n'y a pas d'angle franc.
 *
 * Chaque zone devient un élément indépendant : une fois dans Motio, un calque qu'on anime seul.
 * Ce module ne dépend pas du navigateur : il tourne dans un Web Worker et dans les tests.
 */

export interface RasterImage {
  width: number
  height: number
  /** RGBA, 4 octets par pixel. */
  data: Uint8ClampedArray | Uint8Array
}

export interface VectorizeOptions {
  /** Nombre de couleurs de la palette (2 à 24). */
  colors: number
  /** Taille minimale d'un élément, en fraction de la surface de l'image (ex. 0.0005). */
  minArea: number
  /** 0 : contours fidèles aux pixels ; 1 : courbes très lissées. */
  smoothing: number
  /** Retirer le fond : uni (zones de la couleur des bords qui touchent les bords) et/ou transparent. */
  removeBackground: boolean
  /** Un élément par zone (`element`) ou un par couleur (`color`). */
  grouping: 'element' | 'color'
  /** Au-delà, les plus petites zones sont regroupées par couleur. */
  maxElements?: number
}

export interface TracedElement {
  /** Couleur de remplissage (#rrggbb). */
  color: string
  /** Tracé SVG (règle de remplissage evenodd), dans le repère de l'image. */
  d: string
  area: number
}

export interface VectorizeResult {
  width: number
  height: number
  palette: string[]
  elements: TracedElement[]
}

export const DEFAULT_VECTORIZE: VectorizeOptions = {
  colors: 8,
  minArea: 0.0004,
  smoothing: 0.6,
  removeBackground: true,
  grouping: 'element',
  maxElements: 250,
}

const TRANSPARENT = -1

// --- Palette ------------------------------------------------------------------

/** Générateur pseudo-aléatoire déterministe : même image, même résultat. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
}

/** k-moyennes (initialisation k-means++) sur un échantillon des pixels opaques. */
function palette(img: RasterImage, opaque: Uint8Array, k: number): number[][] {
  const random = rng(img.width * 73856093 ^ img.height * 19349663 ^ k)
  const n = img.width * img.height
  const idx: number[] = []
  for (let i = 0; i < n; i++) if (opaque[i]) idx.push(i)
  if (idx.length === 0) return []
  const step = Math.max(1, Math.floor(idx.length / 20000))
  const sample: number[][] = []
  for (let i = 0; i < idx.length; i += step) {
    const p = idx[i] * 4
    sample.push([img.data[p], img.data[p + 1], img.data[p + 2]])
  }
  const dist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

  const centers: number[][] = [sample[Math.floor(random() * sample.length)].slice()]
  const best = sample.map((s) => dist(s, centers[0]))
  while (centers.length < k) {
    const total = best.reduce((a, b) => a + b, 0)
    if (total === 0) break // moins de couleurs distinctes que demandé
    let r = random() * total
    let pick = 0
    for (; pick < sample.length - 1; pick++) {
      r -= best[pick]
      if (r <= 0) break
    }
    centers.push(sample[pick].slice())
    for (let i = 0; i < sample.length; i++) best[i] = Math.min(best[i], dist(sample[i], centers[centers.length - 1]))
  }

  const assign = new Int32Array(sample.length)
  for (let iter = 0; iter < 16; iter++) {
    let moved = false
    for (let i = 0; i < sample.length; i++) {
      let bi = 0
      let bd = Infinity
      for (let c = 0; c < centers.length; c++) {
        const d = dist(sample[i], centers[c])
        if (d < bd) {
          bd = d
          bi = c
        }
      }
      if (assign[i] !== bi) {
        assign[i] = bi
        moved = true
      }
    }
    const sums = centers.map(() => [0, 0, 0, 0])
    for (let i = 0; i < sample.length; i++) {
      const s = sums[assign[i]]
      s[0] += sample[i][0]
      s[1] += sample[i][1]
      s[2] += sample[i][2]
      s[3]++
    }
    sums.forEach((s, c) => {
      if (s[3]) centers[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]
    })
    if (!moved && iter > 0) break
  }
  return centers
}

// --- Zones ----------------------------------------------------------------------

/** Étiquette chaque pixel avec sa zone d'un seul tenant (4-connexité). Renvoie aussi la surface de chaque zone. */
function components(labels: Int32Array, w: number, h: number): { comp: Int32Array; sizes: number[]; colorOf: number[] } {
  const comp = new Int32Array(w * h).fill(-1)
  const sizes: number[] = []
  const colorOf: number[] = []
  const stack = new Int32Array(w * h)
  for (let start = 0; start < w * h; start++) {
    if (comp[start] !== -1 || labels[start] === TRANSPARENT) continue
    const id = sizes.length
    const color = labels[start]
    let top = 0
    stack[top++] = start
    comp[start] = id
    let size = 0
    while (top) {
      const p = stack[--top]
      size++
      const x = p % w
      const y = (p - x) / w
      const visit = (q: number) => {
        if (comp[q] === -1 && labels[q] === color) {
          comp[q] = id
          stack[top++] = q
        }
      }
      if (x > 0) visit(p - 1)
      if (x < w - 1) visit(p + 1)
      if (y > 0) visit(p - w)
      if (y < h - 1) visit(p + w)
    }
    sizes.push(size)
    colorOf.push(color)
  }
  return { comp, sizes, colorOf }
}

/** Les zones trop petites prennent la couleur la plus fréquente autour d'elles (ou disparaissent). */
function absorbSmall(labels: Int32Array, w: number, h: number, minSize: number): void {
  for (let pass = 0; pass < 3; pass++) {
    const { comp, sizes } = components(labels, w, h)
    let changed = false
    // Couleurs voisines de chaque petite zone.
    const votes = new Map<number, Map<number, number>>()
    for (let p = 0; p < w * h; p++) {
      const c = comp[p]
      if (c === -1 || sizes[c] >= minSize) continue
      const x = p % w
      const y = (p - x) / w
      const vote = (q: number) => {
        if (comp[q] === c) return
        let m = votes.get(c)
        if (!m) votes.set(c, (m = new Map()))
        m.set(labels[q], (m.get(labels[q]) ?? 0) + 1)
      }
      if (x > 0) vote(p - 1)
      if (x < w - 1) vote(p + 1)
      if (y > 0) vote(p - w)
      if (y < h - 1) vote(p + w)
    }
    if (votes.size === 0) return
    const target = new Map<number, number>()
    for (const [c, m] of votes) {
      let best = TRANSPARENT
      let bestN = -1
      for (const [label, count] of m) if (count > bestN) [best, bestN] = [label, count]
      target.set(c, best)
    }
    for (let p = 0; p < w * h; p++) {
      const t = target.get(comp[p])
      if (t !== undefined && labels[p] !== t) {
        labels[p] = t
        changed = true
      }
    }
    if (!changed) return
  }
}

/** Filtre majoritaire 3×3 : gomme les franges d'anticrénelage entre deux couleurs. */
function majority(labels: Int32Array, w: number, h: number): Int32Array {
  const out = labels.slice()
  const counts = new Map<number, number>()
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      counts.clear()
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const l = labels[(y + dy) * w + x + dx]
        counts.set(l, (counts.get(l) ?? 0) + 1)
      }
      let best = labels[y * w + x]
      let bestN = counts.get(best) ?? 0
      for (const [l, n] of counts) if (n > bestN) [best, bestN] = [l, n]
      if (bestN >= 5) out[y * w + x] = best
    }
  }
  return out
}

// --- Contours -------------------------------------------------------------------

type Pt = { x: number; y: number }

/**
 * Contours d'une zone : boucles fermées le long des bords des pixels. Chaque bord entre un
 * pixel de la zone et un pixel extérieur est orienté (la zone à droite), puis les bords sont
 * enchaînés. Trous compris : avec la règle evenodd, l'ensemble se remplit correctement.
 */
export function traceRegion(inside: (x: number, y: number) => boolean, x0: number, y0: number, x1: number, y1: number): Pt[][] {
  const W = x1 - x0 + 2
  const key = (x: number, y: number) => (y - y0) * W + (x - x0)
  const out = new Map<number, number[]>()
  const add = (ax: number, ay: number, bx: number, by: number) => {
    const k = key(ax, ay)
    const list = out.get(k)
    const v = key(bx, by)
    if (list) list.push(v)
    else out.set(k, [v])
  }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!inside(x, y)) continue
      if (!inside(x, y - 1)) add(x, y, x + 1, y)
      if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1)
      if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1)
      if (!inside(x - 1, y)) add(x, y + 1, x, y)
    }
  }
  const toPt = (k: number): Pt => ({ x: (k % W) + x0, y: Math.floor(k / W) + y0 })
  const loops: Pt[][] = []
  for (const [startKey, list] of out) {
    while (list.length) {
      const loop: Pt[] = [toPt(startKey)]
      let prev = toPt(startKey)
      let cur = list.pop()!
      let guard = 0
      while (cur !== startKey && guard++ < 4_000_000) {
        const p = toPt(cur)
        loop.push(p)
        const next = out.get(cur)
        if (!next || next.length === 0) break
        // Coin où deux pixels se touchent en diagonale : on tourne toujours du même côté.
        let pick = next.length - 1
        if (next.length > 1) {
          const dx = p.x - prev.x
          const dy = p.y - prev.y
          pick = next.findIndex((n) => {
            const q = toPt(n)
            // Virage à droite (repère écran, y vers le bas) : (dx, dy) → (-dy, dx).
            return q.x - p.x === -dy && q.y - p.y === dx
          })
          if (pick < 0) pick = next.length - 1
        }
        prev = p
        cur = next.splice(pick, 1)[0]
      }
      if (loop.length >= 4) loops.push(loop)
    }
  }
  return loops
}

/** Ramer–Douglas–Peucker sur une boucle fermée. */
function simplify(loop: Pt[], eps: number): Pt[] {
  // On retire d'abord les points alignés (escaliers droits).
  const pts = loop.filter((p, i) => {
    const a = loop[(i - 1 + loop.length) % loop.length]
    const b = loop[(i + 1) % loop.length]
    return (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x) !== 0
  })
  if (pts.length < 4 || eps <= 0) return pts
  const rdp = (seg: Pt[]): Pt[] => {
    if (seg.length < 3) return seg
    const a = seg[0]
    const b = seg[seg.length - 1]
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    let maxD = -1
    let idx = 0
    for (let i = 1; i < seg.length - 1; i++) {
      const d = Math.abs((b.x - a.x) * (a.y - seg[i].y) - (a.x - seg[i].x) * (b.y - a.y)) / len
      if (d > maxD) {
        maxD = d
        idx = i
      }
    }
    if (maxD <= eps) return [a, b]
    return [...rdp(seg.slice(0, idx + 1)).slice(0, -1), ...rdp(seg.slice(idx))]
  }
  // Coupe la boucle au point le plus éloigné du premier.
  let far = 0
  let farD = -1
  for (let i = 1; i < pts.length; i++) {
    const d = (pts[i].x - pts[0].x) ** 2 + (pts[i].y - pts[0].y) ** 2
    if (d > farD) {
      farD = d
      far = i
    }
  }
  const first = rdp(pts.slice(0, far + 1))
  const second = rdp([...pts.slice(far), pts[0]])
  const result = [...first.slice(0, -1), ...second.slice(0, -1)]
  return result.length >= 3 ? result : pts
}

const r2 = (v: number) => Math.round(v * 100) / 100

/**
 * Boucle → tracé. Aux sommets « doux », une courbe passe par le milieu des côtés voisins
 * (le sommet sert de point de contrôle) ; aux angles francs, le tracé reste anguleux.
 */
function loopToPath(pts: Pt[], cornerAngle: number): string {
  const n = pts.length
  const mid = (i: number): Pt => {
    const a = pts[i % n]
    const b = pts[(i + 1) % n]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
  const turn = (i: number) => {
    const a = pts[(i - 1 + n) % n]
    const p = pts[i]
    const b = pts[(i + 1) % n]
    const a1 = Math.atan2(p.y - a.y, p.x - a.x)
    const a2 = Math.atan2(b.y - p.y, b.x - p.x)
    let d = Math.abs(a2 - a1)
    if (d > Math.PI) d = 2 * Math.PI - d
    return d
  }
  const start = mid(n - 1)
  let d = `M${r2(start.x)} ${r2(start.y)}`
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const m = mid(i)
    if (turn(i) > cornerAngle) d += `L${r2(p.x)} ${r2(p.y)}L${r2(m.x)} ${r2(m.y)}`
    else d += `Q${r2(p.x)} ${r2(p.y)} ${r2(m.x)} ${r2(m.y)}`
  }
  return `${d}Z`
}

// --- Assemblage -------------------------------------------------------------------

export function vectorize(img: RasterImage, options: Partial<VectorizeOptions> = {}): VectorizeResult {
  const o = { ...DEFAULT_VECTORIZE, ...options }
  const { width: w, height: h } = img
  const n = w * h
  if (w < 1 || h < 1 || img.data.length < n * 4) throw new Error('Image vide ou illisible.')

  const opaque = new Uint8Array(n)
  for (let i = 0; i < n; i++) opaque[i] = img.data[i * 4 + 3] >= 128 ? 1 : 0
  const centers = palette(img, opaque, Math.max(1, Math.min(24, Math.round(o.colors))))

  let labels: Int32Array = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    if (!opaque[i]) {
      labels[i] = TRANSPARENT
      continue
    }
    const p = i * 4
    let best = 0
    let bd = Infinity
    for (let c = 0; c < centers.length; c++) {
      const d = (img.data[p] - centers[c][0]) ** 2 + (img.data[p + 1] - centers[c][1]) ** 2 + (img.data[p + 2] - centers[c][2]) ** 2
      if (d < bd) {
        bd = d
        best = c
      }
    }
    labels[i] = best
  }
  if (o.smoothing > 0 && w > 2 && h > 2) labels = majority(labels, w, h)
  absorbSmall(labels, w, h, Math.max(2, Math.round(o.minArea * n)))

  // Fond uni : la couleur qui occupe l'essentiel du pourtour, retirée là où elle touche les bords.
  if (o.removeBackground) {
    const border = new Map<number, number>()
    let borderTotal = 0
    const count = (p: number) => {
      borderTotal++
      border.set(labels[p], (border.get(labels[p]) ?? 0) + 1)
    }
    for (let x = 0; x < w; x++) {
      count(x)
      count((h - 1) * w + x)
    }
    for (let y = 1; y < h - 1; y++) {
      count(y * w)
      count(y * w + w - 1)
    }
    let bg = TRANSPARENT
    let bgN = 0
    for (const [l, c] of border) if (l !== TRANSPARENT && c > bgN) [bg, bgN] = [l, c]
    if (bg !== TRANSPARENT && bgN / borderTotal >= 0.6) {
      const { comp, colorOf } = components(labels, w, h)
      const touching = new Set<number>()
      for (let x = 0; x < w; x++) touching.add(comp[x]).add(comp[(h - 1) * w + x])
      for (let y = 0; y < h; y++) touching.add(comp[y * w]).add(comp[y * w + w - 1])
      for (let p = 0; p < n; p++) if (comp[p] >= 0 && touching.has(comp[p]) && colorOf[comp[p]] === bg) labels[p] = TRANSPARENT
    }
  }

  const { comp, sizes, colorOf } = components(labels, w, h)
  // Boîte de chaque zone.
  const boxes = sizes.map(() => [Infinity, Infinity, -Infinity, -Infinity])
  for (let p = 0; p < n; p++) {
    const c = comp[p]
    if (c < 0) continue
    const x = p % w
    const y = (p - x) / w
    const b = boxes[c]
    if (x < b[0]) b[0] = x
    if (y < b[1]) b[1] = y
    if (x > b[2]) b[2] = x
    if (y > b[3]) b[3] = y
  }

  // Regroupements : par couleur, ou zones trop nombreuses (les plus petites, par couleur).
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b] - sizes[a])
  const max = o.maxElements ?? Infinity
  const groupOf = new Map<number, string>()
  order.forEach((c, rank) => groupOf.set(c, o.grouping === 'color' || rank >= max ? `color:${colorOf[c]}` : `zone:${c}`))

  const eps = 0.35 + o.smoothing * 0.9
  const corner = ((35 + o.smoothing * 85) * Math.PI) / 180
  const groups = new Map<string, { color: number; paths: string[]; area: number }>()
  for (const c of order) {
    const b = boxes[c]
    const loops = traceRegion((x, y) => x >= 0 && y >= 0 && x < w && y < h && comp[y * w + x] === c, b[0], b[1], b[2] + 1, b[3] + 1)
    const d = loops
      .map((l) => simplify(l, eps))
      .filter((l) => l.length >= 3)
      .map((l) => (o.smoothing > 0 ? loopToPath(l, corner) : `M${l.map((p) => `${p.x} ${p.y}`).join('L')}Z`))
      .join('')
    if (!d) continue
    const key = groupOf.get(c)!
    const g = groups.get(key)
    if (g) {
      g.paths.push(d)
      g.area += sizes[c]
    } else groups.set(key, { color: colorOf[c], paths: [d], area: sizes[c] })
  }

  const hexes = centers.map((c) => hex(c[0], c[1], c[2]))
  const elements = [...groups.values()]
    .sort((a, b) => b.area - a.area)
    .map((g) => ({ color: hexes[g.color], d: g.paths.join(''), area: g.area }))
  return { width: w, height: h, palette: hexes, elements }
}
