import { canvasMeasure } from '@/engine/measure'
import { polygon } from '@/engine/render'
import { arrowHead } from '@/engine/geometry'
import { layoutText } from '@/engine/text'
import { exportPngFrame } from '@/export/exporter'
import { findIcon } from '@/model/icons'
import type { Layer, Project } from '@/model/schema'
import { canvasBytes } from '../files'
import { buildPdf } from '../pdf'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const n = (v: number) => String(Math.round(v * 100) / 100)

/** Couleur #rrggbbaa → couleur + opacité séparées (mieux comprises par les logiciels). */
function paint(attr: 'fill' | 'stroke', c: string | null | undefined): string {
  if (!c) return `${attr}="none"`
  if (c.length === 9) return `${attr}="${c.slice(0, 7)}" ${attr}-opacity="${n(parseInt(c.slice(7), 16) / 255)}"`
  return `${attr}="${c}"`
}

function layerSvg(layer: Layer, project: Project, defs: string[]): string {
  if (!layer.visible || layer.type === 'audio' || layer.type === 'subtitles' || layer.type === 'blur') return ''
  const t = layer.transform
  const w = t.width
  const h = t.height
  const g = (inner: string) => `<g transform="translate(${n(t.x)} ${n(t.y)}) rotate(${n(t.rotation)}) scale(${n(t.scale)})"${t.opacity < 1 ? ` opacity="${n(t.opacity)}"` : ''}>${inner}</g>`
  switch (layer.type) {
    case 'background': {
      const p = layer.props
      if (p.fill === 'solid') return `<rect width="${project.width}" height="${project.height}" ${paint('fill', p.color1)}/>`
      const id = `bg-${layer.id}`
      const a = (p.angle * Math.PI) / 180
      defs.push(
        p.fill === 'linear'
          ? `<linearGradient id="${id}" x1="${n(0.5 - Math.cos(a) / 2)}" y1="${n(0.5 - Math.sin(a) / 2)}" x2="${n(0.5 + Math.cos(a) / 2)}" y2="${n(0.5 + Math.sin(a) / 2)}"><stop offset="0" stop-color="${p.color1}"/><stop offset="1" stop-color="${p.color2}"/></linearGradient>`
          : `<radialGradient id="${id}"><stop offset="0" stop-color="${p.color1}"/><stop offset="1" stop-color="${p.color2}"/></radialGradient>`,
      )
      return `<rect width="${project.width}" height="${project.height}" fill="url(#${id})"/>`
    }
    case 'shape': {
      const p = layer.props
      const style = `${paint('fill', p.fill)} ${paint('stroke', p.stroke)} stroke-width="${n(p.strokeWidth)}"`
      if (p.kind === 'line' || p.kind === 'arrow') {
        const head = p.kind === 'arrow' ? arrowHead(p) : null
        const tip = w / 2
        const line = `<line x1="${n(-w / 2)}" y1="0" x2="${n(head ? tip - head.length * 0.8 : tip)}" y2="0" ${paint('stroke', p.stroke ?? '#ffffff')} stroke-width="${n(p.strokeWidth)}" stroke-linecap="round"/>`
        const arrow = head ? `<polygon points="${n(tip)},0 ${n(tip - head.length)},${n(-head.half)} ${n(tip - head.length)},${n(head.half)}" ${paint('fill', p.stroke ?? '#ffffff')}/>` : ''
        return g(line + arrow)
      }
      if (p.kind === 'ellipse') return g(`<ellipse rx="${n(w / 2)}" ry="${n(h / 2)}" ${style}/>`)
      if (p.kind === 'triangle' || p.kind === 'star' || p.kind === 'hexagon') return g(`<polygon points="${polygon(p.kind, w, h).map((q) => `${n(q.x)},${n(q.y)}`).join(' ')}" ${style}/>`)
      const r = Math.min(p.radius, w / 2, h / 2)
      return g(`<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" ${style}/>`)
    }
    case 'text': {
      const p = layer.props
      const layout = layoutText(p, w, canvasMeasure)
      const anchor = p.align === 'left' ? 'start' : p.align === 'right' ? 'end' : 'middle'
      const x = p.align === 'left' ? -layout.width / 2 : p.align === 'right' ? layout.width / 2 : 0
      const y0 = -layout.height / 2 + layout.lineHeight / 2
      const tspans = layout.lines.map((l, i) => `<tspan x="${n(x)}" y="${n(y0 + i * layout.lineHeight)}">${esc(l.text)}</tspan>`).join('')
      const pad = p.highlight?.padding ?? 0
      const bg = p.highlight ? `<rect x="${n(-layout.width / 2 - pad)}" y="${n(-layout.height / 2 - pad)}" width="${n(layout.width + pad * 2)}" height="${n(layout.height + pad * 2)}" rx="${n(p.highlight.radius)}" ${paint('fill', p.highlight.color)}/>` : ''
      const outline = p.outline ? ` ${paint('stroke', p.outline.color)} stroke-width="${n(p.outline.width)}" paint-order="stroke"` : ''
      return g(
        `${bg}<text font-family="${esc(p.fontFamily)}" font-size="${n(p.fontSize)}" font-weight="${p.fontWeight}"${p.italic ? ' font-style="italic"' : ''} letter-spacing="${n(p.letterSpacing)}" text-anchor="${anchor}" dominant-baseline="central" ${paint('fill', p.color)}${outline}>${tspans}</text>`,
      )
    }
    case 'icon': {
      const icon = findIcon(layer.props.icon)
      if (!icon) return ''
      const parts = icon.node.map(([tag, a]) => `<${tag} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${esc(String(v))}"`).join(' ')}/>`).join('')
      return g(`<g transform="translate(${n(-w / 2)} ${n(-h / 2)}) scale(${n(w / 24)} ${n(h / 24)})" fill="none" stroke="${layer.props.color}" stroke-width="${n(layer.props.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round">${parts}</g>`)
    }
    case 'media': {
      const asset = project.assets.find((a) => a.id === layer.props.assetId)
      if (!asset || asset.kind !== 'image') return ''
      const ratio = layer.props.fit === 'fill' ? 'none' : layer.props.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'
      const id = `clip-${layer.id}`
      defs.push(`<clipPath id="${id}"><rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(Math.min(layer.props.radius, w / 2, h / 2))}"/></clipPath>`)
      return g(`<image href="${esc(asset.src)}" x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="${ratio}" clip-path="url(#${id})"/>`)
    }
    case 'vector': {
      const p = layer.props
      const vb = p.viewBox
      const paths = p.paths
        .map((q) => `<path d="${q.d}" ${paint('fill', q.fill && (p.tint ?? q.fill))} ${paint('stroke', q.stroke && (p.tint ?? q.stroke))} stroke-width="${n(q.strokeWidth)}" fill-rule="${q.fillRule}" stroke-linejoin="round" stroke-linecap="round"/>`)
        .join('')
      return g(`<svg x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" viewBox="${n(vb.x)} ${n(vb.y)} ${n(vb.width)} ${n(vb.height)}" preserveAspectRatio="none" overflow="visible">${paths}</svg>`)
    }
  }
}

/**
 * Page → SVG vectoriel. Les polices ne sont pas intégrées : sur un autre ordinateur, le texte
 * s'affiche avec une police proche (vectorisez-le d'abord si le rendu doit être exact).
 */
export function pageToSvg(project: Project, transparent: boolean): string {
  const defs: string[] = []
  const body = project.layers.map((l) => layerSvg(l, project, defs)).join('\n')
  const bg = transparent ? '' : `<rect width="${project.width}" height="${project.height}" fill="${project.background}"/>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${project.width}" height="${project.height}" viewBox="0 0 ${project.width} ${project.height}">
<defs>${defs.join('')}</defs>
${bg}
${body}
</svg>
`
}

/** PNG de la page, à `scale` (1 = taille du document). */
export function pagePng(project: Project, scale: number, transparent: boolean): Promise<ArrayBuffer> {
  return exportPngFrame(project, 0, { scale, transparent })
}

async function toCanvas(png: ArrayBuffer, background: string | null): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(new Blob([png], { type: 'image/png' }))
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const ctx = c.getContext('2d')!
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, c.width, c.height)
  }
  ctx.drawImage(img, 0, 0)
  return c
}

export async function pageRaster(project: Project, scale: number, format: 'jpg' | 'webp'): Promise<ArrayBuffer> {
  return canvasBytes(await toCanvas(await pagePng(project, scale, false), '#ffffff'), format, 0.92)
}

/** Toutes les pages dans un PDF, à la résolution d'impression choisie. */
export async function pagesPdf(pages: Project[], dpi: number, onProgress?: (i: number) => void): Promise<Uint8Array> {
  const out = []
  for (const [i, p] of pages.entries()) {
    onProgress?.(i)
    const c = await toCanvas(await pagePng(p, dpi / 96, false), '#ffffff')
    out.push({ width: p.width * 0.75, height: p.height * 0.75, jpeg: new Uint8Array(await canvasBytes(c, 'jpg', 0.92)), pixelWidth: c.width, pixelHeight: c.height })
  }
  return buildPdf(out)
}
