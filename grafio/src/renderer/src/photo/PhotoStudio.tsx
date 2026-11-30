import { Brush, Crop, Eraser, FlipHorizontal2, FlipVertical2, Hand, ImagePlus, PaintBucket, Pipette, RotateCcw, RotateCw } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { canvasBytes, pickImage, saveExport } from '../files'
import { fillMask, getPixel, hexToRgba, paintMask, rgbaToHex } from '../raster'
import { cropPhoto, exportCanvas, FILTERS, flipPhoto, mergedPixels, NEUTRAL, openPhoto, renderPhoto, rotatePhoto, usePhoto, type Adjust, type PhotoTool } from './photoStore'

const TOOLS: { id: PhotoTool; label: string; key: string; icon: ReactNode }[] = [
  { id: 'hand', label: 'Main (déplacer la vue)', key: 'H', icon: <Hand size={17} /> },
  { id: 'brush', label: 'Pinceau', key: 'B', icon: <Brush size={17} /> },
  { id: 'eraser', label: 'Gomme (rend transparent)', key: 'E', icon: <Eraser size={17} /> },
  { id: 'fill', label: 'Pot de peinture', key: 'G', icon: <PaintBucket size={17} /> },
  { id: 'picker', label: 'Pipette', key: 'I', icon: <Pipette size={17} /> },
  { id: 'crop', label: 'Recadrer', key: 'C', icon: <Crop size={17} /> },
]

const RATIOS: { label: string; value: number | null }[] = [
  { label: 'Libre', value: null },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:2', value: 3 / 2 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
]

type Rect = { x: number; y: number; w: number; h: number }

export function PhotoStudio() {
  const s = usePhoto()
  const [crop, setCrop] = useState<Rect | null>(null)
  const [ratio, setRatio] = useState<number | null>(null)
  useEffect(() => {
    if (s.tool !== 'crop') setCrop(null)
  }, [s.tool])

  if (!s.base) return <EmptyPhoto />
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[52px_1fr_280px] grid-rows-[40px_1fr]">
      <div className="col-span-3 flex items-center gap-3 border-b border-ui-line bg-ui-panel px-3 text-[12px]">
        <span className="font-medium text-ui-text">{TOOLS.find((t) => t.id === s.tool)?.label}</span>
        {(s.tool === 'brush' || s.tool === 'eraser') && (
          <>
            <Opt label="Taille" value={s.size} min={1} max={300} format={(v) => `${v} px`} onChange={(v) => s.set({ size: v })} />
            <Opt label="Dureté" value={s.hardness * 100} min={0} max={100} format={(v) => `${Math.round(v)} %`} onChange={(v) => s.set({ hardness: v / 100 })} />
            <Opt label="Opacité" value={s.opacity * 100} min={1} max={100} format={(v) => `${Math.round(v)} %`} onChange={(v) => s.set({ opacity: v / 100 })} />
          </>
        )}
        {s.tool === 'fill' && <Opt label="Tolérance" value={s.tolerance * 100} min={0} max={100} format={(v) => `${Math.round(v)} %`} onChange={(v) => s.set({ tolerance: v / 100 })} />}
        {(s.tool === 'brush' || s.tool === 'fill') && (
          <label className="relative h-6 w-6 cursor-pointer rounded border border-ui-line" style={{ background: s.color }} title="Couleur">
            <input type="color" value={s.color} onChange={(e) => s.set({ color: e.target.value })} className="absolute inset-0 opacity-0" />
          </label>
        )}
        {s.tool === 'crop' && (
          <>
            <div className="flex rounded bg-ui-raised p-0.5">
              {RATIOS.map((r) => (
                <button key={r.label} type="button" onClick={() => setRatio(r.value)} className={`rounded px-2 py-0.5 ${ratio === r.value ? 'bg-ui-hover text-ui-text' : 'text-ui-muted'}`}>
                  {r.label}
                </button>
              ))}
            </div>
            <span className="text-ui-faint">Tracez la zone à garder</span>
            {crop && (
              <>
                <button type="button" onClick={() => (cropPhoto(crop), setCrop(null))} className="h-7 rounded bg-accent px-3 font-medium text-white">
                  Recadrer
                </button>
                <button type="button" onClick={() => setCrop(null)} className="h-7 rounded bg-ui-raised px-2 text-ui-text">
                  Annuler
                </button>
              </>
            )}
          </>
        )}
        <div className="flex-1" />
        <span className="text-ui-faint">
          {s.base.width} × {s.base.height} px
        </span>
      </div>
      <nav className="flex flex-col items-center gap-1 border-r border-ui-line bg-ui-panel py-2">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" title={`${t.label} (${t.key})`} onClick={() => s.set({ tool: t.id })} className={`flex h-9 w-9 items-center justify-center rounded-md ${s.tool === t.id ? 'bg-accent text-white' : 'text-ui-muted hover:bg-ui-hover hover:text-ui-text'}`}>
            {t.icon}
          </button>
        ))}
      </nav>
      <PhotoCanvas crop={crop} setCrop={setCrop} ratio={ratio} />
      <aside className="flex min-h-0 flex-col overflow-y-auto border-l border-ui-line bg-ui-panel">
        <AdjustPanel />
        <ImagePanel />
      </aside>
    </div>
  )
}

function EmptyPhoto() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <ImagePlus size={36} className="text-ui-faint" />
      <span className="text-[15px] text-ui-text">Ouvrez une photo à retoucher</span>
      <span className="max-w-sm text-[12px] text-ui-faint">Lumière, couleurs, filtres, recadrage, pinceau et gomme. Vos pixels d’origine ne sont modifiés qu’à l’export.</span>
      <button
        type="button"
        onClick={async () => {
          const f = await pickImage('image/png,image/jpeg,image/webp,image/gif')
          if (f) await openPhoto(f.src, f.name)
        }}
        className="mt-2 h-9 rounded-lg bg-accent px-4 text-[13px] font-medium text-white hover:brightness-110"
      >
        Ouvrir une photo…
      </button>
    </div>
  )
}

function Opt({ label, value, min, max, format, onChange }: { label: string; value: number; min: number; max: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-ui-muted">
      {label}
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-24 accent-[var(--color-accent)]" />
      <span className="w-11 tabular-nums text-ui-text">{format(value)}</span>
    </label>
  )
}

function PhotoCanvas({ crop, setCrop, ratio }: { crop: Rect | null; setCrop: (r: Rect | null) => void; ratio: number | null }) {
  const s = usePhoto()
  const box = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ zoom: 0, x: 0, y: 0 })
  const space = useRef(false)
  const base = s.base!

  useLayoutEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const fitZoom = size.w ? Math.min((size.w - 40) / base.width, (size.h - 40) / base.height) : 1
  const zoom = view.zoom || fitZoom
  const ox = size.w / 2 - (base.width * zoom) / 2 + view.x
  const oy = size.h / 2 - (base.height * zoom) / 2 + view.y
  useEffect(() => setView({ zoom: 0, x: 0, y: 0 }), [base.width, base.height])

  useLayoutEffect(() => {
    const c = cv.current
    if (!c || !size.w) return
    const dpr = window.devicePixelRatio || 1
    c.width = size.w * dpr
    c.height = size.h * dpr
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    ctx.fillStyle = ctx.createPattern(checker(), 'repeat')!
    ctx.fillRect(ox, oy, base.width * zoom, base.height * zoom)
    renderPhoto(ctx, ox, oy, base.width * zoom, base.height * zoom)
    if (crop) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.beginPath()
      ctx.rect(ox, oy, base.width * zoom, base.height * zoom)
      ctx.rect(ox + crop.x * zoom, oy + crop.y * zoom, crop.w * zoom, crop.h * zoom)
      ctx.fill('evenodd')
      ctx.strokeStyle = '#fff'
      ctx.strokeRect(ox + crop.x * zoom + 0.5, oy + crop.y * zoom + 0.5, crop.w * zoom, crop.h * zoom)
      // Tiers.
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'
      ctx.beginPath()
      for (let i = 1; i < 3; i++) {
        ctx.moveTo(ox + (crop.x + (crop.w * i) / 3) * zoom, oy + crop.y * zoom)
        ctx.lineTo(ox + (crop.x + (crop.w * i) / 3) * zoom, oy + (crop.y + crop.h) * zoom)
        ctx.moveTo(ox + crop.x * zoom, oy + (crop.y + (crop.h * i) / 3) * zoom)
        ctx.lineTo(ox + (crop.x + crop.w) * zoom, oy + (crop.y + (crop.h * i) / 3) * zoom)
      }
      ctx.stroke()
    }
  }, [size, zoom, ox, oy, s.version, s.base, s.paint, s.adjust, crop])

  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      setView((v) => {
        const z0 = v.zoom || fitZoom
        const z = Math.min(16, Math.max(0.05, z0 * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
        const cx = e.clientX - r.left - r.width / 2
        const cy = e.clientY - r.top - r.height / 2
        return { zoom: z, x: cx - (cx - v.x) * (z / z0), y: cy - (cy - v.y) * (z / z0) }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [fitZoom])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.code === 'Space') return e.preventDefault(), void (space.current = true)
      const mod = e.metaKey || e.ctrlKey
      const st = usePhoto.getState()
      if (mod && e.key.toLowerCase() === 'z') return e.preventDefault(), e.shiftKey ? st.redo() : st.undo()
      if (mod) return
      const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase())
      if (t) st.set({ tool: t.id })
      else if (e.key === '[') st.set({ size: Math.max(1, Math.round(st.size / 1.2)) })
      else if (e.key === ']') st.set({ size: Math.min(300, Math.round(st.size * 1.2) + 1) })
      else if (e.key === '0') setView({ zoom: 0, x: 0, y: 0 })
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && (space.current = false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => (window.removeEventListener('keydown', down), window.removeEventListener('keyup', up))
  }, [])

  const toImage = (e: { clientX: number; clientY: number }) => {
    const r = cv.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left - ox) / zoom, y: (e.clientY - r.top - oy) / zoom }
  }

  /** Touche de pinceau douce : dégradé radial (dureté) ; la gomme rend transparent. */
  const dab = (p: { x: number; y: number }, erase: boolean) => {
    const st = usePhoto.getState()
    const r = st.size / 2
    const targets = erase ? [st.base!, st.paint!] : [st.paint!]
    for (const t of targets) {
      const ctx = t.getContext('2d')!
      ctx.save()
      ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
      const [cr, cg, cb] = hexToRgba(st.color)
      const g = ctx.createRadialGradient(p.x, p.y, r * st.hardness * 0.98, p.x, p.y, r)
      const a = st.opacity * (erase ? 1 : 1)
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`)
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  const onDown = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const st = usePhoto.getState()
    const listen = (move: (ev: PointerEvent) => void, end?: () => void) => {
      const up = () => (el.removeEventListener('pointermove', move), el.removeEventListener('pointerup', up), end?.())
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
    }
    if (st.tool === 'hand' || space.current || e.button === 1) {
      const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, z: zoom }
      return listen((ev) => setView({ zoom: start.z, x: start.vx + ev.clientX - start.x, y: start.vy + ev.clientY - start.y }))
    }
    const p0 = toImage(e)
    if (st.tool === 'picker' || st.tool === 'fill') {
      const img = mergedPixels()
      const x = Math.floor(p0.x)
      const y = Math.floor(p0.y)
      if (!img || x < 0 || y < 0 || x >= img.width || y >= img.height) return
      const px = { width: img.width, height: img.height, data: img.data }
      if (st.tool === 'picker') return st.set({ color: rgbaToHex(getPixel(px, x, y)).slice(0, 7), tool: 'brush' })
      st.checkpoint()
      const mask = fillMask(px, x, y, st.tolerance, true)
      const ctx = st.paint!.getContext('2d')!
      const paint = ctx.getImageData(0, 0, img.width, img.height)
      const c = hexToRgba(st.color)
      paintMask({ width: img.width, height: img.height, data: paint.data }, mask, [c[0], c[1], c[2], Math.round(255 * st.opacity)])
      ctx.putImageData(paint, 0, 0)
      return st.touch()
    }
    if (st.tool === 'crop') {
      const clampP = (p: { x: number; y: number }) => ({ x: Math.min(base.width, Math.max(0, p.x)), y: Math.min(base.height, Math.max(0, p.y)) })
      const a = clampP(p0)
      return listen((ev) => {
        const b = clampP(toImage(ev))
        let w = Math.abs(b.x - a.x)
        let h = Math.abs(b.y - a.y)
        if (ratio) {
          if (w / ratio > h) h = w / ratio
          else w = h * ratio
        }
        setCrop({ x: b.x < a.x ? a.x - w : a.x, y: b.y < a.y ? a.y - h : a.y, w, h })
      })
    }
    // Pinceau et gomme : touches rapprochées le long du geste.
    st.checkpoint()
    const erase = st.tool === 'eraser'
    let last = p0
    dab(p0, erase)
    st.touch()
    listen((ev) => {
      const p = toImage(ev)
      const d = Math.hypot(p.x - last.x, p.y - last.y)
      const step = Math.max(1, st.size / 6)
      for (let t = step; t <= d; t += step) dab({ x: last.x + ((p.x - last.x) * t) / d, y: last.y + ((p.y - last.y) * t) / d }, erase)
      if (d >= step) last = p
      usePhoto.getState().touch()
    })
  }

  return (
    <div ref={box} className="relative min-h-0 min-w-0 overflow-hidden bg-[#121318]">
      <canvas ref={cv} className="absolute inset-0 h-full w-full" style={{ cursor: s.tool === 'hand' ? 'grab' : 'crosshair' }} onPointerDown={onDown} />
      <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-ui-muted">{Math.round(zoom * 100)} % · molette : zoom · 0 : ajuster</span>
    </div>
  )
}

let checkerCanvas: HTMLCanvasElement | null = null
function checker(): HTMLCanvasElement {
  if (checkerCanvas) return checkerCanvas
  const c = (checkerCanvas = document.createElement('canvas'))
  c.width = c.height = 16
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#2a2e38'
  ctx.fillRect(0, 0, 16, 16)
  ctx.fillStyle = '#1f222b'
  ctx.fillRect(0, 0, 8, 8)
  ctx.fillRect(8, 8, 8, 8)
  return c
}

const SLIDERS: { key: keyof Adjust; label: string; min: number; max: number; scale: number; unit: string }[] = [
  { key: 'exposure', label: 'Luminosité', min: -100, max: 100, scale: 100, unit: '' },
  { key: 'contrast', label: 'Contraste', min: -100, max: 100, scale: 100, unit: '' },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100, scale: 100, unit: '' },
  { key: 'temperature', label: 'Température', min: -100, max: 100, scale: 100, unit: '' },
  { key: 'hue', label: 'Teinte', min: -180, max: 180, scale: 1, unit: '°' },
  { key: 'vignette', label: 'Vignetage', min: 0, max: 100, scale: 100, unit: '' },
  { key: 'blur', label: 'Flou', min: 0, max: 30, scale: 1, unit: ' px' },
]

let pending: { key: string; timer: ReturnType<typeof setTimeout> } | null = null
/** Un seul état d'annulation par glisser de curseur. */
function adjustLive(key: string, patch: Partial<Adjust>) {
  const st = usePhoto.getState()
  if (pending?.key !== key) st.checkpoint()
  else clearTimeout(pending.timer)
  pending = { key, timer: setTimeout(() => (pending = null), 600) }
  st.setAdjust(patch)
}

function AdjustPanel() {
  const adjust = usePhoto((s) => s.adjust)
  return (
    <section className="flex flex-col gap-2.5 border-b border-ui-line p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Réglages</h3>
        <button type="button" onClick={() => (usePhoto.getState().checkpoint(), usePhoto.getState().setAdjust(NEUTRAL))} className="text-[11px] text-ui-muted hover:text-ui-text">
          Réinitialiser
        </button>
      </div>
      {SLIDERS.map((sl) => (
        <label key={sl.key} className="flex items-center gap-2 text-[11px] text-ui-muted" onDoubleClick={() => adjustLive(sl.key, { [sl.key]: 0 })} title="Double-clic : remettre à zéro">
          <span className="w-20 shrink-0">{sl.label}</span>
          <input type="range" min={sl.min} max={sl.max} value={adjust[sl.key] * sl.scale} onChange={(e) => adjustLive(sl.key, { [sl.key]: Number(e.target.value) / sl.scale })} className="min-w-0 flex-1 accent-[var(--color-accent)]" />
          <span className="w-10 text-right tabular-nums text-ui-text">
            {Math.round(adjust[sl.key] * sl.scale)}
            {sl.unit}
          </span>
        </label>
      ))}
      <h3 className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Filtres</h3>
      <div className="grid grid-cols-2 gap-1">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" onClick={() => (usePhoto.getState().checkpoint(), usePhoto.getState().setAdjust({ ...NEUTRAL, ...f.adjust }))} className="h-8 rounded-md bg-ui-raised text-[12px] text-ui-text hover:bg-ui-hover">
            {f.label}
          </button>
        ))}
      </div>
    </section>
  )
}

function ImagePanel() {
  const name = usePhoto((s) => s.name)
  const [format, setFormat] = useState<'png' | 'jpg' | 'webp'>('jpg')
  const [quality, setQuality] = useState(90)
  const exportImage = async () => {
    const c = exportCanvas()
    if (c) await saveExport(name, format, await canvasBytes(c, format, quality / 100))
  }
  const btn = 'flex h-8 flex-1 items-center justify-center rounded-md bg-ui-raised text-ui-text hover:bg-ui-hover'
  return (
    <section className="flex flex-col gap-2.5 p-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Image</h3>
      <div className="flex gap-1">
        <button type="button" title="Rotation à gauche" onClick={() => rotatePhoto(-1)} className={btn}>
          <RotateCcw size={14} />
        </button>
        <button type="button" title="Rotation à droite" onClick={() => rotatePhoto(1)} className={btn}>
          <RotateCw size={14} />
        </button>
        <button type="button" title="Miroir horizontal" onClick={() => flipPhoto('h')} className={btn}>
          <FlipHorizontal2 size={14} />
        </button>
        <button type="button" title="Miroir vertical" onClick={() => flipPhoto('v')} className={btn}>
          <FlipVertical2 size={14} />
        </button>
      </div>
      <button
        type="button"
        onClick={async () => {
          const f = await pickImage('image/png,image/jpeg,image/webp,image/gif')
          if (f && (!usePhoto.getState().dirty || window.confirm('Remplacer la photo en cours ?'))) await openPhoto(f.src, f.name)
        }}
        className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-ui-raised text-[12px] text-ui-text hover:bg-ui-hover"
      >
        <ImagePlus size={13} /> Ouvrir une autre photo…
      </button>
      <div className="mt-2 flex items-center gap-1.5 text-[12px]">
        <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className="h-8 rounded bg-ui-raised px-1.5 text-ui-text outline-none">
          <option value="jpg">JPEG</option>
          <option value="png">PNG (transparence)</option>
          <option value="webp">WebP</option>
        </select>
        {format !== 'png' && (
          <label className="flex flex-1 items-center gap-1 text-[11px] text-ui-muted" title="Qualité">
            <input type="range" min={40} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="min-w-0 flex-1 accent-[var(--color-accent)]" />
            {quality}
          </label>
        )}
      </div>
      <button type="button" onClick={exportImage} className="h-9 rounded-md bg-accent text-[12px] font-medium text-white hover:brightness-110">
        Exporter l’image
      </button>
    </section>
  )
}
