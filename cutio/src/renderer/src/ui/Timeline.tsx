import { Captions, Copy, Film, Layers, Mic, Minus, Music, Plus, Redo2, Scissors, Trash2, Undo2, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { generatedAsset } from '@/model/factories'
import type { Asset } from '@/model/schema'
import { useEditor } from '@/store/editor'
import { loadAudio, peaks } from '@/ui/audio'
import { addFree, deleteSelection, duplicateSelection, splitAtPlayhead } from '../actions'
import { MEDIA_MIME } from './Bin'
import { formatTimecode } from '../media'
import { clipLength, editDuration, insertionIndex, layoutMain, mainClipFor, type Edit, type FreeTrack, type MediaItem, type TrackId } from '../model'
import { useCutio } from '../store'
import { TransitionPicker, TRANSITION_LABELS } from './Transitions'

const PAD = 12
const HEADER = 132
const MIN = 0.1
const SNAP_PX = 8

interface Row {
  id: TrackId
  label: string
  icon: ReactNode
  height: number
  color: string
  audio?: 'video' | 'music' | 'voice'
}

const ROWS: Row[] = [
  { id: 'titles', label: 'Titres', icon: <Captions size={13} />, height: 30, color: 'bg-accent/35 border-accent/60' },
  { id: 'overlays', label: 'Incrustations', icon: <Layers size={13} />, height: 34, color: 'bg-amber-400/25 border-amber-300/50' },
  { id: 'main', label: 'Vidéo', icon: <Film size={13} />, height: 62, color: 'bg-sky-500/25 border-sky-300/50', audio: 'video' },
  { id: 'music', label: 'Musique', icon: <Music size={13} />, height: 40, color: 'bg-emerald-500/25 border-emerald-300/50', audio: 'music' },
  { id: 'voice', label: 'Voix & effets', icon: <Mic size={13} />, height: 40, color: 'bg-pink-500/25 border-pink-300/50', audio: 'voice' },
]

type DragMode = 'move' | 'trim-left' | 'trim-right'

/** Toutes les limites de clips (et la tête de lecture) : la cible de l'aimantation. */
function snapPoints(edit: Edit, exclude: string[]): number[] {
  const pts = [0, useEditor.getState().time]
  for (const p of layoutMain(edit.main)) pts.push(p.start, p.end)
  for (const t of edit.titles) if (!exclude.includes(t.id)) pts.push(t.start, t.start + t.duration)
  for (const tr of ['overlays', 'music', 'voice'] as const) for (const c of edit[tr]) if (!exclude.includes(c.id)) pts.push(c.start, c.start + clipLength(c))
  return pts
}

function snap(t: number, points: number[], pps: number): number {
  let best = t
  let bestD = SNAP_PX / pps
  for (const p of points) {
    const d = Math.abs(p - t)
    if (d < bestD) [best, bestD] = [p, d]
  }
  return best
}

export function Timeline({ rows = ['titles', 'overlays', 'main', 'music', 'voice'] }: { rows?: TrackId[] }) {
  const edit = useCutio((s) => s.edit)
  const pps = useCutio((s) => s.pps)
  const selection = useCutio((s) => s.selection)
  const range = useCutio((s) => s.range)
  const canUndo = useCutio((s) => s.past.length > 0)
  const canRedo = useCutio((s) => s.future.length > 0)
  const time = useEditor((s) => s.time)
  const playing = useEditor((s) => s.playing)
  const scroller = useRef<HTMLDivElement>(null)
  const [picker, setPicker] = useState<{ clipId: string; x: number; y: number } | null>(null)

  const duration = editDuration(edit)
  const width = Math.max((duration + 10) * pps + PAD * 2, 600)
  const placed = useMemo(() => layoutMain(edit.main), [edit.main])
  const media = useMemo(() => new Map(edit.media.map((m) => [m.id, m])), [edit.media])
  const visibleRows = ROWS.filter((r) => rows.includes(r.id))

  // Pendant la lecture, la timeline suit la tête de lecture.
  useEffect(() => {
    const el = scroller.current
    if (!el || !playing) return
    const x = PAD + time * pps
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = x - 80
  }, [time, playing, pps])

  // ⌘/Ctrl + molette : zoom de la timeline.
  useEffect(() => {
    const el = scroller.current!
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      useCutio.getState().setPps(useCutio.getState().pps * Math.exp(-e.deltaY * 0.004))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const timeAt = (clientX: number) => {
    const el = scroller.current!
    return Math.max(0, (clientX - el.getBoundingClientRect().left + el.scrollLeft - PAD) / pps)
  }

  const scrub = (e: React.PointerEvent) => {
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    const set = (x: number) => useEditor.getState().setTime(Math.min(timeAt(x), duration))
    set(e.clientX)
    const move = (ev: PointerEvent) => set(ev.clientX)
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  /** Glisser un clip (déplacer ou raccourcir), en une seule étape d'historique. */
  const startDrag = (e: React.PointerEvent, track: TrackId, id: string, mode: DragMode) => {
    e.stopPropagation()
    const s = useCutio.getState()
    const ids = e.shiftKey && s.selection?.track === track ? [...new Set([...s.selection.ids, id])] : s.selection?.track === track && s.selection.ids.includes(id) ? s.selection.ids : [id]
    s.select({ track, ids })
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    const x0 = e.clientX
    s.beginGesture()
    const base = useCutio.getState().edit
    const points = snapPoints(base, ids)
    let moved = false

    const move = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / pps
      if (!moved && Math.abs(ev.clientX - x0) < 3) return
      moved = true
      useCutio.getState().preview(dragResult(base, track, id, ids, mode, dt, timeAt(ev.clientX), points, pps))
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      useCutio.getState().endGesture(mode === 'move' ? 'Déplacer' : 'Raccourcir')
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  const x = (t: number) => PAD + t * pps
  const tick = pps >= 120 ? 1 : pps >= 40 ? 2 : pps >= 15 ? 5 : pps >= 6 ? 10 : 30

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden border-t border-ui-line bg-ui-panel">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-ui-line px-2">
        <Tool title="Annuler (⌘Z)" disabled={!canUndo} onClick={() => useCutio.getState().undo()}>
          <Undo2 size={14} />
        </Tool>
        <Tool title="Rétablir (⇧⌘Z)" disabled={!canRedo} onClick={() => useCutio.getState().redo()}>
          <Redo2 size={14} />
        </Tool>
        <div className="mx-1 h-4 w-px bg-ui-line" />
        <Tool title="Couper à la tête de lecture (S)" onClick={splitAtPlayhead}>
          <Scissors size={14} /> <span className="hidden xl:inline">Couper</span>
        </Tool>
        <Tool title="Dupliquer (⌘D)" disabled={!selection?.ids.length} onClick={duplicateSelection}>
          <Copy size={14} />
        </Tool>
        <Tool title="Supprimer (⌫) — la suite se resserre" disabled={!selection?.ids.length} onClick={deleteSelection}>
          <Trash2 size={14} />
        </Tool>
        <div className="flex-1" />
        {(range.in !== null || range.out !== null) && (
          <button type="button" onClick={() => useCutio.getState().setRange({ in: null, out: null })} className="mr-2 rounded bg-accent-soft px-2 py-0.5 text-[11px] text-ui-text" title="Effacer les points d’entrée et de sortie">
            Extrait {formatTimecode(range.in ?? 0)} → {formatTimecode(range.out ?? duration)} ✕
          </button>
        )}
        <span className="mr-2 text-[11px] text-ui-faint">I / O : points d’entrée et de sortie</span>
        <Tool title="Dézoomer (−)" onClick={() => useCutio.getState().setPps(pps / 1.25)}>
          <Minus size={14} />
        </Tool>
        <input type="range" min={0} max={100} value={Math.round((Math.log(pps / 4) / Math.log(100)) * 100)} onChange={(e) => useCutio.getState().setPps(4 * Math.pow(100, Number(e.target.value) / 100))} className="w-28 accent-[var(--color-accent)]" title="Zoom de la timeline (⌘ + molette)" />
        <Tool title="Zoomer (+)" onClick={() => useCutio.getState().setPps(pps * 1.25)}>
          <Plus size={14} />
        </Tool>
      </div>

      {/* Les pistes défilent verticalement ensemble (en-têtes compris) si la place manque. */}
      <div className="flex min-h-0 flex-1 items-start overflow-y-auto">
        <div className="shrink-0 border-r border-ui-line" style={{ width: HEADER }}>
          <div className="h-6 border-b border-ui-line" />
          {visibleRows.map((r) => (
            <RowHeader key={r.id} row={r} />
          ))}
        </div>
        <div ref={scroller} className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
          <div className="relative" style={{ width }}>
            {/* Règle */}
            <div className="relative h-6 cursor-ew-resize border-b border-ui-line" onPointerDown={scrub}>
              {range.in !== null && <div className="absolute inset-y-0 bg-accent/25" style={{ left: x(range.in), width: x(range.out ?? duration) - x(range.in) }} />}
              {Array.from({ length: Math.ceil(width / pps / tick) + 1 }, (_, i) => i * tick).map((t) => (
                <div key={t} className="absolute top-0 h-full border-l border-ui-line pl-1 text-[10px] text-ui-faint" style={{ left: x(t) }}>
                  {formatTimecode(t).slice(0, 5)}
                </div>
              ))}
            </div>

            {visibleRows.map((r) => (
              <div
                key={r.id}
                className="relative border-b border-ui-line/70"
                style={{ height: r.height }}
                onPointerDown={(e) => {
                  useCutio.getState().select(null)
                  scrub(e)
                }}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes(MEDIA_MIME)) e.preventDefault()
                }}
                onDrop={(e) => {
                  const m = edit.media.find((x) => x.id === e.dataTransfer.getData(MEDIA_MIME))
                  if (!m) return
                  e.preventDefault()
                  dropMedia(r.id, m, timeAt(e.clientX))
                }}
              >
                {r.id === 'main' &&
                  placed.map((p) => {
                    const m = media.get(p.clip.mediaId)
                    return (
                      <Clip
                        key={p.clip.id}
                        left={x(p.start)}
                        width={(p.end - p.start) * pps}
                        row={r}
                        label={m?.name ?? 'Média manquant'}
                        selected={selection?.track === 'main' && selection.ids.includes(p.clip.id)}
                        thumb={m?.thumb ?? null}
                        missing={!m || (!m.src && !m.generated)}
                        badge={p.clip.zooms.length ? `🔍 ${p.clip.zooms.length}` : undefined}
                        onDrag={(e, mode) => startDrag(e, 'main', p.clip.id, mode)}
                      >
                        {m?.kind === 'video' && <Wave media={m} from={p.clip.in} to={p.clip.out} className="absolute inset-x-0 bottom-0 h-4 opacity-60" />}
                      </Clip>
                    )
                  })}
                {r.id === 'main' &&
                  placed.slice(1).map((p) => {
                    const t = p.clip.transition
                    return (
                      <button
                        key={`t-${p.clip.id}`}
                        type="button"
                        title={t ? `${TRANSITION_LABELS[t.kind]} (${t.duration.toFixed(1)} s) — cliquer pour changer` : 'Ajouter une transition'}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect()
                          setPicker({ clipId: p.clip.id, x: rect.left, y: rect.top })
                        }}
                        className={`absolute top-1/2 z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 items-center justify-center rounded-[3px] border text-[0px] shadow ${t ? 'border-white bg-accent' : 'border-ui-faint bg-ui-raised opacity-60 hover:opacity-100'}`}
                        style={{ left: x(t && t.kind !== 'dip' ? p.start + (placed[p.index - 1].end - p.start) / 2 : p.start) }}
                      />
                    )
                  })}
                {r.id === 'titles' &&
                  edit.titles.map((t) => (
                    <Clip
                      key={t.id}
                      left={x(t.start)}
                      width={t.duration * pps}
                      row={r}
                      label={t.text.split('\n')[0] || 'Titre'}
                      selected={selection?.track === 'titles' && selection.ids.includes(t.id)}
                      onDrag={(e, mode) => startDrag(e, 'titles', t.id, mode)}
                    />
                  ))}
                {(r.id === 'overlays' || r.id === 'music' || r.id === 'voice') &&
                  edit[r.id].map((c) => {
                    const m = media.get(c.mediaId)
                    return (
                      <Clip
                        key={c.id}
                        left={x(c.start)}
                        width={clipLength(c) * pps}
                        row={r}
                        label={m?.name ?? 'Média manquant'}
                        selected={selection?.track === r.id && selection.ids.includes(c.id)}
                        thumb={r.id === 'overlays' ? (m?.thumb ?? null) : null}
                        missing={!m || (!m.src && !m.generated)}
                        onDrag={(e, mode) => startDrag(e, r.id, c.id, mode)}
                      >
                        {m && m.kind !== 'image' && r.id !== 'overlays' && <Wave media={m} from={c.in} to={c.out} className="absolute inset-0 opacity-70" />}
                      </Clip>
                    )
                  })}
              </div>
            ))}

            <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-red-500" style={{ left: x(time) }}>
              <div className="absolute -left-[5px] top-0 h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-red-500" />
            </div>
          </div>
        </div>
      </div>
      {picker && <TransitionPicker clipId={picker.clipId} anchor={picker} onClose={() => setPicker(null)} />}
    </div>
  )
}

/** Média lâché sur une piste : la piste vidéo l'insère entre deux clips, les autres à l'instant visé. */
function dropMedia(track: TrackId, m: MediaItem, time: number): void {
  const s = useCutio.getState()
  if (track === 'main' || track === 'titles') {
    if (m.kind === 'audio') return addFree('music', m, time)
    const clip = mainClipFor(m)
    s.apply(`Ajouter ${m.name}`, (e) => {
      const main = [...e.main]
      main.splice(insertionIndex(e, time), 0, clip)
      return { ...e, main }
    })
    s.select({ track: 'main', ids: [clip.id] })
    return
  }
  if (track === 'overlays' && m.kind === 'audio') return addFree('music', m, time)
  if (track !== 'overlays' && m.kind === 'image') return addFree('overlays', m, time)
  addFree(track, m, time)
}

/** Nouveau montage pendant un glisser (calculé depuis l'état de départ). */
function dragResult(base: Edit, track: TrackId, id: string, ids: string[], mode: DragMode, dt: number, pointerTime: number, points: number[], pps: number): Edit {
  const media = (mediaId: string) => base.media.find((m) => m.id === mediaId)
  if (track === 'main') {
    const index = base.main.findIndex((c) => c.id === id)
    const clip = base.main[index]
    if (mode === 'move') {
      // Piste magnétique : on réordonne selon la position du pointeur.
      const others = base.main.filter((c) => c.id !== id)
      const placedOthers = layoutMain(others)
      const to = placedOthers.filter((p) => (p.start + p.end) / 2 < pointerTime).length
      const main = [...others]
      main.splice(to, 0, clip)
      return { ...base, main: main.map((c, i) => (i === 0 && c.transition ? { ...c, transition: null } : c)) }
    }
    const m = media(clip.mediaId)
    const maxOut = m?.kind === 'video' ? m.duration : clip.out + 3600
    const next = mode === 'trim-left' ? { ...clip, in: Math.min(clip.out - MIN, Math.max(0, clip.in + dt)) } : { ...clip, out: Math.max(clip.in + MIN, Math.min(maxOut, clip.out + dt)) }
    return { ...base, main: base.main.map((c) => (c.id === id ? next : c)) }
  }
  if (track === 'titles') {
    const t0 = base.titles.find((t) => t.id === id)!
    if (mode === 'move') {
      const d = Math.max(-Math.min(...base.titles.filter((t) => ids.includes(t.id)).map((t) => t.start)), snap(t0.start + dt, points, pps) - t0.start)
      return { ...base, titles: base.titles.map((t) => (ids.includes(t.id) ? { ...t, start: t.start + d } : t)) }
    }
    if (mode === 'trim-left') {
      const start = Math.min(t0.start + t0.duration - MIN, Math.max(0, snap(t0.start + dt, points, pps)))
      return { ...base, titles: base.titles.map((t) => (t.id === id ? { ...t, start, duration: t0.start + t0.duration - start } : t)) }
    }
    const end = Math.max(t0.start + MIN, snap(t0.start + t0.duration + dt, points, pps))
    return { ...base, titles: base.titles.map((t) => (t.id === id ? { ...t, duration: end - t.start } : t)) }
  }
  const tr = track as FreeTrack
  const c0 = base[tr].find((c) => c.id === id)!
  if (mode === 'move') {
    const d = Math.max(-Math.min(...base[tr].filter((c) => ids.includes(c.id)).map((c) => c.start)), snap(c0.start + dt, points, pps) - c0.start)
    return { ...base, [tr]: base[tr].map((c) => (ids.includes(c.id) ? { ...c, start: c.start + d } : c)) }
  }
  const m = media(c0.mediaId)
  const limited = m && m.kind !== 'image'
  if (mode === 'trim-left') {
    let d = snap(c0.start + dt, points, pps) - c0.start
    d = Math.max(d, -c0.start, limited ? -c0.in : -Infinity)
    d = Math.min(d, clipLength(c0) - MIN)
    return { ...base, [tr]: base[tr].map((c) => (c.id === id ? { ...c, start: c.start + d, in: c.in + d } : c)) }
  }
  const end = snap(c0.start + clipLength(c0) + dt, points, pps)
  const out = Math.max(c0.in + MIN, Math.min(limited ? m!.duration : Infinity, c0.in + end - c0.start))
  return { ...base, [tr]: base[tr].map((c) => (c.id === id ? { ...c, out } : c)) }
}

function Clip({
  left,
  width,
  row,
  label,
  selected,
  thumb = null,
  missing = false,
  badge,
  onDrag,
  children,
}: {
  left: number
  width: number
  row: Row
  label: string
  selected: boolean
  thumb?: string | null
  missing?: boolean
  badge?: string
  onDrag: (e: React.PointerEvent, mode: DragMode) => void
  children?: ReactNode
}) {
  return (
    <div
      className={`absolute top-[3px] cursor-grab overflow-hidden rounded-md border active:cursor-grabbing ${missing ? 'border-red-400 bg-red-500/30' : row.color} ${selected ? 'z-10 ring-2 ring-white' : ''}`}
      style={{
        left,
        width: Math.max(4, width),
        height: row.height - 6,
        backgroundImage: thumb ? `url(${thumb})` : undefined,
        backgroundSize: thumb ? 'auto 100%' : undefined,
        backgroundRepeat: 'repeat-x',
      }}
      onPointerDown={(e) => onDrag(e, 'move')}
      title={label}
    >
      {thumb && <div className="pointer-events-none absolute inset-0 bg-black/35" />}
      {children}
      <span className="pointer-events-none relative block truncate px-1.5 pt-0.5 text-[10px] font-medium text-white drop-shadow">
        {label}
        {badge && <span className="ml-1 opacity-80">{badge}</span>}
      </span>
      <div className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-white/40" onPointerDown={(e) => onDrag(e, 'trim-left')} title="Raccourcir le début" />
      <div className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-white/40" onPointerDown={(e) => onDrag(e, 'trim-right')} title="Raccourcir la fin" />
    </div>
  )
}

function RowHeader({ row }: { row: Row }) {
  const mix = useCutio((s) => (row.audio ? s.edit.mix[row.audio] : null))
  const toggle = () =>
    row.audio && useCutio.getState().apply(mix?.muted ? 'Rétablir le son' : 'Couper le son', (e) => ({ ...e, mix: { ...e.mix, [row.audio!]: { ...e.mix[row.audio!], muted: !e.mix[row.audio!].muted } } }))
  return (
    <div className="flex items-center gap-1.5 border-b border-ui-line/70 px-2 text-[11px] text-ui-muted" style={{ height: row.height }}>
      {row.icon}
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {mix && (
        <button type="button" onClick={toggle} title={mix.muted ? 'Rétablir le son de la piste' : 'Couper le son de la piste'} className={`rounded p-0.5 hover:bg-ui-hover ${mix.muted ? 'text-red-400' : ''}`}>
          {mix.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
      )}
    </div>
  )
}

function Tool({ title, onClick, disabled, children }: { title: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={title} disabled={disabled} onClick={onClick} className="flex h-7 items-center gap-1 rounded px-1.5 text-[11px] text-ui-muted hover:bg-ui-hover hover:text-ui-text disabled:pointer-events-none disabled:opacity-35">
      {children}
    </button>
  )
}

function assetOf(m: MediaItem): Asset {
  if (m.generated) return { ...generatedAsset(m.generated, m.name, m.duration), id: m.id }
  return { id: m.id, kind: m.kind, name: m.name, src: m.src, path: m.path, width: m.width, height: m.height, duration: m.duration, generated: null }
}

/** Forme d'onde de la partie [from, to] d'un son (ou du son d'une vidéo). */
function Wave({ media, from, to, className }: { media: MediaItem; from: number; to: number; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null)
  useEffect(() => {
    let alive = true
    loadAudio(assetOf(media)).then((b) => alive && setBuffer(b))
    return () => {
      alive = false
    }
  }, [media.id, media.src, media.generated])
  useEffect(() => {
    const c = ref.current
    if (!c || !buffer) return
    const w = (c.width = Math.max(1, c.clientWidth))
    const h = (c.height = Math.max(1, c.clientHeight))
    const ctx = c.getContext('2d')!
    const p = peaks(buffer)
    const total = buffer.duration || 1
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    for (let x = 0; x < w; x++) {
      const t = from + ((to - from) * x) / w
      const v = p[Math.min(p.length - 1, Math.floor((t / total) * p.length))] ?? 0
      const bh = Math.max(1, v * h)
      ctx.fillRect(x, (h - bh) / 2, 1, bh)
    }
  })
  return <canvas ref={ref} className={`pointer-events-none ${className}`} />
}

