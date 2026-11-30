import { ChevronFirst, ChevronLast, Pause, Play, Scissors, SkipBack, SkipForward } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { canvasMeasure } from '@/engine/measure'
import { renderFrame } from '@/engine/render'
import { lastFrame, useEditor } from '@/store/editor'
import { ensureFonts, useFontsVersion } from '@/ui/fonts'
import { browserMedia, endMediaFrame, onMediaChange } from '@/ui/media'
import { jumpToCut, splitAtPlayhead } from '../actions'
import { formatTimecode } from '../media'
import { useCutio } from '../store'

/** Zoom dont on choisit le centre en cliquant sur l'image. */
export const useZoomPick = create<{ target: { clipId: string; zoomId: string } | null; set: (t: { clipId: string; zoomId: string } | null) => void }>()((set) => ({
  target: null,
  set: (target) => set({ target }),
}))

export function Viewer({ compact = false }: { compact?: boolean }) {
  const project = useEditor((s) => s.project)
  const time = useEditor((s) => s.time)
  const playing = useEditor((s) => s.playing)
  const fonts = useFontsVersion()
  const pick = useZoomPick((s) => s.target)
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [mediaVersion, setMediaVersion] = useState(0)

  useEffect(() => onMediaChange(() => setMediaVersion((v) => v + 1)), [])
  useEffect(() => ensureFonts(project.layers), [project])
  useLayoutEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Le cadre tient dans la zone, centré.
  const s = size.w && size.h ? Math.min((size.w - 16) / project.width, (size.h - 16) / project.height) : 0
  const fw = project.width * s
  const fh = project.height * s

  useLayoutEffect(() => {
    const c = canvas.current
    if (!c || !s) return
    const dpr = window.devicePixelRatio || 1
    c.width = Math.max(1, Math.round(fw * dpr))
    c.height = Math.max(1, Math.round(fh * dpr))
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr * s, 0, 0, dpr * s, 0, 0)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, project.width, project.height)
    renderFrame(ctx, project, time, canvasMeasure, { pixelScale: dpr * s, media: browserMedia })
    endMediaFrame()
  }, [project, time, s, fw, fh, fonts, mediaVersion])

  const onPick = (e: React.PointerEvent) => {
    if (!pick) return
    const st = useCutio.getState()
    const clip = st.edit.main.find((c) => c.id === pick.clipId)
    const m = clip && st.edit.media.find((x) => x.id === clip.mediaId)
    if (!clip || !m) return
    const r = e.currentTarget.getBoundingClientRect()
    // Image « entière » dans le cadre : on ramène le clic aux coordonnées de la source.
    const k = Math.min(r.width / m.width, r.height / m.height)
    const ix = (r.width - m.width * k) / 2
    const iy = (r.height - m.height * k) / 2
    const cx = Math.min(1, Math.max(0, (e.clientX - r.left - ix) / (m.width * k)))
    const cy = Math.min(1, Math.max(0, (e.clientY - r.top - iy) / (m.height * k)))
    st.apply('Centre du zoom', (ed) => ({ ...ed, main: ed.main.map((c) => (c.id === clip.id ? { ...c, zooms: c.zooms.map((z) => (z.id === pick.zoomId ? { ...z, cx, cy } : z)) } : c)) }))
    useZoomPick.getState().set(null)
  }

  const ed = useEditor.getState()
  const empty = useCutio((st) => st.edit.main.length === 0 && st.edit.titles.length === 0 && st.edit.overlays.length === 0)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-ui-bg">
      <div ref={box} className="relative flex min-h-0 flex-1 items-center justify-center">
        <div className={`relative ${pick ? 'cursor-crosshair' : ''}`} style={{ width: fw, height: fh }} onPointerDown={onPick}>
          <canvas ref={canvas} className="block h-full w-full shadow-2xl" />
          {pick && <div className="pointer-events-none absolute inset-0 ring-2 ring-accent ring-inset" />}
          {empty && !compact && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-center text-[13px] text-ui-faint">
              Ajoutez des clips depuis les médias : ils apparaîtront ici.
            </div>
          )}
        </div>
        {pick && (
          <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-md bg-accent px-3 py-1.5 text-[12px] text-white shadow-xl">
            Cliquez sur l’image pour choisir le centre du zoom · Échap pour annuler
          </div>
        )}
      </div>
      <div className="flex h-11 shrink-0 items-center gap-1 border-t border-ui-line px-3">
        <span className="w-24 font-mono text-[12px] text-ui-text tabular-nums">{formatTimecode(time, project.fps)}</span>
        <div className="flex flex-1 items-center justify-center gap-1">
          <TBtn title="Début (Origine)" onClick={() => ed.setTime(0)}>
            <ChevronFirst size={16} />
          </TBtn>
          <TBtn title="Coupe précédente (↑)" onClick={() => jumpToCut(-1)}>
            <SkipBack size={15} />
          </TBtn>
          <button type="button" title="Lecture / pause (Espace)" onClick={() => useEditor.getState().togglePlay()} className="mx-1 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white hover:brightness-110">
            {playing ? <Pause size={15} /> : <Play size={15} className="translate-x-px" />}
          </button>
          <TBtn title="Coupe suivante (↓)" onClick={() => jumpToCut(1)}>
            <SkipForward size={15} />
          </TBtn>
          <TBtn title="Fin (Fin)" onClick={() => ed.setTime(lastFrame(useEditor.getState().project))}>
            <ChevronLast size={16} />
          </TBtn>
          {!compact && (
            <>
              <div className="mx-2 h-4 w-px bg-ui-line" />
              <TBtn title="Couper à la tête de lecture (S ou ⌘B)" onClick={splitAtPlayhead}>
                <Scissors size={15} />
              </TBtn>
            </>
          )}
        </div>
        <span className="w-24 text-right font-mono text-[12px] text-ui-faint tabular-nums">{formatTimecode(project.duration, project.fps)}</span>
      </div>
    </div>
  )
}

function TBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={title} onClick={onClick} className="flex h-8 w-8 items-center justify-center rounded text-ui-muted hover:bg-ui-hover hover:text-ui-text">
      {children}
    </button>
  )
}
