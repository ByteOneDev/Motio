import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useEditor } from '@/store/editor'
import { useView } from '@/store/view'
import { createVectorLayers } from '@/model/vector'
import type { VectorPath } from '@/model/schema'

/** Mêmes constantes que le canevas de Motio, pour convertir l'écran en coordonnées de page. */
const PADDING = 48
const MIN_ZOOM = 0.05

type P = { x: number; y: number }
/** Point d'ancrage ; `out` est la poignée de sortie (la poignée d'entrée lui est symétrique). */
type Anchor = { p: P; out: P | null }

export interface PenStyle {
  fill: string | null
  stroke: string | null
  strokeWidth: number
}

function anchorsToPath(anchors: Anchor[], closed: boolean): string {
  if (!anchors.length) return ''
  const f = (v: number) => Math.round(v * 100) / 100
  const handleIn = (a: Anchor): P => (a.out ? { x: 2 * a.p.x - a.out.x, y: 2 * a.p.y - a.out.y } : a.p)
  let d = `M${f(anchors[0].p.x)} ${f(anchors[0].p.y)}`
  const seg = (a: Anchor, b: Anchor) => {
    const c1 = a.out ?? a.p
    const c2 = handleIn(b)
    d += a.out || b.out ? `C${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(b.p.x)} ${f(b.p.y)}` : `L${f(b.p.x)} ${f(b.p.y)}`
  }
  for (let i = 1; i < anchors.length; i++) seg(anchors[i - 1], anchors[i])
  if (closed && anchors.length > 2) {
    seg(anchors[anchors.length - 1], anchors[0])
    d += 'Z'
  }
  return d
}

/** Tracé à main levée → courbe lissée (simplification, puis courbes passant par les milieux). */
export function freehandPath(points: P[], tolerance: number): string {
  if (points.length < 2) return ''
  const rdp = (pts: P[]): P[] => {
    if (pts.length < 3) return pts
    const a = pts[0]
    const b = pts[pts.length - 1]
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    let max = -1
    let idx = 0
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((b.x - a.x) * (a.y - pts[i].y) - (a.x - pts[i].x) * (b.y - a.y)) / len
      if (d > max) [max, idx] = [d, i]
    }
    return max <= tolerance ? [a, b] : [...rdp(pts.slice(0, idx + 1)).slice(0, -1), ...rdp(pts.slice(idx))]
  }
  const pts = rdp(points)
  const f = (v: number) => Math.round(v * 100) / 100
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`
  for (let i = 1; i < pts.length - 1; i++) {
    const m = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 }
    d += `Q${f(pts[i].x)} ${f(pts[i].y)} ${f(m.x)} ${f(m.y)}`
  }
  const last = pts[pts.length - 1]
  return `${d}L${f(last.x)} ${f(last.y)}`
}

/** Ajoute un tracé (coordonnées de page) comme élément vectoriel. */
function addPath(d: string, style: PenStyle, closed: boolean, name: string): void {
  const s = useEditor.getState()
  const p = s.project
  const path: Omit<VectorPath, 'length'> = closed
    ? { d, fill: style.fill, stroke: style.stroke, strokeWidth: style.stroke ? style.strokeWidth : 0, fillRule: 'nonzero' }
    : { d, fill: null, stroke: style.stroke ?? style.fill ?? '#000000', strokeWidth: style.strokeWidth, fillRule: 'nonzero' }
  const [layer] = createVectorLayers(p, { width: p.width, height: p.height, elements: [{ name, paths: [path] }] }, { box: { x: 0, y: 0, width: p.width, height: p.height }, start: 0, end: p.duration })
  if (layer) s.addLayer(layer)
}

/**
 * Plume : clic = point d'angle, cliquer-glisser = point courbe, clic sur le premier point = forme
 * fermée, Entrée ou double-clic = tracé ouvert, Échap = annuler.
 * Crayon : on dessine à main levée, le trait est lissé au relâchement.
 */
export function PenOverlay({ tool, style, onDone }: { tool: 'pen' | 'pencil'; style: PenStyle; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const project = useEditor((s) => s.project)
  const view = useView()
  const [anchors, setAnchors] = useState<Anchor[]>([])
  const [cursor, setCursor] = useState<P | null>(null)
  const [stroke, setStroke] = useState<P[] | null>(null)

  useLayoutEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fitZoom = size.w > 0 ? Math.max(MIN_ZOOM, Math.min((size.w - PADDING * 2) / project.width, (size.h - PADDING * 2) / project.height)) : 1
  const zoom = view.fit ? fitZoom : view.zoom
  const ox = size.w / 2 - (project.width / 2) * zoom + view.panX
  const oy = size.h / 2 - (project.height / 2) * zoom + view.panY
  const toPage = (e: { clientX: number; clientY: number }): P => {
    const r = box.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left - ox) / zoom, y: (e.clientY - r.top - oy) / zoom }
  }
  const toScreen = (p: P) => ({ x: ox + p.x * zoom, y: oy + p.y * zoom })

  const finish = (closed: boolean) => {
    if (anchors.length >= 2) addPath(anchorsToPath(anchors, closed), style, closed, closed ? 'Forme' : 'Tracé')
    setAnchors([])
    onDone()
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter') finish(false)
      else if (e.key === 'Escape') {
        setAnchors([])
        onDone()
      } else if (e.key === 'Backspace') setAnchors((a) => a.slice(0, -1))
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })

  const onDown = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const p = toPage(e)
    if (tool === 'pencil') {
      const pts = [p]
      setStroke(pts)
      const move = (ev: PointerEvent) => {
        pts.push(toPage(ev))
        setStroke([...pts])
      }
      const up = () => {
        el.removeEventListener('pointermove', move)
        el.removeEventListener('pointerup', up)
        setStroke(null)
        // Un tracé qui revient à son point de départ devient une forme fermée.
        const closed = pts.length > 8 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) * zoom < 12
        const d = freehandPath(pts, 1.2 / zoom)
        if (d) addPath(closed ? `${d}Z` : d, style, closed, closed ? 'Forme' : 'Trait')
      }
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
      return
    }
    // Plume : fermer en cliquant sur le premier point.
    if (anchors.length > 2) {
      const first = toScreen(anchors[0].p)
      const r = box.current!.getBoundingClientRect()
      if (Math.hypot(first.x - (e.clientX - r.left), first.y - (e.clientY - r.top)) < 10) return finish(true)
    }
    if (e.detail === 2) return finish(false)
    const index = anchors.length
    setAnchors((a) => [...a, { p, out: null }])
    const move = (ev: PointerEvent) => {
      const q = toPage(ev)
      if (Math.hypot(q.x - p.x, q.y - p.y) * zoom < 3) return
      setAnchors((a) => a.map((x, i) => (i === index ? { ...x, out: q } : x)))
    }
    const up = () => (el.removeEventListener('pointermove', move), el.removeEventListener('pointerup', up))
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  const preview = anchors.length ? anchorsToPath(cursor ? [...anchors, { p: cursor, out: null }] : anchors, false) : ''
  const color = style.stroke ?? style.fill ?? '#7c5cff'
  return (
    <div ref={box} className="absolute inset-0 z-10 cursor-crosshair" onPointerDown={onDown} onPointerMove={(e) => setCursor(toPage(e))} onPointerLeave={() => setCursor(null)}>
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        <g transform={`translate(${ox} ${oy}) scale(${zoom})`}>
          {preview && <path d={preview} fill="none" stroke={color} strokeWidth={Math.max(1.5, style.strokeWidth) / zoom} vectorEffect="non-scaling-stroke" />}
          {stroke && stroke.length > 1 && <polyline points={stroke.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={color} strokeWidth={style.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />}
        </g>
        {anchors.map((a, i) => {
          const s = toScreen(a.p)
          const o = a.out && toScreen(a.out)
          const inn = a.out && toScreen({ x: 2 * a.p.x - a.out.x, y: 2 * a.p.y - a.out.y })
          return (
            <g key={i}>
              {o && inn && <line x1={inn.x} y1={inn.y} x2={o.x} y2={o.y} stroke="#7c5cff" />}
              {o && <circle cx={o.x} cy={o.y} r={3} fill="#7c5cff" />}
              <rect x={s.x - 4} y={s.y - 4} width={8} height={8} fill={i === 0 && anchors.length > 2 ? '#ffd60a' : '#fff'} stroke="#7c5cff" />
            </g>
          )
        })}
      </svg>
      <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-md bg-black/75 px-3 py-1.5 text-[11px] text-white">
        {tool === 'pen' ? 'Clic : point · glisser : courbe · clic sur le 1er point : fermer · Entrée : terminer · Échap : annuler' : 'Dessinez à main levée · revenir au départ ferme la forme'}
      </div>
    </div>
  )
}
