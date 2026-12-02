import { Sparkles, Square, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_PROJECT_SETTINGS } from '@/model/factories'
import { FORMATS } from '@/model/formats'
import { useView } from '@/store/view'
import { createNewProject } from '../fileActions'
import { FormatIcon } from './FormatIcon'

const FPS_OPTIONS = [24, 25, 30, 50, 60]
const DURATIONS = [5, 10, 15, 30, 60]

export function NewProjectDialog() {
  const open = useView((s) => s.newProjectOpen)
  return open ? <Dialog /> : null
}

function Dialog() {
  const preset = useView((s) => s.newProjectFormat)
  const [name, setName] = useState('')
  const [formatId, setFormatId] = useState(preset ?? FORMATS[0].id)
  const [fps, setFps] = useState(DEFAULT_PROJECT_SETTINGS.fps)
  const [duration, setDuration] = useState(DEFAULT_PROJECT_SETTINGS.duration)
  const [example, setExample] = useState(false)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const close = () => useView.getState().setNewProjectOpen(false)
  const format = FORMATS.find((f) => f.id === formatId) ?? FORMATS[0]

  useEffect(() => {
    input.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const create = async () => {
    if (busy) return
    setBusy(true)
    const ok = await createNewProject(
      { name: name.trim() || 'Sans titre', width: format.width, height: format.height, fps, duration },
      example,
    )
    setBusy(false)
    if (ok) close()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <form
        className="flex w-[540px] max-w-[calc(100vw-32px)] flex-col rounded-xl border border-ui-line bg-ui-panel shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault()
          create()
        }}
      >
        <header className="flex items-center justify-between border-b border-ui-line px-4 py-3">
          <h2 className="text-[14px] font-semibold">Nouveau projet</h2>
          <button type="button" onClick={close} className="rounded p-1 text-ui-muted hover:bg-ui-hover hover:text-ui-text" title="Fermer (Échap)">
            <X size={16} />
          </button>
        </header>

        <div className="flex flex-col gap-4 p-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-ui-faint">Nom</span>
            <input
              ref={input}
              value={name}
              placeholder="Sans titre"
              onChange={(e) => setName(e.target.value)}
              className="h-9 rounded-md border border-transparent bg-ui-raised px-2.5 text-[14px] text-ui-text outline-none placeholder:text-ui-faint hover:border-ui-line focus:border-accent"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-ui-faint">Format</span>
            <div className="grid grid-cols-5 gap-2">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormatId(f.id)}
                  className={`flex flex-col items-center gap-1.5 rounded-lg px-1 pb-2 pt-3 text-center ring-1 ${f.id === formatId ? 'bg-accent-soft text-ui-text ring-accent' : 'bg-ui-raised text-ui-muted ring-transparent hover:text-ui-text hover:ring-ui-line'}`}
                >
                  <FormatIcon width={f.width} height={f.height} size={30} />
                  <span className="text-[11px] font-medium leading-tight">{f.label.split(' · ')[0]}</span>
                  <span className="text-[10px] leading-tight text-ui-faint">{f.width} × {f.height}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Choice label="Images par seconde" value={fps} options={FPS_OPTIONS} onChange={setFps} format={(v) => `${v}`} />
            <Choice label="Durée" value={duration} options={DURATIONS} onChange={setDuration} format={(v) => (v < 60 ? `${v} s` : `${v / 60} min`)} />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-ui-faint">Contenu</span>
            <div className="grid grid-cols-2 gap-2">
              <StartChoice active={!example} onClick={() => setExample(false)} icon={<Square size={16} />} title="Projet vide" hint="Un cadre et un fond, rien d’autre" />
              <StartChoice active={example} onClick={() => setExample(true)} icon={<Sparkles size={16} />} title="Scène d’exemple" hint="Un titre animé à modifier" />
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-ui-line px-4 py-3">
          <span className="truncate text-[11px] text-ui-faint">
            {window.motio ? 'Enregistré dans Documents › Motio' : 'Pensez à enregistrer le projet (⌘S)'}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={close} className="h-8 rounded-md bg-ui-raised px-3 text-[12px] text-ui-text hover:bg-ui-hover">
              Annuler
            </button>
            <button type="submit" disabled={busy} className="h-8 rounded-md bg-accent px-4 text-[12px] font-medium text-white hover:brightness-110 disabled:opacity-50">
              Créer le projet
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}

function Choice({ label, value, options, onChange, format }: { label: string; value: number; options: number[]; onChange: (v: number) => void; format: (v: number) => string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-ui-faint">{label}</span>
      <div className="flex h-8 rounded-md bg-ui-raised p-0.5">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o)}
            className={`flex-1 rounded text-[12px] tabular-nums ${o === value ? 'bg-ui-hover text-ui-text' : 'text-ui-muted hover:text-ui-text'}`}
          >
            {format(o)}
          </button>
        ))}
      </div>
    </div>
  )
}

function StartChoice({ active, onClick, icon, title, hint }: { active: boolean; onClick: () => void; icon: ReactNode; title: string; hint: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left ring-1 ${active ? 'bg-accent-soft ring-accent' : 'bg-ui-raised ring-transparent hover:ring-ui-line'}`}
    >
      <span className={active ? 'text-ui-text' : 'text-ui-muted'}>{icon}</span>
      <span className="flex flex-col">
        <span className="text-[12px] font-medium text-ui-text">{title}</span>
        <span className="text-[11px] text-ui-faint">{hint}</span>
      </span>
    </button>
  )
}
