import { CheckCircle2, Download, FolderOpen, Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { exportSize, exportVideo, type ExportQuality } from '@/export/exporter'
import { useEditor } from '@/store/editor'
import { Viewer } from '../ui/Viewer'
import { formatTimecode } from '../media'
import { editDuration } from '../model'
import { compiledProject, useCutio } from '../store'

/**
 * Résolutions proposées, par petit côté : 1440p au maximum pour l'instant. Le 4K ne demande pas
 * plus de code (même encodeur) mais 4× plus de pixels : export plus lent et plus gourmand en mémoire.
 */
const RESOLUTIONS = [
  { short: 720, label: '720p', hint: 'Léger, pour l’envoyer vite' },
  { short: 1080, label: '1080p', hint: 'Full HD, recommandé' },
  { short: 1440, label: '1440p', hint: 'QHD, le plus net' },
] as const

type Phase = { kind: 'settings' } | { kind: 'running'; frame: number; total: number; started: number } | { kind: 'done'; path: string | null; seconds: number; size: number } | { kind: 'error'; message: string }

export function ExportPage() {
  const edit = useCutio((s) => s.edit)
  const range = useCutio((s) => s.range)
  const project = useEditor((s) => s.project)
  const duration = editDuration(edit)
  const hasRange = range.in !== null || range.out !== null
  const [part, setPart] = useState<'all' | 'range'>(hasRange ? 'range' : 'all')
  const [short, setShort] = useState<number>(1080)
  const [format, setFormat] = useState<'mp4' | 'webm'>('mp4')
  const [quality, setQuality] = useState<ExportQuality>('high')
  const [phase, setPhase] = useState<Phase>({ kind: 'settings' })
  const abort = useRef<AbortController | null>(null)

  const from = part === 'range' ? Math.max(0, range.in ?? 0) : 0
  const to = part === 'range' ? Math.min(duration, range.out ?? duration) : duration
  const scale = short / Math.min(project.width, project.height)
  const size = exportSize(project, scale)

  const run = async () => {
    if (to - from <= 0) return
    const ctrl = new AbortController()
    abort.current = ctrl
    const started = performance.now()
    setPhase({ kind: 'running', frame: 0, total: 1, started })
    useEditor.getState().pause()
    try {
      const data = await exportVideo(compiledProject(), { format, scale, quality, transparent: false, from, to }, (p) => setPhase({ kind: 'running', frame: p.frame, total: p.total, started }), ctrl.signal)
      const name = part === 'range' ? `${edit.name} (extrait)` : edit.name
      let path: string | null = null
      const api = window.cutio
      if (api) {
        path = await api.chooseExportPath(name, format)
        if (!path) return setPhase({ kind: 'settings' })
        await api.writeExport(path, data)
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([data], { type: `video/${format}` }))
        a.download = `${name}.${format}`
        a.click()
      }
      setPhase({ kind: 'done', path, seconds: (performance.now() - started) / 1000, size: data.byteLength })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setPhase({ kind: 'settings' })
      else setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    } finally {
      abort.current = null
    }
  }

  const running = phase.kind === 'running'
  return (
    <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto p-8">
      <div className="grid w-full max-w-5xl grid-cols-[1fr_380px] gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex h-[440px] overflow-hidden rounded-xl ring-1 ring-ui-line">
            <Viewer compact />
          </div>
          <div className="text-[12px] text-ui-muted">
            {edit.name} · {formatTimecode(from, edit.fps)} → {formatTimecode(to, edit.fps)} · {(to - from).toFixed(1)} s
          </div>
        </div>

        <div className="flex flex-col gap-5 rounded-xl border border-ui-line bg-ui-panel p-5">
          <h2 className="text-[16px] font-semibold">Exporter</h2>
          <Choice
            label="Quoi"
            value={part}
            onChange={setPart}
            options={[
              { value: 'all', label: 'Tout le montage', hint: `${duration.toFixed(1)} s` },
              { value: 'range', label: 'Un extrait', hint: hasRange ? 'entre les points I et O' : 'placez I et O dans la timeline', disabled: !hasRange },
            ]}
          />
          <Choice label="Résolution" value={String(short)} onChange={(v) => setShort(Number(v))} options={RESOLUTIONS.map((r) => ({ value: String(r.short), label: r.label, hint: r.hint }))} />
          <Choice
            label="Format"
            value={format}
            onChange={setFormat}
            options={[
              { value: 'mp4', label: 'MP4 (H.264)', hint: 'Compatible partout' },
              { value: 'webm', label: 'WebM (VP9)', hint: 'Web, plus léger' },
            ]}
          />
          <Choice
            label="Qualité"
            value={quality}
            onChange={setQuality}
            options={[
              { value: 'medium', label: 'Standard', hint: 'Fichier léger' },
              { value: 'high', label: 'Haute', hint: 'Recommandé' },
              { value: 'very-high', label: 'Maximale', hint: 'Pour retravailler' },
            ]}
          />
          <div className="text-[11px] text-ui-faint">
            {size.width} × {size.height} · {edit.fps} images/s
          </div>

          {phase.kind === 'running' && (
            <div className="flex flex-col gap-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-ui-raised">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(phase.frame / phase.total) * 100}%` }} />
              </div>
              <span className="text-[11px] text-ui-muted tabular-nums">
                Image {phase.frame} / {phase.total} · {Math.round((phase.frame / phase.total) * 100)} %
              </span>
            </div>
          )}
          {phase.kind === 'done' && (
            <div className="flex flex-col gap-2 rounded-lg bg-emerald-500/10 p-3 text-[12px] text-emerald-200">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={15} /> Export terminé en {phase.seconds.toFixed(0)} s · {(phase.size / 1e6).toFixed(1)} Mo
              </span>
              {phase.path && (
                <button type="button" onClick={() => window.cutio?.revealInFinder(phase.path!)} className="flex items-center gap-1.5 self-start text-ui-text hover:underline">
                  <FolderOpen size={13} /> Afficher dans le Finder
                </button>
              )}
            </div>
          )}
          {phase.kind === 'error' && <div className="rounded-lg bg-red-500/10 p-3 text-[12px] text-red-200">{phase.message}</div>}

          {running ? (
            <button type="button" onClick={() => abort.current?.abort()} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-ui-raised text-[13px] text-ui-text hover:bg-ui-hover">
              <Loader2 size={15} className="animate-spin" /> Annuler
            </button>
          ) : (
            <button type="button" disabled={to - from <= 0} onClick={run} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-accent text-[13px] font-medium text-white hover:brightness-110 disabled:opacity-40">
              <Download size={15} /> {to - from <= 0 ? 'Rien à exporter' : 'Exporter la vidéo'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; hint?: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-ui-faint">{label}</span>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={`flex flex-col items-start rounded-lg px-2.5 py-2 text-left ring-1 disabled:opacity-40 ${o.value === value ? 'bg-accent-soft ring-accent' : 'bg-ui-raised ring-transparent hover:ring-ui-line'}`}
          >
            <span className="text-[12px] text-ui-text">{o.label}</span>
            {o.hint && <span className="text-[10px] leading-tight text-ui-faint">{o.hint}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
