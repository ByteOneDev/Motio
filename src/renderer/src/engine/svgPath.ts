/**
 * Tracés SVG (attribut `d`) : lecture, transformation, boîte englobante et longueur.
 * Tous les segments sont ramenés à M / L / C / Q / Z en coordonnées absolues, ce qui permet
 * d'appliquer n'importe quelle transformation affine (les arcs sont convertis en courbes de Bézier).
 */

export type Seg =
  | { c: 'M'; x: number; y: number }
  | { c: 'L'; x: number; y: number }
  | { c: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { c: 'Q'; x1: number; y1: number; x: number; y: number }
  | { c: 'Z' }

/** Matrice affine [a, b, c, d, e, f] : x' = a·x + c·y + e, y' = b·x + d·y + f (comme en SVG). */
export type Matrix = [number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

const PARAMS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }

/** Découpe un attribut `d` en commandes et nombres (les drapeaux des arcs peuvent être collés : « a1 1 0 00 1 1 »). */
function tokenize(d: string): { cmd: string; args: number[] }[] {
  const out: { cmd: string; args: number[] }[] = []
  const number = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/
  let i = 0
  let current: { cmd: string; args: number[] } | null = null
  while (i < d.length) {
    const ch = d[i]
    if (/[\s,]/.test(ch)) {
      i++
      continue
    }
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) {
      current = { cmd: ch, args: [] }
      out.push(current)
      i++
      continue
    }
    if (!current) throw new Error(`Tracé invalide près de « ${d.slice(i, i + 12)} »`)
    // Drapeaux d'arc (4e et 5e paramètres) : un seul chiffre 0 ou 1.
    const lower = current.cmd.toLowerCase()
    const pos = current.args.length % 7
    if (lower === 'a' && (pos === 3 || pos === 4) && (ch === '0' || ch === '1')) {
      current.args.push(ch === '1' ? 1 : 0)
      i++
      continue
    }
    const m = number.exec(d.slice(i))
    if (!m) throw new Error(`Tracé invalide près de « ${d.slice(i, i + 12)} »`)
    current.args.push(Number(m[0]))
    i += m[0].length
  }
  return out
}

/** Lit un attribut `d`. Les commandes relatives et abrégées sont converties en absolu. */
export function parsePath(d: string): Seg[] {
  const segs: Seg[] = []
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  // Point de contrôle précédent, pour S et T.
  let lastC: { x: number; y: number } | null = null
  let lastQ: { x: number; y: number } | null = null

  for (const { cmd, args } of tokenize(d)) {
    const lower = cmd.toLowerCase()
    const rel = cmd !== cmd.toUpperCase()
    const n = PARAMS[lower]
    if (lower === 'z') {
      segs.push({ c: 'Z' })
      x = startX
      y = startY
      lastC = lastQ = null
      continue
    }
    if (args.length === 0 || args.length % n !== 0) throw new Error(`Commande « ${cmd} » : nombre de paramètres incorrect`)
    for (let k = 0; k < args.length; k += n) {
      const a = args.slice(k, k + n)
      const ox = rel ? x : 0
      const oy = rel ? y : 0
      let nextC: { x: number; y: number } | null = null
      let nextQ: { x: number; y: number } | null = null
      switch (lower) {
        case 'm':
          x = a[0] + ox
          y = a[1] + oy
          // Les paires qui suivent un M sont des L implicites.
          segs.push(k === 0 ? { c: 'M', x, y } : { c: 'L', x, y })
          if (k === 0) {
            startX = x
            startY = y
          }
          break
        case 'l':
          x = a[0] + ox
          y = a[1] + oy
          segs.push({ c: 'L', x, y })
          break
        case 'h':
          x = a[0] + ox
          segs.push({ c: 'L', x, y })
          break
        case 'v':
          y = a[0] + oy
          segs.push({ c: 'L', x, y })
          break
        case 'c': {
          const s: Seg = { c: 'C', x1: a[0] + ox, y1: a[1] + oy, x2: a[2] + ox, y2: a[3] + oy, x: a[4] + ox, y: a[5] + oy }
          segs.push(s)
          nextC = { x: s.x2, y: s.y2 }
          x = s.x
          y = s.y
          break
        }
        case 's': {
          const x1: number = lastC ? 2 * x - lastC.x : x
          const y1: number = lastC ? 2 * y - lastC.y : y
          const s: Seg = { c: 'C', x1, y1, x2: a[0] + ox, y2: a[1] + oy, x: a[2] + ox, y: a[3] + oy }
          segs.push(s)
          nextC = { x: s.x2, y: s.y2 }
          x = s.x
          y = s.y
          break
        }
        case 'q': {
          const s: Seg = { c: 'Q', x1: a[0] + ox, y1: a[1] + oy, x: a[2] + ox, y: a[3] + oy }
          segs.push(s)
          nextQ = { x: s.x1, y: s.y1 }
          x = s.x
          y = s.y
          break
        }
        case 't': {
          const x1: number = lastQ ? 2 * x - lastQ.x : x
          const y1: number = lastQ ? 2 * y - lastQ.y : y
          const s: Seg = { c: 'Q', x1, y1, x: a[0] + ox, y: a[1] + oy }
          segs.push(s)
          nextQ = { x: x1, y: y1 }
          x = s.x
          y = s.y
          break
        }
        case 'a': {
          const ex = a[5] + ox
          const ey = a[6] + oy
          segs.push(...arcToCubics(x, y, a[0], a[1], a[2], a[3] !== 0, a[4] !== 0, ex, ey))
          x = ex
          y = ey
          break
        }
      }
      lastC = nextC
      lastQ = nextQ
    }
  }
  return segs
}

/** Arc elliptique SVG → courbes de Bézier cubiques (spécification SVG, annexe F.6). */
export function arcToCubics(x1: number, y1: number, rx: number, ry: number, angle: number, large: boolean, sweep: boolean, x2: number, y2: number): Seg[] {
  if (x1 === x2 && y1 === y2) return []
  rx = Math.abs(rx)
  ry = Math.abs(ry)
  if (rx === 0 || ry === 0) return [{ c: 'L', x: x2, y: y2 }]
  const phi = (angle * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (x1 - x2) / 2
  const dy = (y1 - y2) / 2
  const x1p = cos * dx + sin * dy
  const y1p = -sin * dx + cos * dy
  // Rayons trop petits : on les agrandit juste assez.
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
  if (lambda > 1) {
    rx *= Math.sqrt(lambda)
    ry *= Math.sqrt(lambda)
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
  let k = Math.sqrt(Math.max(0, num / den))
  if (large === sweep) k = -k
  const cxp = (k * rx * y1p) / ry
  const cyp = (-k * ry * x1p) / rx
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2
  const vAngle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    return a
  }
  const theta1 = vAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
  let delta = vAngle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  if (sweep && delta < 0) delta += 2 * Math.PI

  const parts = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9))
  const step = delta / parts
  const t = (4 / 3) * Math.tan(step / 4)
  const point = (a: number) => {
    const ex = rx * Math.cos(a)
    const ey = ry * Math.sin(a)
    return { x: cos * ex - sin * ey + cx, y: sin * ex + cos * ey + cy }
  }
  const deriv = (a: number) => {
    const ex = -rx * Math.sin(a)
    const ey = ry * Math.cos(a)
    return { x: cos * ex - sin * ey, y: sin * ex + cos * ey }
  }
  const segs: Seg[] = []
  for (let i = 0; i < parts; i++) {
    const a1 = theta1 + i * step
    const a2 = a1 + step
    const p1 = point(a1)
    const p2 = point(a2)
    const d1 = deriv(a1)
    const d2 = deriv(a2)
    const end = i === parts - 1 ? { x: x2, y: y2 } : p2
    segs.push({ c: 'C', x1: p1.x + t * d1.x, y1: p1.y + t * d1.y, x2: p2.x - t * d2.x, y2: p2.y - t * d2.y, x: end.x, y: end.y })
  }
  return segs
}

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

/** Facteur d'échelle moyen d'une matrice (pour les épaisseurs de trait). */
export function matrixScale(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
}

export function transformPath(segs: Seg[], m: Matrix): Seg[] {
  const tx = (x: number, y: number) => m[0] * x + m[2] * y + m[4]
  const ty = (x: number, y: number) => m[1] * x + m[3] * y + m[5]
  return segs.map((s) => {
    switch (s.c) {
      case 'M':
      case 'L':
        return { c: s.c, x: tx(s.x, s.y), y: ty(s.x, s.y) }
      case 'C':
        return { c: 'C', x1: tx(s.x1, s.y1), y1: ty(s.x1, s.y1), x2: tx(s.x2, s.y2), y2: ty(s.x2, s.y2), x: tx(s.x, s.y), y: ty(s.x, s.y) }
      case 'Q':
        return { c: 'Q', x1: tx(s.x1, s.y1), y1: ty(s.x1, s.y1), x: tx(s.x, s.y), y: ty(s.x, s.y) }
      case 'Z':
        return s
    }
  })
}

export function serializePath(segs: Seg[], precision = 2): string {
  const f = (v: number) => {
    const r = Number(v.toFixed(precision))
    return Object.is(r, -0) ? '0' : String(r)
  }
  return segs
    .map((s) => {
      switch (s.c) {
        case 'M':
        case 'L':
          return `${s.c}${f(s.x)} ${f(s.y)}`
        case 'C':
          return `C${f(s.x1)} ${f(s.y1)} ${f(s.x2)} ${f(s.y2)} ${f(s.x)} ${f(s.y)}`
        case 'Q':
          return `Q${f(s.x1)} ${f(s.y1)} ${f(s.x)} ${f(s.y)}`
        case 'Z':
          return 'Z'
      }
    })
    .join('')
}

/** Points du tracé, courbes découpées en `steps` morceaux (sous-chemins séparés). */
export function flatten(segs: Seg[], steps = 12): { x: number; y: number }[][] {
  const out: { x: number; y: number }[][] = []
  let cur: { x: number; y: number }[] = []
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  for (const s of segs) {
    switch (s.c) {
      case 'M':
        if (cur.length) out.push(cur)
        cur = [{ x: s.x, y: s.y }]
        x = sx = s.x
        y = sy = s.y
        break
      case 'L':
        if (!cur.length) cur.push({ x, y })
        cur.push({ x: s.x, y: s.y })
        x = s.x
        y = s.y
        break
      case 'C':
        if (!cur.length) cur.push({ x, y })
        for (let i = 1; i <= steps; i++) {
          const t = i / steps
          const u = 1 - t
          cur.push({
            x: u * u * u * x + 3 * u * u * t * s.x1 + 3 * u * t * t * s.x2 + t * t * t * s.x,
            y: u * u * u * y + 3 * u * u * t * s.y1 + 3 * u * t * t * s.y2 + t * t * t * s.y,
          })
        }
        x = s.x
        y = s.y
        break
      case 'Q':
        if (!cur.length) cur.push({ x, y })
        for (let i = 1; i <= steps; i++) {
          const t = i / steps
          const u = 1 - t
          cur.push({ x: u * u * x + 2 * u * t * s.x1 + t * t * s.x, y: u * u * y + 2 * u * t * s.y1 + t * t * s.y })
        }
        x = s.x
        y = s.y
        break
      case 'Z':
        if (cur.length) {
          cur.push({ x: sx, y: sy })
          out.push(cur)
          cur = []
        }
        x = sx
        y = sy
        break
    }
  }
  if (cur.length) out.push(cur)
  return out
}

/** Boîte englobante (`null` pour un tracé vide). */
export function pathBounds(segs: Seg[]): Box | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const poly of flatten(segs, 16)) {
    for (const p of poly) {
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x > maxX) maxX = p.x
      if (p.y > maxY) maxY = p.y
    }
  }
  if (!Number.isFinite(minX)) return null
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export function pathLength(segs: Seg[]): number {
  let total = 0
  for (const poly of flatten(segs, 16)) {
    for (let i = 1; i < poly.length; i++) total += Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y)
  }
  return total
}

export function unionBoxes(boxes: Box[]): Box | null {
  if (!boxes.length) return null
  const minX = Math.min(...boxes.map((b) => b.x))
  const minY = Math.min(...boxes.map((b) => b.y))
  const maxX = Math.max(...boxes.map((b) => b.x + b.width))
  const maxY = Math.max(...boxes.map((b) => b.y + b.height))
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

// --- Formes de base SVG → tracés ---------------------------------------------

export function rectPath(x: number, y: number, w: number, h: number, rx = 0, ry = rx): string {
  if (w <= 0 || h <= 0) return ''
  rx = Math.min(Math.max(0, rx), w / 2)
  ry = Math.min(Math.max(0, ry), h / 2)
  if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
  return (
    `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}` +
    `A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
  )
}

export function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  if (rx <= 0 || ry <= 0) return ''
  return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`
}

export function polyPath(points: string, closed: boolean): string {
  const n = points.trim().split(/[\s,]+/).filter(Boolean).map(Number)
  if (n.length < 4 || n.some((v) => !Number.isFinite(v))) return ''
  let d = `M${n[0]} ${n[1]}`
  for (let i = 2; i + 1 < n.length; i += 2) d += `L${n[i]} ${n[i + 1]}`
  return closed ? `${d}Z` : d
}
