import { Mic, Music, Pause, Play, Plus, Square, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MUSIC, SFX, type SoundDef } from '@/audio/library'
import { useEditor } from '@/store/editor'
import { previewSound, stopPreview } from '@/ui/audio'
import { addFree } from '../actions'
import { soundMedia } from '../media'
import type { Edit } from '../model'
import { listMics, startVoice, stopVoice, useVoice } from '../recorder'
import { useCutio } from '../store'
import { Timeline } from '../ui/Timeline'
import { Viewer } from '../ui/Viewer'

/** Page Son : musiques et bruitages, voix off, mixage des pistes. */
export function SoundPage() {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[300px_1fr_340px] grid-rows-[1fr_minmax(220px,34%)]">
      <aside className="min-h-0 overflow-y-auto border-r border-ui-line bg-ui-panel p-3">
        <Library />
      </aside>
      <Viewer compact />
      <aside className="flex min-h-0 flex-col overflow-y-auto border-l border-ui-line bg-ui-panel">
        <VoiceRecorder />
        <Mixer />
      </aside>
      <div className="col-span-3 min-h-0">
        <Timeline rows={['main', 'music', 'voice']} />
      </div>
    </div>
  )
}

function Library() {
  const [playing, setPlaying] = useState<string | null>(null)
  useEffect(() => stopPreview, [])
  const listen = async (def: SoundDef) => {
    if (playing === def.id) {
      stopPreview()
      setPlaying(null)
      return
    }
    setPlaying(def.id)
    await previewSound(def.id, () => setPlaying((p) => (p === def.id ? null : p)))
  }
  const add = (def: SoundDef) => {
    const m = soundMedia(def.id)
    if (m) addFree(def.kind === 'music' ? 'music' : 'voice', m, useEditor.getState().time)
  }
  const list = (title: string, sounds: SoundDef[]) => (
    <div className="flex flex-col gap-1">
      <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ui-faint">{title}</h3>
      {sounds.map((s) => (
        <div key={s.id} className="flex items-center gap-2 rounded-md border border-ui-line bg-ui-raised px-2 py-1.5">
          <button type="button" onClick={() => listen(s)} title="Écouter" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ui-panel text-ui-text hover:bg-accent">
            {playing === s.id ? <Pause size={12} /> : <Play size={12} className="translate-x-px" />}
          </button>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[12px] text-ui-text">{s.label}</span>
            <span className="truncate text-[10px] text-ui-faint">
              {s.mood} · {s.duration.toFixed(1)} s
            </span>
          </span>
          <button type="button" onClick={() => add(s)} title="Ajouter à la tête de lecture" className="rounded p-1 text-ui-muted hover:bg-ui-hover hover:text-ui-text">
            <Plus size={14} />
          </button>
        </div>
      ))}
    </div>
  )
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[11px] leading-snug text-ui-faint">Sons créés par la suite Motio : libres de droits, utilisables partout. Vos propres musiques s’importent depuis la page Médias.</p>
      {list('Musiques', MUSIC)}
      {list('Bruitages', SFX)}
    </div>
  )
}

function VoiceRecorder() {
  const v = useVoice()
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => void listMics(), [])
  useEffect(() => {
    if (v.phase !== 'recording') return
    const id = setInterval(() => setElapsed((performance.now() - useVoice.getState().startedAt) / 1000), 200)
    return () => clearInterval(id)
  }, [v.phase])
  const recording = v.phase === 'recording'
  return (
    <section className="flex flex-col gap-3 border-b border-ui-line p-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Voix off</h3>
      <select value={v.deviceId} onChange={(e) => v.set({ deviceId: e.target.value })} disabled={v.phase !== 'idle'} className="h-8 rounded bg-ui-raised px-2 text-[12px] text-ui-text outline-none">
        <option value="">Micro par défaut</option>
        {v.devices.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label || 'Micro'}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-2 text-[12px] text-ui-text">
        <input type="checkbox" checked={v.playAlong} onChange={(e) => v.set({ playAlong: e.target.checked })} className="accent-[var(--color-accent)]" />
        Lire le montage pendant la prise <span className="text-[10px] text-ui-faint">(casque conseillé)</span>
      </label>
      <button
        type="button"
        onClick={() => (recording ? stopVoice() : startVoice())}
        disabled={v.phase === 'countdown' || v.phase === 'saving'}
        className={`flex h-12 items-center justify-center gap-2 rounded-lg text-[13px] font-medium text-white ${recording ? 'bg-red-600 hover:bg-red-500' : 'bg-accent hover:brightness-110'} disabled:opacity-70`}
      >
        {v.phase === 'countdown' ? (
          <span className="text-[20px] tabular-nums">{v.count}</span>
        ) : recording ? (
          <>
            <Square size={14} fill="currentColor" /> Arrêter · {elapsed.toFixed(1)} s
          </>
        ) : v.phase === 'saving' ? (
          'Enregistrement…'
        ) : (
          <>
            <Mic size={16} /> Enregistrer à la tête de lecture
          </>
        )}
      </button>
      <div className="h-1.5 overflow-hidden rounded-full bg-ui-raised">
        <div className={`h-full rounded-full transition-[width] duration-75 ${v.level > 0.85 ? 'bg-red-500' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, v.level * 120)}%` }} />
      </div>
    </section>
  )
}

function Mixer() {
  const mix = useCutio((s) => s.edit.mix)
  const tracks: { id: keyof Edit['mix']; label: string; icon: React.ReactNode }[] = [
    { id: 'video', label: 'Son des vidéos', icon: <Volume2 size={13} /> },
    { id: 'music', label: 'Musique', icon: <Music size={13} /> },
    { id: 'voice', label: 'Voix & effets', icon: <Mic size={13} /> },
  ]
  const set = (id: keyof Edit['mix'], patch: Partial<Edit['mix']['video']>) =>
    useCutio.getState().apply('Mixage', (e) => ({ ...e, mix: { ...e.mix, [id]: { ...e.mix[id], ...patch } } }))
  return (
    <section className="flex flex-col gap-3 p-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Mixage</h3>
      {tracks.map((t) => (
        <div key={t.id} className="flex items-center gap-2 text-[12px] text-ui-text">
          <span className="text-ui-muted">{t.icon}</span>
          <span className="w-24 truncate">{t.label}</span>
          <input type="range" min={0} max={2} step={0.01} value={mix[t.id].volume} onChange={(e) => set(t.id, { volume: Number(e.target.value) })} className="min-w-0 flex-1 accent-[var(--color-accent)]" />
          <span className="w-10 text-right text-[11px] tabular-nums text-ui-muted">{Math.round(mix[t.id].volume * 100)} %</span>
          <button type="button" onClick={() => set(t.id, { muted: !mix[t.id].muted })} title={mix[t.id].muted ? 'Rétablir' : 'Couper'} className={`rounded p-1 hover:bg-ui-hover ${mix[t.id].muted ? 'text-red-400' : 'text-ui-muted'}`}>
            {mix[t.id].muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>
      ))}
      <p className="text-[11px] leading-snug text-ui-faint">Astuce : baissez la musique (≈ 30 %) sous une voix off. Le volume de chaque clip se règle dans l’inspecteur de la page Montage.</p>
    </section>
  )
}
