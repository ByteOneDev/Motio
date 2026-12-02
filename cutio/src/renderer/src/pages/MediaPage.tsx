import { ArrowDownToLine, Layers, Mic, Music, Pause, Play, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { addFree, addMedia } from '../actions'
import { formatTimecode } from '../media'
import type { MediaItem } from '../model'
import { useCutio } from '../store'
import { Bin } from '../ui/Bin'
import { Timeline } from '../ui/Timeline'
import { useEditor } from '@/store/editor'

/** Page Médias (dérushage) : visionner un rush, marquer le bon passage, l'envoyer au montage. */
export function MediaPage() {
  const media = useCutio((s) => s.edit.media)
  const [openId, setOpenId] = useState<string | null>(null)
  const current = media.find((m) => m.id === openId) ?? media.find((m) => !m.generated) ?? null
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(280px,34%)_1fr] grid-rows-[1fr_minmax(240px,32%)]">
      <div className="min-h-0 overflow-y-auto border-r border-ui-line bg-ui-panel p-3">
        <Bin large onOpen={(m) => setOpenId(m.id)} selected={current?.id} />
      </div>
      {current ? <SourceMonitor key={current.id} media={current} /> : <Empty />}
      <div className="col-span-2 min-h-0">
        <Timeline rows={['titles', 'overlays', 'main', 'music', 'voice']} />
      </div>
    </div>
  )
}

function Empty() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 text-center text-ui-faint">
      <span className="text-[15px] text-ui-text">Commencez par importer vos rushes</span>
      <span className="max-w-sm text-[12px]">Vidéos, captures d’écran, images et sons. Visionnez-les ici, marquez le passage utile avec I et O, puis envoyez-le au montage.</span>
    </div>
  )
}

/** Moniteur source : lecture du rush, points d'entrée (I) et de sortie (O). */
function SourceMonitor({ media }: { media: MediaItem }) {
  const video = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [mark, setMark] = useState<{ in: number; out: number }>({ in: 0, out: media.duration || 4 })
  const timed = media.kind !== 'image'
  const len = media.duration || 1

  useEffect(() => {
    useEditor.getState().pause()
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
      const v = video.current
      if (!v) return
      const k = e.key.toLowerCase()
      if (k === 'i') setMark((m) => ({ ...m, in: Math.min(v.currentTime, m.out - 0.1) }))
      else if (k === 'o') setMark((m) => ({ ...m, out: Math.max(v.currentTime, m.in + 0.1) }))
      else if (k === 'j' || k === 'l') v.currentTime = Math.max(0, v.currentTime + (k === 'l' ? 1 : -1))
      else if (k === 'enter') addMedia(media, 'end', mark)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [media, mark])

  const toggle = () => {
    const v = video.current
    if (!v) return
    if (v.paused) {
      if (v.currentTime >= mark.out - 0.05) v.currentTime = mark.in
      void v.play()
    } else v.pause()
  }

  const range = timed ? mark : undefined
  return (
    <div className="flex min-h-0 min-w-0 flex-col bg-ui-bg">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-ui-line px-3 text-[12px]">
        <span className="truncate text-ui-text">{media.name}</span>
        <span className="text-ui-faint">
          {media.kind === 'audio' ? 'Son' : `${media.width} × ${media.height}`}
          {timed && ` · ${formatTimecode(media.duration)}`}
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-3">
        {!media.src && !media.generated ? (
          <span className="text-[12px] text-red-300">Fichier introuvable : réimportez-le.</span>
        ) : media.kind === 'image' ? (
          <img src={media.src} alt="" className="max-h-full max-w-full object-contain" />
        ) : media.kind === 'video' ? (
          <video ref={video} src={media.src} className="max-h-full max-w-full bg-black" onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={toggle} />
        ) : media.generated ? (
          <span className="text-[12px] text-ui-faint">Son de la bibliothèque : écoutez-le dans la page Son.</span>
        ) : (
          <>
            <Music size={48} className="text-emerald-300" />
            <audio ref={video} src={media.src} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
          </>
        )}
      </div>

      {timed && media.src && (
        <div className="flex flex-col gap-2 border-t border-ui-line px-4 py-2">
          <div
            className="relative h-6 cursor-pointer rounded bg-ui-raised"
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const seek = (x: number) => video.current && (video.current.currentTime = Math.min(len, Math.max(0, ((x - r.left) / r.width) * len)))
              seek(e.clientX)
              const move = (ev: PointerEvent) => seek(ev.clientX)
              window.addEventListener('pointermove', move)
              window.addEventListener('pointerup', () => window.removeEventListener('pointermove', move), { once: true })
            }}
          >
            <div className="absolute inset-y-0 rounded bg-accent/35" style={{ left: `${(mark.in / len) * 100}%`, width: `${((mark.out - mark.in) / len) * 100}%` }} />
            <div className="absolute inset-y-0 w-0.5 bg-red-500" style={{ left: `${(t / len) * 100}%` }} />
          </div>
          <div className="flex items-center gap-2 text-[12px]">
            <button type="button" onClick={toggle} title="Lecture / pause" className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white">
              {playing ? <Pause size={14} /> : <Play size={14} className="translate-x-px" />}
            </button>
            <span className="w-20 font-mono tabular-nums">{formatTimecode(t)}</span>
            <MarkButton label="Entrée" hint="I" value={mark.in} onClick={() => setMark((m) => ({ ...m, in: Math.min(t, m.out - 0.1) }))} />
            <MarkButton label="Sortie" hint="O" value={mark.out} onClick={() => setMark((m) => ({ ...m, out: Math.max(t, m.in + 0.1) }))} />
            <span className="text-ui-faint">Extrait : {(mark.out - mark.in).toFixed(1)} s</span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-ui-line px-4 py-2.5">
        {media.kind !== 'audio' ? (
          <>
            <Action primary icon={<Plus size={14} />} onClick={() => addMedia(media, 'end', range)}>
              Ajouter à la fin du montage <kbd className="ml-1 opacity-70">↵</kbd>
            </Action>
            <Action icon={<ArrowDownToLine size={14} />} onClick={() => addMedia(media, 'playhead', range)}>
              Insérer à la tête de lecture
            </Action>
            <Action icon={<Layers size={14} />} onClick={() => addFree('overlays', media, useEditor.getState().time, range)}>
              En incrustation
            </Action>
          </>
        ) : (
          <>
            <Action primary icon={<Music size={14} />} onClick={() => addFree('music', media, useEditor.getState().time, range)}>
              Ajouter en musique
            </Action>
            <Action icon={<Mic size={14} />} onClick={() => addFree('voice', media, useEditor.getState().time, range)}>
              Ajouter en voix / effet
            </Action>
          </>
        )}
      </div>
    </div>
  )
}

function MarkButton({ label, hint, value, onClick }: { label: string; hint: string; value: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={`Placer le point d’${label.toLowerCase()} ici (${hint})`} className="flex h-7 items-center gap-1.5 rounded bg-ui-raised px-2 text-ui-text hover:bg-ui-hover">
      {label} <span className="font-mono text-ui-faint">{formatTimecode(value)}</span> <kbd className="text-[10px] text-ui-faint">{hint}</kbd>
    </button>
  )
}

function Action({ primary, icon, onClick, children }: { primary?: boolean; icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`flex h-8 items-center gap-1.5 rounded-md px-3 text-[12px] ${primary ? 'bg-accent font-medium text-white hover:brightness-110' : 'bg-ui-raised text-ui-text hover:bg-ui-hover'}`}>
      {icon}
      {children}
    </button>
  )
}
