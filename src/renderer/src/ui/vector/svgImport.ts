import { ellipsePath, matrixScale, parsePath, polyPath, rectPath, serializePath, transformPath, type Matrix } from '@/engine/svgPath'
import type { ArtworkElement, ArtworkPath, VectorArtwork } from '@/model/vector'

/**
 * SVG → dessin découpé en éléments. Le SVG est inséré (invisible) dans la page pour que le
 * navigateur résolve styles, classes CSS, héritage et transformations ; on lit ensuite, pour
 * chaque forme, son tracé ramené dans le repère du dessin et ses couleurs finales.
 */

export type SvgGrouping = 'shape' | 'group'

export interface SvgImport {
  artwork: VectorArtwork
  /** Éléments ignorés (textes, images intégrées, symboles réutilisés…). */
  skipped: number
}

const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon'
const IGNORED_CONTAINERS = 'defs, clipPath, mask, symbol, marker, pattern'
const SHAPE_NAMES: Record<string, string> = {
  path: 'Tracé',
  rect: 'Rectangle',
  circle: 'Cercle',
  ellipse: 'Ellipse',
  line: 'Ligne',
  polyline: 'Ligne brisée',
  polygon: 'Polygone',
}

export class SvgImportError extends Error {}

/** Le SVG n'est jamais exécuté : scripts, contenus étrangers et attributs d'événements sont retirés. */
function sanitize(root: Element): void {
  for (const el of [...root.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video, animate, set, animateTransform, animateMotion')]) el.remove()
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const attr of [...el.attributes]) {
      if (/^on/i.test(attr.name)) el.removeAttribute(attr.name)
      else if (/href$/i.test(attr.name) && !attr.value.trim().startsWith('#')) el.removeAttribute(attr.name)
    }
  }
}

function toHex(css: string, opacity: number): string | null {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(css)
  if (!m) return null
  let a = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4])
  a *= opacity
  if (a <= 0.004) return null
  const h = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')
  return `#${h(+m[1])}${h(+m[2])}${h(+m[3])}${a < 0.996 ? h(a * 255) : ''}`
}

/** Couleur d'un remplissage ou d'un contour. Les dégradés sont remplacés par leur couleur médiane. */
function paint(value: string, opacity: number, doc: Element): string | null {
  if (!value || value === 'none') return null
  const url = /url\(["']?#([^"')]+)["']?\)/.exec(value)
  if (url) {
    const stops = [...(doc.querySelector(`[id="${CSS.escape(url[1])}"]`)?.querySelectorAll('stop') ?? [])]
    const stop = stops[Math.floor((stops.length - 1) / 2)]
    if (!stop) return null
    const cs = getComputedStyle(stop)
    return toHex(cs.stopColor, opacity * Number(cs.stopOpacity || 1))
  }
  return toHex(value, opacity)
}

function shapePath(el: SVGGeometryElement): string {
  const len = (v: SVGAnimatedLength) => v.baseVal.value
  switch (el.tagName.toLowerCase()) {
    case 'path':
      return el.getAttribute('d') ?? ''
    case 'rect': {
      const r = el as SVGRectElement
      const rx = r.hasAttribute('rx') ? len(r.rx) : r.hasAttribute('ry') ? len(r.ry) : 0
      const ry = r.hasAttribute('ry') ? len(r.ry) : rx
      return rectPath(len(r.x), len(r.y), len(r.width), len(r.height), rx, ry)
    }
    case 'circle': {
      const c = el as SVGCircleElement
      return ellipsePath(len(c.cx), len(c.cy), len(c.r), len(c.r))
    }
    case 'ellipse': {
      const e = el as SVGEllipseElement
      return ellipsePath(len(e.cx), len(e.cy), len(e.rx), len(e.ry))
    }
    case 'line': {
      const l = el as SVGLineElement
      return `M${len(l.x1)} ${len(l.y1)}L${len(l.x2)} ${len(l.y2)}`
    }
    case 'polyline':
      return polyPath(el.getAttribute('points') ?? '', false)
    case 'polygon':
      return polyPath(el.getAttribute('points') ?? '', true)
  }
  return ''
}

function toMatrix(m: DOMMatrix): Matrix {
  return [m.a, m.b, m.c, m.d, m.e, m.f]
}

/** Taille du dessin : viewBox, sinon width / height, sinon 512 × 512. */
function intrinsicSize(svg: SVGSVGElement): { width: number; height: number } {
  const vb = svg.viewBox.baseVal
  const attr = (name: string) => {
    const v = svg.getAttribute(name)
    return v && !v.trim().endsWith('%') ? parseFloat(v) : NaN
  }
  let width = attr('width')
  let height = attr('height')
  if (vb && vb.width > 0 && vb.height > 0) {
    if (!(width > 0) && !(height > 0)) return { width: vb.width, height: vb.height }
    if (!(width > 0)) width = (height * vb.width) / vb.height
    if (!(height > 0)) height = (width * vb.height) / vb.width
  }
  return { width: width > 0 ? width : 512, height: height > 0 ? height : 512 }
}

export function parseSvgArtwork(text: string, grouping: SvgGrouping = 'shape'): SvgImport {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const source = doc.documentElement
  if (doc.querySelector('parsererror') || source.tagName.toLowerCase() !== 'svg') {
    throw new SvgImportError('Ce fichier SVG est illisible.')
  }
  sanitize(source)

  const host = document.createElement('div')
  // Caché par l'opacité (non héritée, et le parcours des opacités s'arrête à `host`) :
  // `visibility: hidden` serait héritée et ferait croire que toutes les formes sont masquées.
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;'
  const svg = document.importNode(source, true) as unknown as SVGSVGElement
  host.appendChild(svg)
  document.body.appendChild(host)
  try {
    const size = intrinsicSize(svg)
    svg.setAttribute('width', String(size.width))
    svg.setAttribute('height', String(size.height))
    const rootInv = svg.getScreenCTM()?.inverse()
    if (!rootInv) throw new SvgImportError('Impossible de mesurer ce SVG.')

    const groups = new Map<Element, ArtworkElement>()
    const elements: ArtworkElement[] = []
    let skipped = svg.querySelectorAll('text, image, use, foreignObject').length
    let index = 0

    for (const node of svg.querySelectorAll<SVGGeometryElement>(SHAPES)) {
      if (node.closest(IGNORED_CONTAINERS)) continue
      const cs = getComputedStyle(node)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      let opacity = 1
      for (let el: Element | null = node; el && el !== host; el = el.parentElement) opacity *= Number(getComputedStyle(el).opacity || 1)
      if (opacity <= 0.004) continue

      // Une ligne n'a pas de surface à remplir.
      const fill = node.tagName.toLowerCase() === 'line' ? null : paint(cs.fill, opacity * Number(cs.fillOpacity || 1), svg)
      const stroke = paint(cs.stroke, opacity * Number(cs.strokeOpacity || 1), svg)
      const ctm = node.getScreenCTM()
      const d = shapePath(node)
      if ((!fill && !stroke) || !ctm || !d) {
        skipped++
        continue
      }
      const m = toMatrix(rootInv.multiply(ctm))
      let segs
      try {
        segs = transformPath(parsePath(d), m)
      } catch {
        skipped++
        continue
      }
      const path: ArtworkPath = {
        d: serializePath(segs, 2),
        fill,
        stroke,
        strokeWidth: stroke ? Math.round(parseFloat(cs.strokeWidth || '1') * matrixScale(m) * 100) / 100 : 0,
        fillRule: cs.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
      }
      index++

      if (grouping === 'group') {
        // L'élément est le groupe de premier niveau qui contient la forme.
        let top: Element = node
        while (top.parentElement && top.parentNode !== svg) top = top.parentElement
        let g = groups.get(top)
        if (!g) {
          g = { name: top.id || (top === node ? `${SHAPE_NAMES[node.tagName.toLowerCase()] ?? 'Forme'} ${index}` : `Groupe ${groups.size + 1}`), paths: [] }
          groups.set(top, g)
          elements.push(g)
        }
        g.paths.push(path)
      } else {
        elements.push({ name: node.id || `${SHAPE_NAMES[node.tagName.toLowerCase()] ?? 'Forme'} ${index}`, paths: [path] })
      }
    }
    if (elements.length === 0) throw new SvgImportError('Aucune forme utilisable dans ce SVG.')
    return { artwork: { width: size.width, height: size.height, elements }, skipped }
  } finally {
    host.remove()
  }
}

/** Le fichier est-il un SVG ? (type MIME parfois absent quand on glisse un fichier) */
export function isSvgFile(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
}

/** Contenu texte d'un SVG stocké en URL data. */
export async function svgTextFromSrc(src: string): Promise<string> {
  const res = await fetch(src)
  return res.text()
}
