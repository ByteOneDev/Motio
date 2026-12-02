import { ArrowDown, ArrowLeftRight, ArrowUp, Circle, Eraser, Eye, EyeOff, FlipHorizontal2, FlipVertical2, Grid3x3, Layers, Merge, Minus, Move, PaintBucket, Pencil, Pipette, Plus, Square, Trash2, Upload } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { canvasBytes, pickImage, saveExport } from '../files'
import { ellipsePoints, fillMask, getPixel, hexToRgba, linePoints, mirrorPoints, paintMask, pixelsToSvg, rectPoints, rgbaToHex, setPixel, type RGBA } from '../raster'
import { SPRITES, spriteRgba } from './sprites'
import { addLayer, blankLayer, currentLayer, flatten, importImageToLayer, layerPixels, mergeDown, moveLayer, PALETTES, removeLayer, resizeCanvas, updateLayer, usePixel, type PixelTool } from './pixelStore'

const TOOLS: { id: PixelTool; label: string; key: string; icon: ReactNode }[] = [
  { id: 'pencil', label: 'Crayon', key: 'B', icon: <Pencil size={17} /> },
  { id: 'eraser', label: 'Gomme', key: 'E', icon: <Eraser size={17} /> },
  { id: 'fill', label: 'Pot de peinture', key: 'G', icon: <PaintBucket size={17} /> },
  { id: 'picker', label: 'Pipette (ou Alt + clic)', key: 'I', icon: <Pipette size={17} /> },
  { id: 'line', label: 'Ligne', key: 'L', icon: <Minus size={17} className="-rotate-45" /> },
  { id: 'rect', label: 'Rectangle', key: 'U', icon: <Square size={17} /> },
  { id: 'ellipse', label: 'Ellipse', key: 'O', icon: <Circle size={17} /> },
  { id: 'move', label: 'Déplacer le calque', key: 'M', icon: <Move size={17} /> },
]

type Pt = [number, number]

export function PixelStudio() {
  const s = usePixel()
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[52px_1fr_264px] grid-rows-[40px_1fr]">
      <div className="col-span-3 flex items-center gap-3 border-b border-ui-line bg-ui-panel px-3 text-[12px]">
        <ToolOptions />
      </div>
      <nav className="flex flex-col items-center gap-1 border-r border-ui-line bg-ui-panel py-2">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            title={`${t.label} (${t.key})`}
            onClick={() => s.set({ tool: t.id })}
            className={`flex h-9 w-9 items-center justify-center rounded-md ${s.tool === t.id ? 'bg-accent text-white' : 'text-ui-muted hover:bg-ui-hover hover:text-ui-text'}`}
          >
            {t.icon}
          </button>
        ))}
      </nav>
      <PixelCanvas />
      <aside className="flex min-h-0 flex-col overflow-y-auto border-l border-ui-line bg-ui-panel">
        <ColorsPanel />
        <LayersPanel />
        <SpritesPanel />
        <ImagePanel />
      </aside>
    </div>
  )
}

function ToolOptions() {
  const s = usePixel()
  const toggle = (on: boolean, label: string, icon: ReactNode, onClick: () => void, title: string) => (
    <button type="button" title={title} onClick={onClick} className={`flex h-7 items-center gap-1.5 rounded px-2 ${on ? 'bg-accent-soft text-ui-text ring-1 ring-accent/50' : 'text-ui-muted hover:bg-ui-hover hover:text-ui-text'}`}>
      {icon}
      {label}
    </button>
  )
  return (
    <>
      <span className="font-medium text-ui-text">{TOOLS.find((t) => t.id === s.tool)?.label}</span>
      {(s.tool === 'pencil' || s.tool === 'eraser') && (
        <label className="flex items-center gap-2 text-ui-muted">
          Taille
          <input type="range" min={1} max={8} value={s.size} onChange={(e) => s.set({ size: Number(e.target.value) })} className="w-24 accent-[var(--color-accent)]" />
          <span className="w-8 tabular-nums text-ui-text">{s.size} px</span>
        </label>
      )}
      {(s.tool === 'rect' || s.tool === 'ellipse') && toggle(s.filled, s.filled ? 'Plein' : 'Contour', s.tool === 'rect' ? <Square size={13} fill={s.filled ? 'currentColor' : 'none'} /> : <Circle size={13} fill={s.filled ? 'currentColor' : 'none'} />, () => s.set({ filled: !s.filled }), 'Forme pleine ou contour')}
      {s.tool === 'fill' && toggle(s.global, s.global ? 'Toute la couleur' : 'Zone reliée', <PaintBucket size={13} />, () => s.set({ global: !s.global }), 'Remplir la zone reliée, ou tous les pixels de cette couleur')}
      <div className="h-4 w-px bg-ui-line" />
      {toggle(s.mirrorX, 'Miroir ↔', <FlipHorizontal2 size={13} />, () => s.set({ mirrorX: !s.mirrorX }), 'Symétrie horizontale : dessine aussi de l’autre côté')}
      {toggle(s.mirrorY, 'Miroir ↕', <FlipVertical2 size={13} />, () => s.set({ mirrorY: !s.mirrorY }), 'Symétrie verticale')}
      {toggle(s.grid, 'Grille', <Grid3x3 size={13} />, () => s.set({ grid: !s.grid }), 'Afficher la grille des pixels')}
      <div className="flex-1" />
      <span className="text-ui-faint">
        {s.width} × {s.height} px · molette : zoom · Espace + glisser : déplacer la vue
      </span>
    </>
  )
}

/** Toile : zoom à la molette, déplacement avec Espace ou le bouton du milieu. */
function PixelCanvas() {
  const s = usePixel()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState({ zoom: 12, x: 0, y: 0 })
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [preview, setPreview] = useState<Pt[] | null>(null)
  const [hover, setHover] = useState<Pt | null>(null)
  const space = useRef(false)
  const flat = useRef<HTMLCanvasElement | null>(null)

  // Ajuste la vue à la fenêtre quand la taille du dessin change.
  const fit = () => {
    const el = box.current
    if (!el) return
    const zoom = Math.max(1, Math.floor(Math.min((el.clientWidth - 60) / s.width, (el.clientHeight - 60) / s.height)))
    setView({ zoom, x: 0, y: 0 })
  }
  useLayoutEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(fit, [s.width, s.height, size.w > 0])

  const ox = Math.round(size.w / 2 - (s.width * view.zoom) / 2 + view.x)
  const oy = Math.round(size.h / 2 - (s.height * view.zoom) / 2 + view.y)

  // Image fusionnée, recalculée quand les pixels changent.
  useEffect(() => {
    const c = (flat.current ??= document.createElement('canvas'))
    c.width = s.width
    c.height = s.height
    c.getContext('2d')!.putImageData(new ImageData(flatten().data as Uint8ClampedArray<ArrayBuffer>, s.width, s.height), 0, 0)
  }, [s.version, s.layers, s.width, s.height])

  useLayoutEffect(() => {
    const c = canvas.current
    if (!c || !size.w) return
    const dpr = window.devicePixelRatio || 1
    c.width = size.w * dpr
    c.height = size.h * dpr
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    const W = s.width * view.zoom
    const H = s.height * view.zoom
    // Damier de transparence.
    const cell = Math.max(4, Math.min(16, view.zoom))
    ctx.save()
    ctx.beginPath()
    ctx.rect(ox, oy, W, H)
    ctx.clip()
    for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) {
      ctx.fillStyle = ((x + y) / cell) % 2 ? '#2a2e38' : '#1f222b'
      ctx.fillRect(ox + x, oy + y, cell, cell)
    }
    ctx.imageSmoothingEnabled = false
    if (flat.current) ctx.drawImage(flat.current, ox, oy, W, H)
    if (preview) {
      ctx.fillStyle = s.tool === 'eraser' ? 'rgba(255,255,255,0.35)' : s.color
      for (const [x, y] of preview) ctx.fillRect(ox + x * view.zoom, oy + y * view.zoom, view.zoom, view.zoom)
    }
    if (s.grid && view.zoom >= 6) {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let x = 0; x <= s.width; x++) (ctx.moveTo(ox + x * view.zoom + 0.5, oy), ctx.lineTo(ox + x * view.zoom + 0.5, oy + H))
      for (let y = 0; y <= s.height; y++) (ctx.moveTo(ox, oy + y * view.zoom + 0.5), ctx.lineTo(ox + W, oy + y * view.zoom + 0.5))
      ctx.stroke()
      // Repères tous les 8 pixels, et l'axe de symétrie.
      ctx.strokeStyle = 'rgba(255,255,255,0.16)'
      ctx.beginPath()
      for (let x = 8; x < s.width; x += 8) (ctx.moveTo(ox + x * view.zoom + 0.5, oy), ctx.lineTo(ox + x * view.zoom + 0.5, oy + H))
      for (let y = 8; y < s.height; y += 8) (ctx.moveTo(ox, oy + y * view.zoom + 0.5), ctx.lineTo(ox + W, oy + y * view.zoom + 0.5))
      ctx.stroke()
    }
    if (s.mirrorX || s.mirrorY) {
      ctx.strokeStyle = 'rgba(124,92,255,0.8)'
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      if (s.mirrorX) (ctx.moveTo(ox + W / 2, oy), ctx.lineTo(ox + W / 2, oy + H))
      if (s.mirrorY) (ctx.moveTo(ox, oy + H / 2), ctx.lineTo(ox + W, oy + H / 2))
      ctx.stroke()
      ctx.setLineDash([])
    }
    if (hover && !preview) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'
      const half = Math.floor((s.size - 1) / 2)
      const n = s.tool === 'pencil' || s.tool === 'eraser' ? s.size : 1
      ctx.strokeRect(ox + (hover[0] - (n > 1 ? half : 0)) * view.zoom + 0.5, oy + (hover[1] - (n > 1 ? half : 0)) * view.zoom + 0.5, n * view.zoom - 1, n * view.zoom - 1)
    }
    ctx.restore()
    ctx.strokeStyle = '#3a3f4b'
    ctx.strokeRect(ox - 0.5, oy - 0.5, W + 1, H + 1)
  }, [size, view, s.version, s.grid, s.mirrorX, s.mirrorY, preview, hover, s.color, s.tool, s.size, s.width, s.height])

  // Raccourcis du studio.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const st = usePixel.getState()
      if (e.code === 'Space') {
        space.current = true
        e.preventDefault()
        return
      }
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') return e.preventDefault(), e.shiftKey ? st.redo() : st.undo()
      if (mod) return
      const tool = TOOLS.find((t) => t.key.toLowerCase() === k)
      if (tool) st.set({ tool: tool.id })
      else if (k === 'x') st.set({ color: st.secondary, secondary: st.color })
      else if (k === '[') st.set({ size: Math.max(1, st.size - 1) })
      else if (k === ']') st.set({ size: Math.min(8, st.size + 1) })
      else if (k === '0') fit()
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && (space.current = false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [s.width, s.height])

  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      setView((v) => {
        const zoom = Math.min(64, Math.max(1, Math.round(v.zoom * (e.deltaY < 0 ? 1.25 : 0.8)) || 1))
        const k = zoom / v.zoom
        // Zoom autour du curseur.
        const cx = e.clientX - r.left - r.width / 2
        const cy = e.clientY - r.top - r.height / 2
        return { zoom, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const toPixel = (e: { clientX: number; clientY: number }): Pt => {
    const r = canvas.current!.getBoundingClientRect()
    return [Math.floor((e.clientX - r.left - ox) / view.zoom), Math.floor((e.clientY - r.top - oy) / view.zoom)]
  }

  const brush = (pts: Pt[]): Pt[] => {
    const st = usePixel.getState()
    const n = st.tool === 'pencil' || st.tool === 'eraser' ? st.size : 1
    const half = Math.floor((n - 1) / 2)
    const out: Pt[] = []
    for (const [x, y] of pts) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) out.push([x - half + dx, y - half + dy])
    return mirrorPoints(out, st.width, st.height, st.mirrorX, st.mirrorY)
  }

  const plot = (pts: Pt[], color: RGBA) => {
    const layer = currentLayer()
    if (!layer) return
    const img = layerPixels(layer)
    for (const [x, y] of pts) setPixel(img, x, y, color)
    usePixel.getState().touch()
  }

  const onDown = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const st = usePixel.getState()
    // Déplacer la vue.
    if (space.current || e.button === 1) {
      const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }
      const move = (ev: PointerEvent) => setView((v) => ({ ...v, x: start.vx + ev.clientX - start.x, y: start.vy + ev.clientY - start.y }))
      const up = () => (el.removeEventListener('pointermove', move), el.removeEventListener('pointerup', up))
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
      return
    }
    const p0 = toPixel(e)
    const layer = currentLayer()
    if (!layer) return
    const secondary = e.button === 2
    const color = hexToRgba(secondary ? st.secondary : st.color)
    const tool = e.altKey ? 'picker' : st.tool

    if (tool === 'picker') {
      const img = flatten()
      if (p0[0] >= 0 && p0[1] >= 0 && p0[0] < st.width && p0[1] < st.height) st.set(secondary ? { secondary: rgbaToHex(getPixel(img, ...p0)) } : { color: rgbaToHex(getPixel(img, ...p0)) })
      return
    }
    if (!layer.visible) return
    if (tool === 'fill') {
      st.checkpoint()
      const img = layerPixels(layer)
      const mask = fillMask(img, p0[0], p0[1], 0, !st.global)
      paintMask(img, mask, color)
      if (st.mirrorX || st.mirrorY) for (const [x, y] of mirrorPoints([p0], st.width, st.height, st.mirrorX, st.mirrorY).slice(1)) paintMask(img, fillMask(img, x, y, 0, !st.global), color)
      st.touch()
      return
    }

    st.checkpoint()
    const erase: RGBA = [0, 0, 0, 0]
    if (tool === 'pencil' || tool === 'eraser') {
      let last = p0
      plot(brush([p0]), tool === 'eraser' ? erase : color)
      const move = (ev: PointerEvent) => {
        const p = toPixel(ev)
        plot(brush(linePoints(last[0], last[1], p[0], p[1])), tool === 'eraser' ? erase : color)
        last = p
      }
      const up = () => (el.removeEventListener('pointermove', move), el.removeEventListener('pointerup', up))
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
      return
    }
    if (tool === 'move') {
      const original = layer.data.slice()
      const move = (ev: PointerEvent) => {
        const p = toPixel(ev)
        const dx = p[0] - p0[0]
        const dy = p[1] - p0[1]
        layer.data.fill(0)
        for (let y = 0; y < st.height; y++) for (let x = 0; x < st.width; x++) {
          const nx = x + dx
          const ny = y + dy
          if (nx >= 0 && ny >= 0 && nx < st.width && ny < st.height) layer.data.set(original.subarray((y * st.width + x) * 4, (y * st.width + x) * 4 + 4), (ny * st.width + nx) * 4)
        }
        usePixel.getState().touch()
      }
      const up = () => (el.removeEventListener('pointermove', move), el.removeEventListener('pointerup', up))
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
      return
    }
    // Ligne, rectangle, ellipse : aperçu pendant le glisser, tracé au relâchement (Maj : carré / cercle).
    const shape = (p: Pt, square: boolean): Pt[] => {
      let [x1, y1] = p
      if (square && tool !== 'line') {
        const d = Math.max(Math.abs(x1 - p0[0]), Math.abs(y1 - p0[1]))
        x1 = p0[0] + Math.sign(x1 - p0[0] || 1) * d
        y1 = p0[1] + Math.sign(y1 - p0[1] || 1) * d
      }
      const pts = tool === 'line' ? linePoints(p0[0], p0[1], x1, y1) : tool === 'rect' ? rectPoints(p0[0], p0[1], x1, y1, st.filled) : ellipsePoints(p0[0], p0[1], x1, y1, st.filled)
      return mirrorPoints(pts, st.width, st.height, st.mirrorX, st.mirrorY)
    }
    let last = shape(p0, false)
    setPreview(last)
    const move = (ev: PointerEvent) => setPreview((last = shape(toPixel(ev), ev.shiftKey)))
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      setPreview(null)
      plot(last, color)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  return (
    <div ref={box} className="relative min-h-0 min-w-0 overflow-hidden bg-[#121318]">
      <canvas
        ref={canvas}
        className="absolute inset-0 h-full w-full"
        style={{ cursor: space.current ? 'grab' : 'crosshair' }}
        onPointerDown={onDown}
        onPointerMove={(e) => setHover(toPixel(e))}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(e) => e.preventDefault()}
      />
      {hover && hover[0] >= 0 && hover[1] >= 0 && hover[0] < s.width && hover[1] < s.height && (
        <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-ui-muted tabular-nums">
          {hover[0]}, {hover[1]}
        </span>
      )}
    </div>
  )
}

function Panel({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b border-ui-line p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  )
}

function ColorsPanel() {
  const s = usePixel()
  const swatch = (c: string) => (c.length > 7 && c.endsWith('00') ? 'transparent' : c)
  return (
    <Panel title="Couleurs">
      <div className="flex items-center gap-3">
        <div className="relative h-12 w-14">
          <label className="absolute bottom-0 right-0 h-8 w-8 cursor-pointer rounded-md border-2 border-ui-panel bg-[repeating-conic-gradient(#555_0_25%,#333_0_50%)] bg-[length:8px_8px] shadow" title="Couleur secondaire (clic droit)">
            <span className="block h-full w-full rounded" style={{ background: swatch(s.secondary) }} />
            <input type="color" value={s.secondary.slice(0, 7)} onChange={(e) => s.set({ secondary: e.target.value })} className="absolute inset-0 opacity-0" />
          </label>
          <label className="absolute left-0 top-0 h-8 w-8 cursor-pointer rounded-md border-2 border-ui-panel shadow" style={{ background: s.color }} title="Couleur principale">
            <input type="color" value={s.color.slice(0, 7)} onChange={(e) => s.set({ color: e.target.value })} className="absolute inset-0 opacity-0" />
          </label>
        </div>
        <div className="flex flex-col gap-1 text-[11px]">
          <button type="button" onClick={() => s.set({ color: s.secondary, secondary: s.color })} className="flex items-center gap-1 text-ui-muted hover:text-ui-text" title="Échanger (X)">
            <ArrowLeftRight size={12} /> Échanger
          </button>
          <button type="button" onClick={() => s.set({ secondary: '#00000000' })} className="text-left text-ui-muted hover:text-ui-text">
            Secondaire transparente
          </button>
          <span className="font-mono text-ui-faint">{s.color}</span>
        </div>
      </div>
      <select value={PALETTES.find((p) => p.colors === s.palette)?.id ?? ''} onChange={(e) => s.set({ palette: PALETTES.find((p) => p.id === e.target.value)?.colors ?? s.palette })} className="h-7 rounded bg-ui-raised px-1.5 text-[12px] text-ui-text outline-none">
        {!PALETTES.some((p) => p.colors === s.palette) && <option value="">Palette personnalisée</option>}
        {PALETTES.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-8 gap-1">
        {s.palette.map((c, i) => (
          <button
            key={`${c}-${i}`}
            type="button"
            title={`${c} — clic : principale, clic droit : secondaire, Alt + clic : retirer`}
            onClick={(e) => (e.altKey ? s.set({ palette: s.palette.filter((_, k) => k !== i) }) : s.set({ color: c }))}
            onContextMenu={(e) => (e.preventDefault(), s.set({ secondary: c }))}
            className={`aspect-square rounded-sm ring-1 ${c === s.color ? 'ring-2 ring-white' : 'ring-black/40'}`}
            style={{ background: c }}
          />
        ))}
        <button type="button" title="Ajouter la couleur principale à la palette" onClick={() => !s.palette.includes(s.color) && s.set({ palette: [...s.palette, s.color] })} className="flex aspect-square items-center justify-center rounded-sm text-ui-muted ring-1 ring-ui-line hover:text-ui-text">
          <Plus size={12} />
        </button>
      </div>
    </Panel>
  )
}

function LayersPanel() {
  const s = usePixel()
  const current = s.layers.find((l) => l.id === s.current)
  return (
    <Panel
      title="Calques"
      actions={
        <div className="flex gap-0.5">
          <Mini title="Nouveau calque" onClick={addLayer}>
            <Plus size={13} />
          </Mini>
          <Mini title="Fusionner avec le calque du dessous" onClick={mergeDown}>
            <Merge size={13} />
          </Mini>
        </div>
      }
    >
      <div className="flex flex-col gap-0.5">
        {[...s.layers].reverse().map((l) => (
          <div key={l.id} onClick={() => s.set({ current: l.id })} className={`group flex h-8 cursor-pointer items-center gap-1.5 rounded px-1.5 text-[12px] ${l.id === s.current ? 'bg-accent-soft text-ui-text' : 'text-ui-muted hover:bg-ui-hover'}`}>
            <button type="button" onClick={(e) => (e.stopPropagation(), updateLayer(l.id, { visible: !l.visible }))} title={l.visible ? 'Masquer' : 'Afficher'} className="text-ui-muted hover:text-ui-text">
              {l.visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
            <Layers size={12} className="text-ui-faint" />
            <input value={l.name} onChange={(e) => updateLayer(l.id, { name: e.target.value })} className="min-w-0 flex-1 bg-transparent outline-none" />
            <div className="hidden gap-0.5 group-hover:flex">
              <Mini title="Monter" onClick={() => moveLayer(l.id, 1)}>
                <ArrowUp size={12} />
              </Mini>
              <Mini title="Descendre" onClick={() => moveLayer(l.id, -1)}>
                <ArrowDown size={12} />
              </Mini>
              <Mini title="Supprimer le calque" onClick={() => removeLayer(l.id)}>
                <Trash2 size={12} />
              </Mini>
            </div>
          </div>
        ))}
      </div>
      {current && (
        <label className="flex items-center gap-2 text-[11px] text-ui-muted">
          Opacité
          <input type="range" min={0} max={1} step={0.05} value={current.opacity} onChange={(e) => updateLayer(current.id, { opacity: Number(e.target.value) })} className="flex-1 accent-[var(--color-accent)]" />
          <span className="w-10 shrink-0 text-right tabular-nums">{Math.round(current.opacity * 100)} %</span>
        </label>
      )}
      <button
        type="button"
        onClick={() => {
          const l = currentLayer()
          if (!l) return
          s.checkpoint()
          l.data.fill(0)
          s.touch()
        }}
        className="self-start text-[11px] text-ui-muted hover:text-red-300"
      >
        Effacer le calque
      </button>
    </Panel>
  )
}

const spriteUrls = new Map<string, string>()
export function spriteUrl(id: string): string {
  let url = spriteUrls.get(id)
  if (!url) {
    const c = document.createElement('canvas')
    c.width = c.height = 16
    c.getContext('2d')!.putImageData(new ImageData(spriteRgba(SPRITES.find((s) => s.id === id)!) as Uint8ClampedArray<ArrayBuffer>, 16, 16), 0, 0)
    spriteUrls.set(id, (url = c.toDataURL()))
  }
  return url
}

/** Sprites de départ : ajoutés comme nouveau calque, au centre de la toile. */
function SpritesPanel() {
  const add = (id: string) => {
    const s = usePixel.getState()
    const sprite = spriteRgba(SPRITES.find((x) => x.id === id)!)
    s.checkpoint()
    const layer = blankLayer(s.width, s.height, SPRITES.find((x) => x.id === id)!.label)
    const ox = Math.floor((s.width - 16) / 2)
    const oy = Math.floor((s.height - 16) / 2)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const tx = x + ox
      const ty = y + oy
      if (tx < 0 || ty < 0 || tx >= s.width || ty >= s.height) continue
      layer.data.set(sprite.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4), (ty * s.width + tx) * 4)
    }
    usePixel.setState({ layers: [...s.layers, layer], current: layer.id, version: s.version + 1 })
  }
  return (
    <Panel title="Sprites">
      <div className="grid grid-cols-4 gap-1">
        {SPRITES.map((sp) => (
          <button key={sp.id} type="button" title={`${sp.label} (nouveau calque)`} onClick={() => add(sp.id)} className="flex aspect-square items-center justify-center rounded bg-[repeating-conic-gradient(#2a2e38_0_25%,#1f222b_0_50%)] bg-[length:8px_8px] p-1 hover:ring-1 hover:ring-accent">
            <img src={spriteUrl(sp.id)} alt={sp.label} className="h-full w-full [image-rendering:pixelated]" />
          </button>
        ))}
      </div>
    </Panel>
  )
}

function ImagePanel() {
  const s = usePixel()
  const [w, setW] = useState(s.width)
  const [h, setH] = useState(s.height)
  const [scale, setScale] = useState(8)
  const [fitPalette, setFitPalette] = useState(true)
  useEffect(() => (setW(s.width), setH(s.height)), [s.width, s.height])
  const exportPng = async () => {
    const img = flatten()
    const c = document.createElement('canvas')
    c.width = img.width * scale
    c.height = img.height * scale
    const tmp = document.createElement('canvas')
    tmp.width = img.width
    tmp.height = img.height
    tmp.getContext('2d')!.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0)
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(tmp, 0, 0, c.width, c.height)
    await saveExport(s.name, 'png', await canvasBytes(c, 'png'))
  }
  const clamp = (v: number) => Math.min(512, Math.max(1, Math.round(v) || 1))
  return (
    <Panel title="Image">
      <div className="flex items-center gap-1.5 text-[12px]">
        <input type="number" min={1} max={512} value={w} onChange={(e) => setW(clamp(Number(e.target.value)))} className="h-7 w-16 rounded bg-ui-raised px-1.5 text-ui-text outline-none" />
        ×
        <input type="number" min={1} max={512} value={h} onChange={(e) => setH(clamp(Number(e.target.value)))} className="h-7 w-16 rounded bg-ui-raised px-1.5 text-ui-text outline-none" />
        <button type="button" disabled={w === s.width && h === s.height} onClick={() => resizeCanvas(w, h)} className="h-7 rounded bg-ui-raised px-2 text-ui-text hover:bg-ui-hover disabled:opacity-40" title="Agrandir ou réduire la toile (le dessin reste centré)">
          Appliquer
        </button>
      </div>
      <button
        type="button"
        onClick={async () => {
          const f = await pickImage('image/png,image/jpeg,image/gif,image/webp')
          if (f) await importImageToLayer(f.src, fitPalette)
        }}
        className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-ui-raised text-[12px] text-ui-text hover:bg-ui-hover"
      >
        <Upload size={13} /> Importer une image (pixelisée)
      </button>
      <label className="flex items-center gap-2 text-[11px] text-ui-muted">
        <input type="checkbox" checked={fitPalette} onChange={(e) => setFitPalette(e.target.checked)} className="accent-[var(--color-accent)]" /> Adapter à la palette
      </label>
      <div className="mt-1 flex items-center gap-1.5 text-[12px]">
        <select value={scale} onChange={(e) => setScale(Number(e.target.value))} className="h-8 rounded bg-ui-raised px-1.5 text-ui-text outline-none" title="Agrandissement à l'export (pixels nets)">
          {[1, 2, 4, 8, 16, 32].map((k) => (
            <option key={k} value={k}>
              ×{k} ({s.width * k} px)
            </option>
          ))}
        </select>
        <button type="button" onClick={exportPng} className="h-8 flex-1 rounded-md bg-accent text-[12px] font-medium text-white hover:brightness-110">
          Exporter PNG
        </button>
      </div>
      <button type="button" onClick={() => saveExport(s.name, 'svg', pixelsToSvg(flatten(), scale))} className="h-8 rounded-md bg-ui-raised text-[12px] text-ui-text hover:bg-ui-hover" title="Chaque pixel devient un carré vectoriel : net à toutes les tailles (logo)">
        Exporter en SVG (logo net)
      </button>
    </Panel>
  )
}

function Mini({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={title} onClick={(e) => (e.stopPropagation(), onClick())} className="rounded p-1 text-ui-muted hover:bg-ui-hover hover:text-ui-text">
      {children}
    </button>
  )
}
