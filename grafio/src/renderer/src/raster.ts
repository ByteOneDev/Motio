/**
 * Outils matriciels purs (sans navigateur), partagés par les studios Pixel art et Photo.
 * Les images sont des tableaux RGBA (4 octets par pixel), comme ImageData.
 */

export type RGBA = [number, number, number, number]
export interface Pixels {
  width: number
  height: number
  data: Uint8ClampedArray
}

export function hexToRgba(hex: string): RGBA {
  let h = hex.replace('#', '')
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) : 255]
}

export function rgbaToHex([r, g, b, a]: RGBA | number[]): string {
  const h = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}${a < 255 ? h(a) : ''}`
}

export function getPixel(img: Pixels, x: number, y: number): RGBA {
  const i = (y * img.width + x) * 4
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]]
}

export function setPixel(img: Pixels, x: number, y: number, c: RGBA): void {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return
  const i = (y * img.width + x) * 4
  img.data[i] = c[0]
  img.data[i + 1] = c[1]
  img.data[i + 2] = c[2]
  img.data[i + 3] = c[3]
}

/** Écart entre deux couleurs (0 = identiques, 1 = opposées), transparence comprise. */
function distance(d: Uint8ClampedArray, i: number, c: RGBA): number {
  // Deux pixels transparents se ressemblent, quelle que soit leur couleur « cachée ».
  if (d[i + 3] === 0 && c[3] === 0) return 0
  const dr = d[i] - c[0]
  const dg = d[i + 1] - c[1]
  const db = d[i + 2] - c[2]
  const da = d[i + 3] - c[3]
  return Math.sqrt(dr * dr + dg * dg + db * db + da * da) / 510
}

/**
 * Zone du pot de peinture : les pixels de couleur proche (tolérance 0–1) de celui cliqué,
 * reliés à lui (`contiguous`) ou dans toute l'image. Renvoie un masque (1 = à remplir).
 */
export function fillMask(img: Pixels, x: number, y: number, tolerance = 0, contiguous = true): Uint8Array {
  const { width: w, height: h, data } = img
  const mask = new Uint8Array(w * h)
  if (x < 0 || y < 0 || x >= w || y >= h) return mask
  const target = getPixel(img, x, y)
  const match = (p: number) => distance(data, p * 4, target) <= tolerance + 1e-9
  if (!contiguous) {
    for (let p = 0; p < w * h; p++) if (match(p)) mask[p] = 1
    return mask
  }
  const stack = [y * w + x]
  mask[y * w + x] = 1
  while (stack.length) {
    const p = stack.pop()!
    const px = p % w
    const visit = (q: number) => {
      if (!mask[q] && match(q)) {
        mask[q] = 1
        stack.push(q)
      }
    }
    if (px > 0) visit(p - 1)
    if (px < w - 1) visit(p + 1)
    if (p >= w) visit(p - w)
    if (p < w * (h - 1)) visit(p + w)
  }
  return mask
}

/** Applique une couleur à tous les pixels d'un masque. */
export function paintMask(img: Pixels, mask: Uint8Array, c: RGBA): void {
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) continue
    const i = p * 4
    img.data[i] = c[0]
    img.data[i + 1] = c[1]
    img.data[i + 2] = c[2]
    img.data[i + 3] = c[3]
  }
}

type Pt = [number, number]

/** Segment de Bresenham : tous les pixels entre deux points, sans trou. */
export function linePoints(x0: number, y0: number, x1: number, y1: number): Pt[] {
  const pts: Pt[] = []
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (;;) {
    pts.push([x0, y0])
    if (x0 === x1 && y0 === y1) break
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x0 += sx
    }
    if (e2 <= dx) {
      err += dx
      y0 += sy
    }
  }
  return pts
}

export function rectPoints(x0: number, y0: number, x1: number, y1: number, filled: boolean): Pt[] {
  const [l, r] = [Math.min(x0, x1), Math.max(x0, x1)]
  const [t, b] = [Math.min(y0, y1), Math.max(y0, y1)]
  const pts: Pt[] = []
  for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) if (filled || x === l || x === r || y === t || y === b) pts.push([x, y])
  return pts
}

/** Ellipse inscrite dans le rectangle (contour d'un pixel d'épaisseur, ou pleine). */
export function ellipsePoints(x0: number, y0: number, x1: number, y1: number, filled: boolean): Pt[] {
  const [l, r] = [Math.min(x0, x1), Math.max(x0, x1)]
  const [t, b] = [Math.min(y0, y1), Math.max(y0, y1)]
  const cx = (l + r) / 2
  const cy = (t + b) / 2
  const rx = (r - l) / 2 + 0.5
  const ry = (b - t) / 2 + 0.5
  const inside = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
  const pts: Pt[] = []
  for (let y = t; y <= b; y++) {
    for (let x = l; x <= r; x++) {
      if (!inside(x, y)) continue
      // Contour : au moins un voisin hors de l'ellipse.
      if (filled || !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) pts.push([x, y])
    }
  }
  return pts
}

/** Ajoute les symétriques d'une liste de points (miroir horizontal et/ou vertical). */
export function mirrorPoints(pts: Pt[], w: number, h: number, mx: boolean, my: boolean): Pt[] {
  const out = [...pts]
  if (mx) for (const [x, y] of pts) out.push([w - 1 - x, y])
  if (my) for (const [x, y] of [...out]) out.push([x, h - 1 - y])
  return out
}

/**
 * Pixel art → SVG : les pixels voisins de même couleur sur une ligne forment un seul rectangle.
 * Le résultat est net à toutes les tailles (logo, favicon, impression).
 */
export function pixelsToSvg(img: Pixels, scale = 1): string {
  const rects: string[] = []
  const { width: w, height: h, data } = img
  for (let y = 0; y < h; y++) {
    let x = 0
    while (x < w) {
      const i = (y * w + x) * 4
      if (data[i + 3] === 0) {
        x++
        continue
      }
      let run = 1
      while (x + run < w && data.slice(i, i + 4).every((v, k) => data[i + run * 4 + k] === v)) run++
      const c = rgbaToHex([data[i], data[i + 1], data[i + 2], 255])
      const opacity = data[i + 3] < 255 ? ` fill-opacity="${(data[i + 3] / 255).toFixed(3)}"` : ''
      rects.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${c}"${opacity}/>`)
      x += run
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects.join('')}</svg>`
}

/** Superpose des calques (même taille), du bas vers le haut, en tenant compte de la transparence. */
export function composite(width: number, height: number, layers: { data: Uint8ClampedArray; opacity: number }[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4)
  for (const layer of layers) {
    const d = layer.data
    for (let i = 0; i < out.length; i += 4) {
      const a = (d[i + 3] / 255) * layer.opacity
      if (a <= 0) continue
      const ba = out[i + 3] / 255
      const oa = a + ba * (1 - a)
      for (let k = 0; k < 3; k++) out[i + k] = (d[i + k] * a + out[i + k] * ba * (1 - a)) / oa
      out[i + 3] = oa * 255
    }
  }
  return out
}

/** Couleur la plus proche dans une palette (pour adapter une image importée). */
export function nearest(palette: RGBA[], c: RGBA): RGBA {
  let best = palette[0]
  let bd = Infinity
  for (const p of palette) {
    const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2
    if (d < bd) [best, bd] = [p, d]
  }
  return best
}
